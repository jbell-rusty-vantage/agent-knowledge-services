import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { digestBytes, InMemoryArtifactStore, sha256Digest } from "@aiengineer/knowledge-core";
import { BoundedManualUploadAdapter } from "../packages/sources/src/upload/adapter.ts";
import { ConversionRouter } from "../packages/preparation/src/conversion/route.ts";
import { DeterministicTextConversionProvider } from "../packages/preparation/src/conversion/deterministic/provider.ts";
import { chooseConversion } from "../packages/preparation/src/conversion/observed-route.mjs";
import { AttemptLedger, proveModel } from "../packages/host/src/knowledge-operation/attempt-ledger.mjs";
const ledger = new AttemptLedger(9);
const store = new InMemoryArtifactStore();
const [prior, release, contrary] = JSON.parse(readFileSync("fixtures/operation-baseline/sdk.json"));
const html = `<table><tr><th>SDK</th></tr><tr><td style="color:blue">${release.text}</td></tr></table>`;
const capture = async (text, mediaType) => {
  const bytes = Buffer.from(text);
  const uploadId = "sdk",
    origin = "fixture:sdk";
  const adapter = new BoundedManualUploadAdapter(
    store,
    {
      get: async () => ({
        uploadId,
        relativePath: "sdk.txt",
        mediaType,
        bytes,
        declaredDigest: digestBytes(bytes),
        attestation: {
          uploadId,
          origin,
          method: "fixture",
          acquiredAt: "2026-05-03",
          accessAndRightsContext: "synthetic lab",
        },
      }),
    },
    { maximumBytes: 4096, maximumPathLength: 120, allowedMediaTypes: ["text/plain", "text/html"] },
  );
  const plan = await adapter.plan({
    tenantId: "A",
    maximumBytes: 4096,
    target: { kind: "upload", uploadId, declaredOrigin: origin },
  });
  await assert.rejects(adapter.execute({ ...plan, request: { ...plan.request, maximumBytes: 1 } }), /BYTE_LIMIT/);
  const result = await adapter.execute(plan);
  assert.ok((await adapter.verify(result)).accepted);
  return result;
};
const router = new ConversionRouter(new DeterministicTextConversionProvider(store));
const policy = { mediaType: "text/html", quality: "text", rights: true, egress: true, external: true };
const contract = {
  version: "sdk-table@1",
  maximumBytes: 4096,
  maximumCells: 2,
  model: "observed-tool@1",
  timeoutMs: 1000,
  unit: "synthetic micros",
};
const original = await capture(html, "text/html");
const plain = await capture(release.text, "text/plain");
async function processCase(key, captured, settings) {
  const route = chooseConversion(settings);
  const sourceArtifact = captured.artifacts[0];
  assert.equal(sourceArtifact.mediaType, settings.mediaType);
  const digest = sha256Digest({ source: sourceArtifact.digest, settings, contract });
  if (!route.selected) return { route, source: sourceArtifact.digest, attempts: 0 };
  const external = route.selected.id === contract.model;
  const result = await ledger.run({
    key,
    digest,
    maximum: route.selected.price,
    authorize() {
      assert.ok(settings.rights && (!external || settings.egress));
    },
    async dispatch() {
      if (external)
        return {
          cost: 3,
          usage: { pages: 1 },
          model: "observed-tool@1",
          source: digestBytes(Buffer.from(html)),
          cells: [["SDK"], [release.text]],
        };
      const { output, receipt } = await router.convertWithReceipt({
        tenantId: "A",
        sourceArtifact,
        profile: { profileKey: "local", version: "1", mediaType: settings.mediaType, managedProcessingAllowed: false },
      });
      const text = Buffer.from(await store.get("A", output.plainTextArtifact.digest)).toString();
      return {
        cost: 0,
        model: `${output.providerKey}@${output.providerVersion}`,
        usage: { bytes: Buffer.byteLength(text) },
        receipt,
        text,
        tables: output.metrics.tables,
      };
    },
    decode(raw) {
      proveModel(route.selected.id, raw.model);
      if (external) {
        assert.equal(raw.source, sourceArtifact.digest);
        assert.deepEqual(raw.cells, [["SDK"], [release.text]]);
        assert.ok(raw.cells.length <= contract.maximumCells);
      } else {
        assert.equal(raw.tables, 0);
        assert.ok(raw.text.includes(release.text));
      }
      const text = external ? raw.cells[1][0] : raw.text;
      assert.ok(Buffer.byteLength(text) <= contract.maximumBytes);
      return {
        ...raw,
        representation: sha256Digest(raw.cells ?? { text }),
        locator: external ? { row: 1, column: 0 } : { start: text.indexOf(release.text), length: release.text.length },
        use: "conversion only",
      };
    },
  });
  return { route, source: sourceArtifact.digest, result };
}
const before = await processCase("external", original, policy);
assert.deepEqual(await processCase("external", original, policy), before);
const after = await processCase("fallback", original, { ...policy, external: false });
const internal = await processCase("plain", plain, { ...policy, mediaType: "text/plain" });
const refused = await processCase("required", original, { ...policy, external: false, quality: "table" });
assert.equal(refused.route.refusal, "QUALITY_REQUIRED");
assert.equal(chooseConversion({ ...policy, mediaType: "video/mp4" }).refusal, "UNSUPPORTED");
assert.equal(chooseConversion({ ...policy, freeOnly: true }).selected.price, 0);
assert.equal(chooseConversion({ ...policy, egress: false, requireRoute: contract.model }).refusal, "EGRESS_DENIED");
assert.equal(chooseConversion({ ...policy, rights: false }).refusal, "RIGHTS_REQUIRED");
let calls = 0;
const trial = {
  key: "lost",
  digest: before.source,
  maximum: 3,
  authorize() {},
  dispatch() {
    calls++;
    throw Error("lost");
  },
  decode: (r) => proveModel(contract.model, r.model),
};
await assert.rejects(ledger.run(trial), /DELIVERY_UNKNOWN/);
await assert.rejects(ledger.run(trial), /RECONCILE_FIRST/);
const uncertain = ledger.snapshot().at(-1);
assert.throws(() => ledger.reconcile("lost", "wrong", 3, null), /NO_MATCHING/);
ledger.reconcile("lost", trial.digest, 3, { pages: 1 });
await assert.rejects(ledger.run(trial), /DELIVERY_UNKNOWN/);
assert.equal(calls, 1);
await assert.rejects(
  ledger.run({ ...trial, key: "wrong", dispatch: () => ({ model: "substitute", cost: 3 }) }),
  /MODEL_UNVERIFIED/,
);
await assert.rejects(ledger.run({ ...trial, key: "over" }), /SPEND_DENIED/);
const proof = {
  contract,
  notes: [prior, release, contrary].map((n) => ({ id: n.id, hash: digestBytes(Buffer.from(n.text)) })),
  origin: original.observations,
  method: original.captureMethod,
  before,
  after,
  internal,
  refused,
  uncertain,
  calls,
  ledger: ledger.snapshot(),
  untested: ["live tools", "PDF", "audio", "video", "image", "archive", "repository", "durable reconciliation"],
};
const file = "fixtures/checkpoint-3/routes.json";
if (process.argv.includes("--record")) writeFileSync(file, `${JSON.stringify(proof, null, 2)}\n`);
assert.deepEqual(JSON.parse(readFileSync(file)), proof);
console.log("Text retained. Layout lost locally. Table required refused. Lost dispatches", calls);
