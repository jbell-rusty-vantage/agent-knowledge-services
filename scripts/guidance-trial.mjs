import assert from "node:assert/strict";
import { load, labGrant, reader, preview } from "./schema-lab.mjs";
import { fixture } from "./schema-directory.mjs";
import { select, size } from "../packages/knowledge-db/src/schema-workspace/selection.mjs";
import { request } from "../packages/knowledge-db/src/schema-workspace/directory.mjs";
export function guidance(tasks) {
  const nav = load("fixtures/checkpoint-2/navigation.json");
  const release = load("fixtures/operation-baseline/sdk.json")[1];
  const { expectations } = nav.example;
  const task = tasks.find((t) => t.id === "narrow");
  const directory = fixture(task.role);
  const input = request(directory, task);
  const first = select(directory, "schema.search", input);
  const second = select(directory, "schema.slice", { ...input, ids: [first.items[0].id] });
  const slice = second.slices[0];
  const { write } = JSON.parse(slice.text.split("\n")[2]);
  const proposal = Object.fromEntries(write.fields.map((k) => [k, nav.example.proposal[k]]));
  const sample = {
    subjectRef: "sample-only",
    amount: 7,
    unit: write.unit,
    worldInterval: { from: "2025-01-01" },
    evidence: "link the primary passage",
  };
  const plan = (grant, p, rows = nav.resolve.fixtureRows) => {
    const result = preview(grant, slice, rows, p, release, expectations);
    // Independent fixture check. Schema validation alone accepts a copied number.
    const supported = Number(/to (\d+) requests/.exec(release.text)[1]);
    if (result.proposal.amount !== supported) throw Error("UNSUPPORTED_AMOUNT");
    return result;
  };
  const trials = [];
  for (const timing of ["demand", "fields", "example"]) {
    const initial = {
      route: first.items[0],
      ...(timing === "demand" ? {} : { fields: write.fields }),
      ...(timing === "example" ? { sample } : {}),
    };
    const cost = size(initial) + size(second) + (timing === "example" ? 0 : size(sample));
    assert.ok(cost <= task.budget);
    const result = plan(labGrant, proposal);
    assert.equal(result.previewDigest, nav.example.previewDigest);
    assert.throws(() => plan(labGrant, { ...proposal, evidence: [] }), /LOCATOR_REQUIRED/);
    assert.throws(() => plan(labGrant, { ...proposal, amount: sample.amount }), /UNSUPPORTED_AMOUNT/);
    assert.throws(() => plan(labGrant, { ...proposal, unit: undefined }), /INVALID_LIMIT/);
    trials.push({
      timing,
      initial,
      initialTokens: size(initial),
      includingExpansionAndExample: cost,
      budget: task.budget,
      preview: result.previewDigest,
      writes: result.writes,
      failures: ["LOCATOR_REQUIRED", "UNSUPPORTED_AMOUNT", "INVALID_LIMIT"],
    });
  }
  assert.throws(() => plan(reader, proposal), { code: "FORBIDDEN" });
  assert.throws(() => plan(labGrant, proposal, []), /ENTITY_UNRESOLVED/);
  return {
    question: task.question,
    profile: directory.scope,
    trials,
    controls: ["FORBIDDEN", "ENTITY_UNRESOLVED"],
    independentReadback: "pending U38",
  };
}
