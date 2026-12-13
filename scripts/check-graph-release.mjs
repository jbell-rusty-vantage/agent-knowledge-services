// One reused delivery instance must survive a rollout without consuming on a different release.
import assert from "node:assert/strict";
import {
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
