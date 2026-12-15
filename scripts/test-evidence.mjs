import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import test from "node:test";
import { digestCanonicalJson } from "@aiengineer/knowledge-verification";
import { RetrievalCitationReplay } from "../packages/persistence/src/retrieval-evidence.ts";
import { checkDatabaseRelease, DATABASE_RELEASE_FORMAT } from "../packages/persistence/src/database-release.ts";
import { HTTP_STATUS, refusal, toProtocolError } from "../packages/host/src/knowledge-operation/errors.ts";

const id = (n) => `00000000-0000-4000-8000-00000000000${n}`;
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");

// Real selector and custody checks with test doubles at the SQL and object store boundaries.
function citation() {
  const bytes = Buffer.from("Price €7 today.");
  const selector = { kind: "text_quote", quote: "€7", normalization: "none" };
  const request = {
    tenantId: id(1),
    locatorId: id(2),
    selectorDigest: digestCanonicalJson(selector),
    selectedContentDigest: `sha256:${sha(selector.quote)}`,
  };
  const locator = {
    id: id(2),
    tenant_id: id(1),
    capture_artifact_id: id(3),
    representation_artifact_id: id(3),
    source_family_id: id(4),
    capture_id: id(5),
    capture_sha256: sha(bytes),
    selector,
    selector_sha256: request.selectorDigest.slice(7),
    selected_content_sha256: request.selectedContentDigest.slice(7),
    resolution_state: "resolved",
    resolution_version: "verification-core.v1",
    selected_size_bytes: Buffer.byteLength(selector.quote),
    occurrence_count: 1,
    normalization_policy: "none",
  };
  const artifact = {
    id: id(3),
    tenant_id: id(1),
    sha256: sha(bytes),
    size_bytes: bytes.length,
    storage_state: "available",
    media_type: "text/plain",
  };
  const reads = new Set();
  const representation = { ...artifact, id: id(6) };
  const replay = new RetrievalCitationReplay(
    {
      async query(sql, params) {
        const record = sql.includes("from evidence.locator")
          ? locator
          : params[1] === id(6)
            ? representation
            : artifact;
        assert.deepEqual(params, [id(1), record.id]);
        return { rows: [record] };
      },
    },
    async (args) => {
      assert(!reads.has(args.artifactId));
      reads.add(args.artifactId);
      assert.equal(args.expectedDigest, `sha256:${artifact.sha256}`);
      assert.equal(args.maximumBytes, bytes.length);
      return { bytes, mediaType: artifact.media_type };
    },
  );
  return { bytes, request, locator, artifact, representation, reads, read: () => replay.replay(request) };
}

test("the original capture and a separate representation must both be available", async () => {
  const valid = citation();
  valid.locator.representation_artifact_id = valid.representation.id;
  const result = await valid.read();
  assert.deepEqual([...valid.reads], [result.captureArtifactId, result.representationArtifactId]);
  const unavailable = citation();
  unavailable.locator.representation_artifact_id = unavailable.representation.id;
  unavailable.representation.storage_state = "missing";
  await assert.rejects(unavailable.read(), /ARTIFACT_UNAVAILABLE/);
});

test("capture cannot be combined with deliberate drift", () => {
  const result = spawnSync(
    process.execPath,
    ["--import", "tsx", "scripts/replay-operation-baseline.mjs", "--capture", "--mismatch"],
    { encoding: "utf8", timeout: 60000 },
  );
  assert.equal(result.status, 2, result.stderr);
  assert.match(result.stderr, /Never capture a deliberate mismatch/);
});

test("reopening a citation uses the verified bytes even when the storage adapter reuses its Buffer", async () => {
  const { bytes, read } = citation();
  const first = await read();
  assert.equal(first.selectedText, "€7");
  assert.equal(first.selectedSizeBytes, 4);
  assert.equal(first.captureDigest, `sha256:${sha(bytes)}`);
  assert.equal(first.sourceFamilyId, id(4));
  bytes.fill(0);
  assert.deepEqual(await read(), first);
});

test("replay rejects wrong tenant, altered selector, unavailable bytes, corruption and stale resolution", async () => {
  for (const [edit, error] of [
    [(v) => (v.locator.tenant_id = id(6)), /CITATION_BINDING_INVALID/],
    [(v) => (v.locator.selector.quote = "€8"), /SELECTOR_DIGEST_MISMATCH/],
    [(v) => (v.artifact.storage_state = "pending"), /ARTIFACT_UNAVAILABLE/],
    [(v) => v.bytes.fill(0), /ARTIFACT_BYTES_MISMATCH/],
    [(v) => (v.locator.selected_size_bytes = 2), /CITATION_REPLAY_MISMATCH/],
    [(v) => (v.locator.resolution_version = "other"), /CITATION_REPLAY_MISMATCH/],
  ]) {
    const fixture = citation();
    edit(fixture);
    await assert.rejects(fixture.read(), error);
  }
  const cached = citation();
  await cached.read();
  cached.locator.capture_sha256 = sha("changed");
  await assert.rejects(cached.read(), /ARTIFACT_DIGEST_MISMATCH/);
});

test("an exact release, an incompatible release and a missing API function are distinct in enforce mode", async () => {
  const check = (answer) =>
    checkDatabaseRelease(async () => ({ contract: true, answer }), { mode: "enforce", range: "0.15.0", log: false });
  const current = { format: DATABASE_RELEASE_FORMAT, release: "0.15.0", state: "current" };
  assert.equal((await check(current)).verdict, "ok");
  await assert.rejects(check({ ...current, release: "0.12.0" }), /AIENG_DB_RELEASE_REFUSED.*incompatible/);
  await assert.rejects(check(null), /AIENG_DB_RELEASE_REFUSED.*unknown/);
});

test("a K01 budget refusal preserves the protocol code and maps to HTTP 429", () => {
  const body = toProtocolError(refusal("BUDGET_EXHAUSTED", "fixture budget"));
  assert.equal(body.code, "BUDGET_EXHAUSTED");
  assert.equal(HTTP_STATUS[body.code], 429);
});
