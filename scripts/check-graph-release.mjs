// One reused delivery instance must survive a rollout without consuming on a different release.
import assert from "node:assert/strict";
import {
  ADMISSION_ACK_V1,
  ADMISSION_CONSUME_REPORT_V1,
  BiotechGraphAdmission,
  reportUidSegment,
  BIOTECH_SCHEMA_RELEASE_V2_4_0 as release,
} from "../packages/bindings/biotech-graph/src/index.ts";
import {
  BiotechGraphDelivery,
  BksExecutorClient,
  BIOTECH_SCHEMA_RELEASE_V2_2_0 as pin,
} from "../packages/bindings/biotech-graph/src/index.ts";
import { StubBksExecutor } from "../packages/bindings/biotech-graph/src/testing.ts";
const scope = { tenant: "test" };
const stub = new StubBksExecutor(null, { tenantId: scope.tenant });
const calls = [];
const executor = new BksExecutorClient({
  baseUrl: "http://127.0.0.1",
  token: "stub-service-token",
  fetch: async (url, init) => {
    const path = new URL(url).pathname;
    calls.push(path);
    if (path.endsWith("/consume")) throw new Error("Reached consume");
    const response = await stub.fetch(url, init);
    if (path !== "/kg/read") return response;
    const result = JSON.parse(await response.text());
    result.pins.schemaReleaseDigest = stub.schemaReleaseDigest;
    return new Response(JSON.stringify(result));
  },
});
const delivery = new BiotechGraphDelivery({ executor, schemaReleaseDigest: pin });
await assert.rejects(delivery.deliver(scope, "d1"), { code: "BKS_UNAVAILABLE" });
assert.deepEqual(calls, ["/describe", "/kg/admission/dispatch/consume"]);
calls.length = 0;
stub.schemaReleaseDigest = `sha256:${"0".repeat(64)}`;
await assert.rejects(delivery.deliver(scope, "d2"), /DRAIN_RELEASE_PIN_MISMATCH/);
assert.deepEqual(calls, ["/describe"]);
await assert.rejects(
  executor.marker({ effectKey: "effect" }, { schemaReleaseDigest: pin }, "marker"),
  /another schema release/,
);
console.log("Biotech delivery rollout refused before consume. Wrong read pin refused.");

const target = { installationId: "local", tenantId: "A", reportRevisionId: "first", effectKey: "e" };
const key = reportUidSegment(target);
assert.equal(reportUidSegment({ ...target }), key);
const admission = new BiotechGraphAdmission(
  {
    transaction() {
      throw Error("unexpected transaction");
    },
  },
  { installationId: target.installationId, schemaReleaseDigest: release },
);
function admit(uidSegment, schemaReleaseDigest = release) {
  return admission.admitExactUse(
    { tenant: "A" },
    {
      effectKey: "e",
      intent: {
        pins: { schemaReleaseDigest },
        proposals: [{ kind: "report.publish", reportRevisionRef: "first", uidSegment }],
      },
    },
  );
}
for (const field of Object.keys(target)) {
  const other = reportUidSegment({ ...target, [field]: "different" });
  assert.notEqual(key, other);
  await assert.rejects(admit(other), { code: "REPORT_BINDING_MISMATCH" });
}
await assert.rejects(admit(undefined), { code: "REPORT_BINDING_MISMATCH" });
await assert.rejects(admit(key, pin), { code: "GRAPH_RELEASE_MISMATCH" });
console.log("Graph identity required before transaction. Four scope substitutions refused.");

import { BiotechOfficialReads } from "../packages/bindings/biotech-graph/src/index.ts";
const expected = {
  reportRevisionId: "edition",
  reportKind: "study_appraisal",
  reportKindRef: "study_appraisal@1.0.0",
  reportSchema: "research-report.v2",
  bodyDigest: "body",
  ledgerDigest: "ledger",
  structuredBodyDigest: "structured",
};
const report = { ...expected, reportKind: "STUDY_APPRAISAL", uid: "graph-id", reportRevisionRef: "edition" };
const item = { opId: "rep-0", recordUid: report.uid, state: "eligible", served: true };
const use = { officialUse: true, useName: "official.publication", audience: "public" };
const result = {
  use,
  eligibility: { authority: { available: true, tenantId: "A" }, state: "eligible", items: [item] },
  parts: [{ op: "report", opId: "rep-0", status: "ok", rowCount: 1, rows: [{ report }] }],
  digests: { resultDigest: "sample" },
};
function inspect(mutate) {
  const changed = structuredClone(result);
  mutate(changed);
  const reads = new BiotechOfficialReads({ read: async () => ({ result: changed }) }, release);
  return reads.report({ tenant: "A" }, { reportUids: [report.uid], expected, ...use });
}
assert.equal((await inspect(() => {})).state, "eligible");
for (const field of ["officialUse", "useName", "audience"])
  await assert.rejects(
    inspect((r) => {
      r.use[field] = false;
    }),
    { code: "BKS_RESPONSE_INVALID" },
  );
await assert.rejects(
  inspect((r) => {
    r.eligibility.authority.tenantId = "B";
  }),
  { code: "BKS_FORBIDDEN_SCOPE" },
);
for (const mutate of [
  (r) => {
    r.parts[0].rows[0].report.uid = "other";
  },
  (r) => {
    r.parts[0].rows[0].report.reportSchema = "other";
  },
  (r) => r.parts.push(r.parts[0]),
  (r) => r.eligibility.items.push(item),
  (r) => r.parts[0].rows.push({ report }),
  (r) => {
    r.parts[0].status = "failed";
  },
])
  assert.equal((await inspect(mutate)).reports[0].report, null);
console.log("Official use, tenant, report identity, schema and ambiguity refusals passed.");

// A permanent refusal is a valid BKS response. It carries no acknowledgment of an applied effect.
const now = "2026-12-13T00:00:00Z";
const refusal = {
  schemaVersion: ADMISSION_ACK_V1,
  tenantId: scope.tenant,
  dispatchId: "dispatch-a",
  effectKey: "effect-a",
  outcome: "refused",
  markerDigest: null,
  payloadDigest: null,
  planDigest: null,
  receiptId: null,
  graph: { bookmark: null, graphRevision: null, markerKey: null },
  appliedAt: null,
  componentState: "refused",
  acknowledged: false,
  reason: { code: "BOUND_EFFECT_UNVERIFIED", message: "Different origin identity" },
  retryAfterSeconds: null,
  processedAt: now,
};
function consume(results, claimed = results.length) {
  const client = new BksExecutorClient({
    baseUrl: "http://127.0.0.1",
    token: "stub-service-token",
    fetch: async () =>
      Response.json({
        schemaVersion: ADMISSION_CONSUME_REPORT_V1,
        tenantId: scope.tenant,
        claimed,
        results,
        startedAt: now,
        finishedAt: now,
      }),
  });
  return client.consume(scope.tenant, 2);
}
assert.deepEqual((await consume([refusal])).results, [refusal]);
for (const invalid of [
  [{ ...refusal, componentState: "unknown" }],
  [{ ...refusal, tenantId: "other" }],
  [refusal, refusal],
]) {
  await assert.rejects(consume(invalid), { code: "BKS_RESPONSE_INVALID" });
}
await assert.rejects(consume([refusal], 2), { code: "BKS_RESPONSE_INVALID" });
console.log("BKS refusal preserved. Unknown state, tenant substitution, duplicate and truncated batch denied.");
