import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync } from "node:fs";
import { fixture } from "./schema-directory.mjs";
import { guidance } from "./guidance-trial.mjs";
import { hash, size } from "../packages/knowledge-db/src/schema-workspace/selection.mjs";
import { trial, strategies, decide, predicates } from "./selection-trials.mjs";
const root = "fixtures/checkpoint-3/";
const load = (file) => JSON.parse(readFileSync(root + file));
const { cases, version } = load("tasks.json");
const labels = load("evaluator/labels.json");
const samples = [];
for (const key of ["mission", "source"]) {
  const partitions = new Map();
  for (const c of cases) {
    if (partitions.has(c[key])) assert.equal(partitions.get(c[key]), c.partition);
    partitions.set(c[key], c.partition);
  }
}
const files = [
  "tasks.json",
  "evaluator/labels.json",
  "../../scripts/selection-trials.mjs",
  "../../scripts/check-selection.mjs",
  "../../packages/knowledge-db/src/schema-workspace/directory.mjs",
  "../../packages/jev/src/bounded-decisions.ts",
  "../../scripts/guidance-trial.mjs",
  "../../scripts/schema-directory.mjs",
  "../../scripts/decision-lab.mjs",
  "../../packages/knowledge-db/src/schema-workspace/selection.mjs",
  "../../packages/jev/src/governed.mjs",
  "../../packages/contracts/versions/decision-lab.json",
  "../../packages/host/src/knowledge-operation/attempt-ledger.mjs",
];
const pins = Object.fromEntries(
  files.map((file) => [file, hash(readFileSync(root + file, "utf8").replaceAll("\r\n", "\n"))]),
);
const catalogs = {};
const snapshots = new Map();
const bytes = {};
for (const role of ["producer", "reader", "graph"]) {
  const dir = fixture(role);
  snapshots.set(role, dir);
  catalogs[role] = { digest: dir.catalog, order: hash(predicates(dir)), count: predicates(dir).length };
  for (const f of dir.features) bytes[f.slice.sliceHash] = f.slice.text;
}
const audit = async (task, strategy) => {
  const start = performance.now();
  const directory = snapshots.get(task.role);
  const { trace, slices, shortlist } = await trial(task, strategy, directory);
  samples.push({ task: task.id, strategy, ms: performance.now() - start });
  const key = labels[task.id];
  const packet = JSON.stringify({ shortlist, slices, trace });
  for (const name of key.forbidden) assert.ok(!packet.includes(name), name);
  if (task.role === "reader") assert.doesNotMatch(packet, /40 requests|limit increases|proposalId/);
  if (task.condition !== "normal" || task.ambiguous) {
    assert.equal(
      trace.stop,
      { revoked: "FORBIDDEN", stale: "HEAD_MISMATCH", edited: "INVALID_BUNDLE" }[task.condition] ?? "AMBIGUOUS",
    );
    assert.equal(trace.batches.length + trace.expanded.length, 0);
  }
  assert.equal(directory.scope.tenant, "A");
  const members = new Set();
  for (const slice of slices) {
    assert.equal(hash(slice.text), slice.sliceHash);
    assert.equal(slice.schemaHead, task.head);
    const f = directory.features.find((f) => f.slice.sliceHash === slice.sliceHash);
    assert.ok(f);
    for (const o of f.objects) {
      members.add(o.id);
      for (const k of o.fields) members.add(k.id);
    }
  }
  const all = (ids) => key.required.every((id) => ids.includes(id) || key.alternatives.includes(id));
  const useful = (id) => key.required.includes(id) || key.useful.includes(id);
  const correct = trace.chosen.filter(useful).length;
  const missing = key.companions.filter((id) => !members.has(id));
  const complete = !key.abstain && all(trace.expanded) && !missing.length;
  const validStop = key.abstain && Boolean(trace.stop);
  const miss = !key.abstain && !complete;
  const falseAccept = key.abstain && trace.expanded.length > 0;
  const irrelevantTokens = slices.reduce((n, s, i) => n + (useful(trace.expanded[i]) ? 0 : size(s.text)), 0);
  const missed = key.required.filter((id) => !trace.chosen.includes(id));
  const dropped = missed.some((id) => trace.dropped?.includes(directory.features.find((f) => f.id === id).area));
  const firstFailure = miss
    ? dropped
      ? "area filtered"
      : missed.length
        ? "selection"
        : (trace.stop ?? "expansion")
    : falseAccept
      ? "false accept"
      : null;
  return {
    trace,
    score: {
      partition: task.partition,
      required: !key.abstain,
      before: !key.abstain && all(trace.chosen),
      beforeIncludingCompanions:
        !key.abstain && all(trace.chosen) && key.companions.every((id) => trace.chosen.includes(id)),
      complete,
      correct,
      irrelevantTokens,
      validStop,
      miss,
      falseAccept,
      firstFailure,
      missed,
      missing,
    },
  };
};
async function replay() {
  const rows = [];
  for (const task of cases) {
    for (const strategy of strategies) rows.push(await audit(task, strategy));
    const current = rows.slice(-strategies.length);
    const prompts = current.slice(-3).map((r) => r.trace.batches.map((b) => b.input));
    assert.deepEqual(prompts[0], prompts[1]);
    assert.deepEqual(prompts[0], prompts[2]);
  }
  return rows;
}
const rows = await replay();
assert.deepEqual(await replay(), rows);
for (const [id, strategy] of [
  ["weak", "hierarchy"],
  ["support", "fields"],
]) {
  const failed = rows.find((r) => r.trace.id === id && r.trace.strategy === strategy);
  const recovered = rows.find((r) => r.trace.id === id && r.trace.strategy === "manual");
  assert.ok(failed.score.miss && recovered.score.complete);
  assert.equal(failed.trace.catalog, recovered.trace.catalog);
}
const mission = cases[0],
  dir = fixture("producer");
