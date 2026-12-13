import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { ReportKindCatalog } from "@aiengineer/knowledge-application";
import { BACKEND } from "../packages/host/src/knowledge-operation/in-memory.ts";
import { candidateReplayDriver } from "../packages/host/src/tests/conformance/backends/suite.ts";

export const hash = (bytes) => `sha256:${createHash("sha256").update(bytes).digest("hex")}`;
export const notes = JSON.parse(readFileSync("fixtures/operation-baseline/sdk.json")).map((n) => ({
  ...n,
  digest: hash(n.text),
}));

export async function candidateReplay(
  request = {
    contentType: "ai-engineer:evidence_report@1",
    outputRevision: "00000000-0000-4000-8000-000000000004",
    body: notes[1].text,
    assertions: ["sdk-limit"],
    facets: { subject_entity: "sdk" },
  },
  maxItems = 64,
) {
  // The store is a disposable port. KS verifies the signed grant, revision and bytes.
  let saved;
  let writes = 0;
  const candidates = {
    async register(scope, _origin, _key, input) {
      writes++;
      saved = { tenant: scope.tenant, id: `candidate-${input.outputRevision}`, bytes: Buffer.from(input.body) };
      return { id: saved.id, digest: hash(saved.bytes), postconditions: [] };
    },
    async open(scope, id, grant) {
      return grant === "judge.sdk" && scope.tenant === saved.tenant && id === saved.id ? saved.bytes : null;
    },
  };
  const driver = await candidateReplayDriver(
    {
      registration: { ...BACKEND, create: async (...args) => ({ ...(await BACKEND.create(...args)), candidates }) },
      openDisposable: async () => ({
        config: { application: "ai-engineer", binding: "in-memory", installationId: "sdk-test" },
        close: async () => {},
      }),
      exceptions: [],
    },
    new ReportKindCatalog([]),
  );
  try {
    const receipt = await driver.register(request, "dispatch-replay", maxItems);
    assert.equal(receipt.details.state, "restricted_candidate");
    assert.deepEqual(await driver.register(request, "dispatch-retry", maxItems), receipt);
    assert.equal(writes, 1);
    const ref = receipt.nativeReceiptRef;
    const judge = hash(await driver.read(ref, "judge.sdk"));
    assert.equal(judge, hash(request.body));
    const denied = [];
    for (const [grant, digest, code] of [
      [null, judge, "SCOPE_DENIED"],
      ["judge.other", judge, "SCOPE_DENIED"],
      ["judge.sdk", notes[0].digest, "EXACT_REVISION_UNAVAILABLE"],
    ]) {
      await assert.rejects(driver.read({ ...ref, digest }, grant), (e) => {
        assert.equal(e.error?.code, code);
        denied.push({ grant, digest, code, message: e.error.message });
        return true;
      });
    }
    return { sourceDigests: notes.map((n) => n.digest), request, receipt, writes, judge, denied };
  } finally {
    await driver.close();
  }
}
