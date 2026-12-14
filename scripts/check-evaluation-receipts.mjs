// Offline readback of the domain-passages@1 development experiment. Run after the package build:
// node scripts/check-evaluation-receipts.mjs DOMAIN_DIR SUBMISSION_DIR RECEIPT_DIR [--test]
// Inputs contain protected evaluation material. Only aggregates and operation identifiers leave this process.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { sha256Digest } from "../packages/core/dist/index.js";
import {
  auditDatasetPartitions,
  createExperimentMatrix,
  evaluateRetrieval,
  freezeEvaluationDataset,
  runExperimentMatrix,
} from "../packages/evaluation/dist/index.js";

const [source, run, reads, test] = process.argv.slice(2);
const read = (dir, stem) => JSON.parse(readFileSync(join(dir, `${stem}.json`), "utf8"));
const http = (dir) =>
  readdirSync(dir)
    .filter((f) => /^request-\d+\.json$/.test(f))
    .map((f) => read(dir, f.slice(0, -5)));
const operations = read(run, "receipts");
const requests = http(run);
const reopens = http(reads);
const dataset = read(source, "evaluation");
const packets = read(source, "packets");
const input = (name) => read(run, name).input;

function receipt(name, kind) {
  const operation = operations[name];
  const submission = read(run, name);
  const result = read(run, `${name}-result`);
  const full = read(reads, `${name}-${kind}`);
  const step = result.steps.find((s) => s.receiptKind === kind);
  assert.equal(operation.id, submission.context.operationId);
  assert.equal(operation.id, result.operationId);
  assert.equal(operation.id, full.operationId);
  assert.equal(operation.state, result.state);
  assert.equal(operation.state, kind === "failure" ? "failed" : "succeeded");
  assert.equal(full.tenantId, submission.context.tenantId);
  assert.equal(full.outcome, operation.state);
  assert.equal(full.id, step.receiptId);
  assert.equal(full.receiptKind, kind);
  const queue = requests.filter((r) => r.http === 202 && r.data.operationId === operation.id);
  assert.equal(queue.length, 2);
  assert(queue.every((r) => r.correlation === submission.context.correlationId && r.tenant === full.tenantId));
  const url = `/v1/receipts/${step.receiptId}`;
  assert(reopens.some((r) => r.path === url && r.tenant !== full.tenantId && r.http === 403));
  const copies = reopens.filter((r) => r.path === url && r.scope === "read" && r.http === 200);
  assert.equal(copies.length, 1);
  assert.deepEqual(copies[0].data, full);
  const { eventId, fencingToken, ...body } = full.body;
  if (kind !== "failure") {
    assert.equal(sha256Digest(body), full.outputDigest);
    assert.equal(full.outputDigest, step.outputDigest);
  }
  return body;
}

function checkRankings(arm, rows) {
  const originals = rows.filter((r) => r.profile === arm.id && r.kinds.join() === "raw");
  assert.deepEqual(
    originals.map((r) => r.id),
    dataset.cases.map((c) => c.id),
  );
  assert.equal(arm.outputs.length, originals.length);
  for (const [index, row] of originals.entries()) {
    assert.equal(sha256Digest(JSON.stringify(row.packet)), row.digest);
    assert.equal(row.settings.question.text, dataset.cases[index].query);
    const output = arm.outputs[index];
    assert(Number.isFinite(output.latencyMs) && output.latencyMs >= 0);
    assert.deepEqual(output, {
      caseId: row.id,
      items: row.packet.ranked.map(({ source, rank, quoteDigest }) => ({
        recordId: source,
        rank,
        score: 1 / rank,
        locatorDigests: [quoteDigest],
      })),
      abstained: row.packet.abstain !== null,
      latencyMs: output.latencyMs,
      costMicros: 0, // incremental paid calls in the recorded local packet conversion only
    });
  }
}