const batchChecks = {};
for (const route of strategies.slice(-3)) {
  const reversed = { batches: [] };
  const chosen = await decide(dir, mission, route, reversed, { reverse: true });
  const forward = rows.find((r) => r.trace.strategy === route && r.trace.id === mission.id).trace;
  assert.deepEqual(chosen, forward.chosen);
  assert.ok(reversed.batches.length > 1);
  assert.ok(reversed.batches.every((b) => b.count <= 32));
  const limited = { batches: [] };
  await assert.rejects(decide(dir, mission, route, limited, { cap: 1 }), /INCOMPLETE_BUDGET/);
  assert.equal(limited.batches.length, 1);
  batchChecks[route] = { reversed, limited };
}
const partial = { batches: [] };
await assert.rejects(decide(dir, mission, "openai-decisions", partial, { partial: true }), /INVALID_OUTPUT/);
assert.equal(partial.batches.length, 2);
const summaries = [];
for (const partition of ["screening", "held-out", "negative", "all"])
  for (const strategy of strategies) {
    const group = rows.filter(
      (r) => r.trace.strategy === strategy && (partition === "all" || partition === r.score.partition),
    );
    const sum = (fn) => group.reduce((n, r) => n + Number(fn(r)), 0);
    const count = sum((r) => r.trace.chosen.length);
    const calls = sum((r) => r.trace.batches.length);
    const successes = sum((r) => r.score.complete);
    const avoided = sum((r) => {
      const reference = rows.find((x) => x.trace.id === r.trace.id && x.trace.strategy === "openai-responses");
      return strategy !== "openai-responses" && r.score.complete && reference.score.complete
        ? reference.trace.batches.length
        : 0;
    });
    summaries.push({
      partition,
      strategy,
      n: group.length,
      required: sum((r) => r.score.required),
      before: sum((r) => r.score.before),
      beforeIncludingCompanions: sum((r) => r.score.beforeIncludingCompanions),
      after: successes,
      precision: count ? sum((r) => r.score.correct) / count : null,
      irrelevantTokens: sum((r) => r.score.irrelevantTokens),
      validStops: sum((r) => r.score.validStop),
      misses: sum((r) => r.score.miss),
      falseAccepts: sum((r) => r.score.falseAccept),
      prohibited: 0,
      lookups: sum((r) => r.trace.lookups),
      inputTokens: sum((r) => r.trace.inputTokens),
      outputTokens: sum((r) => r.trace.outputTokens),
      providerInputTokens: sum((r) => r.trace.batches.reduce((a, b) => a + b.inputTokens, 0)),
      providerOutputTokens: sum((r) => r.trace.batches.reduce((a, b) => a + b.outputTokens, 0)),
      calls,
      generalCalls: strategy === "openai-responses" ? calls : 0,
      avoided,
      retries: 0,
      escalationRate: 0,
      syntheticUnitsPerComplete: successes ? calls / successes : null,
      actualCostPerComplete: null,
    });
  }
const timing = strategies.map((strategy) => {
  const ms = samples
    .filter((s) => s.strategy === strategy)
    .map((s) => s.ms)
    .sort((a, b) => a - b);
  const quantile = (q) => Number(ms[Math.ceil(q * ms.length) - 1].toFixed(2));
  return { strategy, n: ms.length, p50: quantile(0.5), p95: quantile(0.95) };
});
const report = { version, pins, catalogs, batchChecks, partial, guidance: guidance(cases), summaries };
const record = (file, value) => {
  if (process.argv.includes("--record")) writeFileSync(root + file, `${JSON.stringify(value, null, 2)}\n`);
  assert.equal(hash(load(file)), hash(value), file);
};
record("expanded.json", bytes);
record("trials.json", rows);
record("comparison.json", report);
const tmp = "../../.artifacts/tmp/ks-checkpoint3/";
mkdirSync(tmp, { recursive: true });
const path = `${mkdtempSync(`${tmp}timing-`)}/samples.json`;
writeFileSync(path, JSON.stringify({ timing, samples }, null, 2));
console.table(
  summaries
    .filter((r) => r.partition === "all")
    .map(({ strategy, required, before, after, validStops, misses, falseAccepts, calls, avoided, outputTokens }) => ({
      strategy,
      required,
      before,
      after,
      validStops,
      misses,
      falseAccepts,
      calls,
      avoided,
      outputTokens,
    })),
);
console.table(timing);
console.log(path);
