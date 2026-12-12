import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { digestCanonical } from "../packages/knowledge-operation-protocol/src/canonical.ts";
import { projectReport, checkCandidateBytes } from "../packages/bindings/aiengineer-postgres/src/report-projection.ts";

const load = (path) => JSON.parse(readFileSync(path));
const root = "fixtures/checkpoint-0/";
const { inputs, transfer } = load(`${root}mc-inputs.json`);
const { registryHash } = load("packages/contracts/versions/1.0.0.json");
const cards = load("profiles/ai-engineer/content-types.json");
const prior = load("fixtures/operation-baseline/candidate.json").request;
const tenant = "A",
  application = "ai-engineer",
  binding = "aiengineer-postgres";
const examples = [];
function store(name, data) {
  const path = `${root + name}.json`;
  const bytes = `${JSON.stringify(data, null, 2)}\n`;
  if (process.argv.includes("--write")) writeFileSync(path, bytes);
  assert.ok(bytes === readFileSync(path, "utf8").replaceAll("\r\n", "\n"), `projection drift ${name}`);
}
function example(item) {
  const key = item.contentType;
  const profile = item.profile.ref;
  const v2 = key.endsWith("@2");
  const cardHash = digestCanonical(cards.find((c) => c.key === key));
  const allowed = [{ key, profile, cardHash, contractHash: item.contractHash, profileHash: item.profile.hash }];
  const scope = {
    tenant,
    application,
    binding,
    registryHash,
    actions: ["knowledge.read"],
    transferHash: transfer.hash,
    allowed,
  };
  const facets = v2 ? { topic: "sdk" } : { subject_entity: "sdk" };
  const q = { tenant, application, binding, key, profile, facets };
  const result = projectReport(scope, [item], q);
  assert.equal(result.digest, digestCanonical(result.projection));
  assert.equal(result.projection.effective.max_bytes, 32768);
  const payload = v2
    ? { ...prior, contentType: key, facets, evidence: [{ assertion: prior.assertions[0], span: "release" }] }
    : prior;
  checkCandidateBytes(result, payload);
  const name = item.source === "seed" ? "report" : item.source;
  store(name, result);
  examples.push({ name, request: q, digest: result.digest });
  return { scope, q, result, payload };
}
const [seed, typed, rs1] = inputs.map(example);
assert.equal(seed.result.projection.registration, null);
assert.equal(typed.result.projection.registration.audience, "named_judges");
assert.equal(rs1.result.projection.evidence.spansRequired, true);
const failures = [];
function refuse(name, expected, fn) {
  assert.throws(fn, (e) => e.message === expected || e.name === expected, name);
  failures.push({ name, expected });
}
const { scope, q, result, payload } = seed;
for (const [name, delta, expected] of [
  ["missing subject", { facets: {} }, "MISSING_FACET"],
  ["wrong facet", { facets: { topic: "sdk" } }, "MISSING_FACET"],
  ["extra facet", { facets: { ...q.facets, topic: "sdk" } }, "UNKNOWN_FACET"],
  ["different tenant", { tenant: "B" }, "SCOPE_DENIED"],
  ["different application", { application: "biotech" }, "SCOPE_DENIED"],
  ["different store", { binding: "in-memory" }, "SCOPE_DENIED"],
  ["unlisted profile", { profile: "contract_profile:unknown@1" }, "SCOPE_DENIED"],
  ["fixture escape", { profile: typed.q.profile }, "SCOPE_DENIED"],
])
  refuse(name, expected, () => projectReport(scope, inputs, { ...q, ...delta }));
refuse("no grant", "SCOPE_DENIED", () => projectReport({ ...scope, actions: [] }, inputs, q));
refuse("declared profile not installed", "UNKNOWN_PROFILE", () => projectReport(scope, [], q));
refuse("missing fixture-export-local", "UNKNOWN_PROFILE", () => {
  const profile = "contract_profile:fixture-export-local@1";
  projectReport({ ...rs1.scope, allowed: [{ ...rs1.scope.allowed[0], profile }] }, inputs, { ...rs1.q, profile });
});
refuse("v2 substitution with v1 profile", "INCOMPATIBLE_PROFILE", () =>
  projectReport({ ...rs1.scope, allowed: [{ ...rs1.scope.allowed[0], profile: q.profile }] }, inputs, {
    ...rs1.q,
    profile: q.profile,
  }),
);
refuse("v1 payload against v2", "INCOMPATIBLE_PROFILE", () => checkCandidateBytes(rs1.result, payload));
refuse("changed profile", "STALE_CONTRACT", () =>
  projectReport(scope, [{ ...inputs[0], profile: { ...inputs[0].profile, hash: "stale" } }], q),
);
refuse("changed effective", "STALE_CONTRACT", () =>
  projectReport(scope, [{ ...inputs[0], effective: { ...inputs[0].effective, stage: "other" } }], q),
);
refuse("changed card", "STALE_CARD", () =>
  projectReport({ ...scope, allowed: [{ ...scope.allowed[0], cardHash: "stale" }] }, inputs, q),
);
refuse("fixture as seed", "FIXTURE_MISMATCH", () =>
  projectReport(typed.scope, [{ ...inputs[1], source: "seed" }], typed.q),
);
refuse("looser ceiling", "INCOMPATIBLE_CONTRACT", () =>
  projectReport(scope, [{ ...inputs[0], effective: { ...inputs[0].effective, max_bytes: 65536 } }], q),
);
refuse("tampered projection", "STALE_PROJECTION", () => checkCandidateBytes({ ...result, digest: "stale" }, payload));
const body = "é".repeat(16384);
const assertions = Array.from({ length: 128 }, (_, i) => `asr-${i}`);
checkCandidateBytes(result, { ...payload, body, assertions });
refuse("32769 bytes", "BUDGET_EXHAUSTED", () => checkCandidateBytes(result, { ...payload, body: `${body}a` }));
refuse("129 assertions", "ZodError", () =>
  checkCandidateBytes(result, { ...payload, assertions: [...assertions, "extra"] }),
);
refuse("zero assertions", "ZodError", () => checkCandidateBytes(result, { ...payload, assertions: [] }));
refuse("missing v2 pair", "INCOMPLETE_EVIDENCE", () =>
  checkCandidateBytes(rs1.result, { ...rs1.payload, assertions: ["other"] }),
);
store("compatibility", {
  registryHash,
  examples,
  failures,
  acceptedBoundary: { utf8Bytes: Buffer.byteLength(body), assertions: assertions.length },
});
console.log(
  "KS",
  q.profile,
  "subject_entity",
  result.digest,
  failures.length,
  "refusals including missing facet, cross-version and cross-tenant.",
);