assert.equal(dataset.reviewMode, "development");
assert.equal(dataset.reviewed, false);
assert.equal(dataset.id, "domain-passages");
assert.equal(dataset.version, 1);
assert.equal(dataset.cases.length, 28);
assert(auditDatasetPartitions(dataset).valid);
assert.deepEqual(freezeEvaluationDataset(input("dataset")), dataset);
assert.deepEqual(receipt("dataset", "freeze.succeeded"), dataset);
const experiment = input("compare");
const lexical = input("lexical");
assert.deepEqual(lexical.dataset, input("dataset"));
assert.deepEqual(experiment.dataset, lexical.dataset);
assert.equal(experiment.k, 5);
assert.equal(lexical.k, experiment.k);
assert.deepEqual(
  experiment.arms.map((a) => a.id),
  ["lexical", "text", "hybrid"],
);
assert.deepEqual(
  experiment.arms.filter((a) => a.control).map((a) => a.id),
  ["lexical"],
);
assert.deepEqual(lexical.outputs, experiment.arms[0].outputs);
for (const arm of experiment.arms) checkRankings(arm, packets);
const model = evaluateRetrieval(dataset, lexical.outputs, lexical.k);
for (const stage of ["evaluate", "report"]) {
  assert.deepEqual(receipt("lexical", `${stage}.succeeded`), { stage, report: model });
}
const definitions = experiment.arms.map(({ outputs, ...arm }) => arm);
const requested = createExperimentMatrix(experiment.id, experiment.hypothesis, dataset, definitions);
// The current matrix pin serializes configuration in insertion order. PostgreSQL jsonb
// returns this flat fixture configuration in key length, then byte order. Check both pins.
function storedConfiguration(config) {
  assert(
    Object.values(config).every(
      (v) =>
        ["boolean", "string"].includes(typeof v) || (Array.isArray(v) && v.every((item) => typeof item === "string")),
    ),
  );
  return Object.fromEntries(
    Object.entries(config).sort(
      ([a], [b]) => Buffer.byteLength(a) - Buffer.byteLength(b) || Buffer.compare(Buffer.from(a), Buffer.from(b)),
    ),
  );
}
const matrix = createExperimentMatrix(
  experiment.id,
  experiment.hypothesis,
  dataset,
  definitions.map((arm) => ({ ...arm, configuration: storedConfiguration(arm.configuration) })),
);
assert.deepEqual(matrix.arms, requested.arms);
const replay = await runExperimentMatrix(
  matrix,
  dataset,
  async (arm, c) =>
    experiment.arms.find((entry) => entry.id === arm.id).outputs.find((output) => output.caseId === c.id),
  experiment.k,
);
const { schemaVersion, resultDigest, ...material } = receipt("compare", "record.succeeded");
assert.equal(schemaVersion, "knowledge.experiment-result/v1");
assert.equal(resultDigest, sha256Digest(material));
assert.equal(material.matrixDigest, matrix.digest);
assert.deepEqual(material.arms, replay.arms);
const control = model.overall;
assert.deepEqual(
  material.comparisons,
  replay.arms.slice(1).map(({ arm, report: { overall } }) => ({
    armId: arm.id,
    controlArmId: "lexical",
    recallAtKDelta: Number((overall.recallAtK - control.recallAtK).toFixed(12)),
    ndcgAtKDelta: Number((overall.ndcgAtK - control.ndcgAtK).toFixed(12)),
    p95LatencyMsDelta: overall.p95LatencyMs - control.p95LatencyMs,
    totalCostMicrosDelta: overall.totalCostMicros - control.totalCostMicros,
  })),
);
assert.equal(receipt("missing-output", "failure").errorClass, "INVALID_EVALUATION_RUN");
assert.equal(receipt("missing-judgment", "failure").errorClass, "INVALID_EVALUATION_DATASET");
assert.throws(() => freezeEvaluationDataset(input("missing-judgment")), /relevant qrel/);
assert.throws(() => evaluateRetrieval(dataset, input("missing-output").outputs, lexical.k));
if (test === "--test") {
  const invalid = structuredClone(experiment.arms[0]);
  invalid.outputs[0].items[0].rank++;
  assert.throws(() => checkRankings(invalid, packets), assert.AssertionError);
  const corrupted = structuredClone(packets);
  corrupted.find((p) => p.profile === "lexical" && p.kinds.join() === "raw").packet.ranked.pop();
  assert.throws(() => checkRankings(experiment.arms[0], corrupted), assert.AssertionError);
}
console.log(
  JSON.stringify(
    {
      developmentOnly: true,
      digest: resultDigest,
      manifest: dataset.manifestDigest,
      controls: test === "--test" ? ["changed-rank", "changed-packet"] : [],
      matrixPins: { submitted: requested.digest, stored: matrix.digest, equal: requested.digest === matrix.digest },
      operations,
      receipts: reopens.filter((r) => r.path.startsWith("/v1/receipts/") && r.http === 200).length,
      caveat:
        "Latency is packet conversion. Cost is incremental paid replay only. No entailment labels were submitted.",
      comparisons: material.comparisons,
      arms: material.arms.map(({ arm, report }) => ({
        profile: arm.id,
        count: report.cases.length,
        overall: report.overall,
        falseAccepts: report.cases.filter((c) => c.falseAcceptance).map((c) => c.caseId),
      })),
    },
    null,
    2,
  ),
);
