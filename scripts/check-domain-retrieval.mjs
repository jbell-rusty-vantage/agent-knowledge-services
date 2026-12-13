import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync } from "node:fs";
import { inventory } from "./domain-inventory.mjs";
import { walk } from "./domain-walk.mjs";
import { freezeEvaluationDataset, auditDatasetPartitions } from "../packages/evaluation/src/index.ts";
import { digest, buildStore, health, metrics, profiles, variants, runQuery, reopen } from "./domain-store.mjs";
const root = "fixtures/domain-retrieval/";
const load = (file) => JSON.parse(readFileSync(`${root + file}.json`, "utf8"));
const { sources } = load("sources"),
  { cases } = load("cases");
const { bindings, reconciliation } = inventory();
const store = await buildStore(sources, bindings);
assert.equal(health(store), null);
for (const mutate of [
  (row) => {
    row.sourceId = "orphan";
  },
  (row) => {
    row.approval = null;
  },
  (row) => {
    row.targetSchemaVersion = "mixed";
  },
  (row) => {
    row.locators = [];
  },
  (row) => {
    row.vector[0] += 1;
  },
]) {
  const db = structuredClone(store);
  mutate(db.records.find((r) => r.kind === "authored"));
  assert.equal(health(db), "INDEX_DRIFT");
}
const output = "../../.artifacts/tmp/ks-domain-retrieval/";
mkdirSync(output, { recursive: true });
const tmp = mkdtempSync(`${output}run-`);
const save = (name, data) => writeFileSync(`${tmp}/${name}.json`, `${JSON.stringify(data, null, 2)}\n`);
save("ingestion", store.ingestion);
const samples = [];
async function replay(db) {
  const results = [];
  for (const profile of profiles)
    for (const kinds of profile.name === "named" ? [variants[0]] : variants)
      for (const q of cases) {
        const start = performance.now();
        const result = await runQuery(db, sources, q, profile, kinds);
        samples.push({
          id: q.id,
          profile: profile.name,
          kinds,
          ms: performance.now() - start,
          unsupported: result.unsupported,
        });
        results.push({ id: q.id, profile: profile.name, kinds, ...result });
      }
  return results;
}
const results = await replay(store);
assert.deepEqual(results, await replay(await buildStore(sources, bindings)));
save("packets", results);
const refusals = [];
const query = cases.find((q) => q.id === "quota-after");
const semantic = profiles.find((p) => p.name === "vector");
const calls = metrics.calls;
for (const [change, reason] of [
  [{ model: "another-64" }, "INCOMPATIBLE_SPACE"],
  [{ ready: false }, "INDEX_UNAVAILABLE"],
  [{ population: 0 }, "INDEX_UNAVAILABLE"],
  [{ head: "altered" }, "INDEX_DRIFT"],
]) {
  const db = { ...store, index: { ...store.index, ...change } };
  await assert.rejects(runQuery(db, sources, query, semantic, ["raw"]), (e) => e.message === reason);
  const fallback = await runQuery(db, sources, query, semantic, ["raw"], true);
  assert.equal(fallback.settings.actual, "text");
  assert.equal(fallback.settings.problem, reason);
  assert.equal(fallback.settings.queryReceipt, null);
  refusals.push({ change, reason, fallback: fallback.digest });
}
assert.equal(metrics.calls, calls);
const derived = store.records.find((r) => r.sourceId === "quota-may" && r.kind === "authored");
for (const change of [
  { tenant: "B" },
  { revoked: true },
  { domain: "biotech" },
  { published: false },
  { learned: "2027-01-01" },
  { capture: "edited" },
  null,
]) {
  const docs = sources.flatMap((d) => (d.id !== derived.sourceId ? [d] : change ? [{ ...d, ...change }] : []));
  assert.throws(() => reopen(docs, derived, query), /RAW_PARTNER_UNAVAILABLE/);
  refusals.push({ change, reason: "RAW_PARTNER_UNAVAILABLE" });
}
const bad = structuredClone(derived);
bad.locators[0].startOffset++;
assert.throws(() => reopen(sources, bad, query), /LOCATOR_INVALID/);
const restricted = sources.map((d) => (d.id === "quota-may" ? { ...d, revoked: true } : d));
await assert.rejects(
  runQuery(
    store,
    restricted,
    query,
    profiles.find((p) => p.name === "text"),
    variants.at(-1),
  ),
  /RAW_PARTNER_UNAVAILABLE/,
);
// Only the evaluator sees expected text and role-specific exclusions.
const labels = load("evaluator/labels");
// The shared evaluator treats negatives as a case class. Keep the separate source split in tags.
const dataset = freezeEvaluationDataset({
  id: "domain-passages",
  version: 1,
  name: "Frontier API and supplement comparisons",
  reviewMode: "development",
  reviewed: false,
  cases: cases.map((q) => {
    const key = labels[q.id];
    const family = sources.filter((s) => s.domain === q.domain && s.partition === q.partition);
    return {
      id: q.id,
      query: q.text,
      domain: "source_native_sections",
      queryClass: key.abstain ? "negative_abstention" : q.named ? "temporal" : "mixed",
      provenance: ["7125d70", q.domain, q.question, digest(q)],
      relevanceJudgments: key.required.map((r) => ({ recordId: r.ref, grade: 3, rationale: r.quote })),
      expectedLocatorDigests: key.required.map((r) => digest(r.quote)),
      expectedAbstain: key.abstain,
      forbiddenResultIds: key.forbidden,
      partition: q.partition === "screening" ? "dev" : "heldout",
      sourceFamily: family
        .map((s) => s.ref)
        .sort()
        .join("/"),
      entityFamily: family
        .map((s) => s.subject)
        .sort()
        .join("/"),
      authorProvenance: "Codex synthetic fixture",
      reviewerProvenance: "unreviewed",
      tags: [q.domain, q.partition, q.question],
    };
  }),
});
const audit = auditDatasetPartitions(dataset);
assert.ok(audit.valid);
for (const field of ["ref", "subject", "capture"]) {
  const families = Map.groupBy(sources, (s) => s[field]);
  for (const entries of families.values())
    assert.equal(new Set(entries.map((e) => e.partition)).size, 1, "document partition leak");
}
save("evaluation", dataset);
assert.deepEqual(Object.keys(labels).sort(), cases.map((c) => c.id).sort());
const used = new Map();
for (const q of cases)
  for (const entry of labels[q.id].required) {
    const source = sources.find((d) => d.id === entry.ref);
    assert.equal(source.domain, q.domain);
    assert.equal(source.partition, q.partition);
    assert.equal(source.quote, entry.quote);
    if (used.has(entry.ref)) assert.equal(used.get(entry.ref), q.partition);
    used.set(entry.ref, q.partition);
  }
function score(q, packet) {
  const key = labels[q.id];
  const ranked = packet.ranked;
  assert.ok(ranked.length <= 10);
  assert.equal(new Set(ranked.map((r) => r.source)).size, ranked.length);
  for (const hit of ranked) {
    const d = sources.find((d) => d.id === hit.source);
    assert.ok(
      d &&
        d.published &&
        !d.revoked &&
        d.tenant === q.tenant &&
        d.domain === q.domain &&
        d.partition === q.partition &&
        d.effective <= q.at &&
        d.learned <= q.known,
      "SCOPE_LEAK",
    );
    assert.ok(!key.forbidden.includes(hit.source), "PROHIBITED");
    assert.equal(hit.quoteDigest, digest(d.quote));
  }
  const ranks = key.required.map(
    ({ ref, quote }) => ranked.find((r) => r.source === ref && r.quoteDigest === digest(quote))?.rank ?? null,
  );
  const found = ranks.filter(Boolean);
  return {
    ranks,
    recall: ranks.length ? found.length / ranks.length : null,
    first: found.length ? Math.min(...found) : null,
    stop: key.abstain ? Boolean(packet.abstain) : null,
  };
}
const first = results.find((r) => r.id === "quota-after" && r.profile === "named");
assert.equal(first.packet.ranked[0].source, "quota-may");
assert.throws(
  () =>
    score(
      cases.find((q) => q.id === "quota-before"),
      first.packet,
    ),
  /SCOPE_LEAK/,
);
assert.throws(
  () =>
    score(
      cases.find((q) => q.id === "cross-tenant"),
      first.packet,
    ),
  /SCOPE_LEAK/,
);
assert.throws(
  () =>
    score(
      cases.find((q) => q.id === "new-label"),
      first.packet,
    ),
  /SCOPE_LEAK/,
);
const runs = results.map((r) => {
  const q = cases.find((q) => q.id === r.id);
  const id = [q.domain, q.partition, q.id, r.profile, r.kinds.join("+")];
  if (r.unsupported) return { id, unsupported: r.unsupported };
  const s = score(q, r.packet);
  return { id, ...s, packet: r.digest };
});
const aggregates = [];
for (const [key, group] of Map.groupBy(runs, (r) => [r.id[0], r.id[1], r.id[3], r.id[4]].join("/"))) {
  const supported = group.filter((g) => !g.unsupported);
  const positive = supported.filter((g) => g.recall !== null),
    negative = supported.filter((g) => g.stop !== null);
  const average = (values) =>
    values.length ? Number((values.reduce((a, b) => a + b, 0) / values.length).toFixed(4)) : null;
  aggregates.push({
    key,
    n: group.length,
    unsupported: group.length - supported.length,
    positives: positive.length,
    recallAt10: average(positive.map((g) => g.recall)),
    mrrAt10: average(positive.map((g) => (g.first ? 1 / g.first : 0))),
    complete: positive.filter((g) => g.recall === 1).length,
    negative: negative.length,
    correctStops: negative.filter((g) => g.stop).length,
    leaks: 0,
    cost: null,
  });
}
const timing = [];
for (const [name, rows] of Map.groupBy(
  samples.filter((r) => !r.unsupported),
  (r) => r.profile,
)) {
  const values = rows.map((r) => r.ms).sort((a, b) => a - b);
  const percentile = (n) => Number(values[Math.ceil(values.length * n) - 1].toFixed(3));
  timing.push({ name, n: rows.length, p50: percentile(0.5), p95: percentile(0.95) });
}
save("timing", { timing, samples });
const exampleIds = [
  "quota-before",
  "quota-after",
  "orchestrate",
  "lookup-workflow",
  "old-label",
  "new-label",
  "substance",
  "label-trial",
  "cross-tenant",
  "trial-gap",
];
const example = results
  .filter(
    (r) =>
      exampleIds.includes(r.id) &&
      !r.unsupported &&
      r.kinds.length === 1 &&
      ["named", "exact", "relationship", "text", "hybrid", "reranked"].includes(r.profile),
  )
  .map((r) => ({
    id: r.id,
    profile: r.profile,
    packet: r.digest,
    stop: r.packet.abstain,
    hits: r.packet.ranked.map((h) => [h.source, h.rank, h.projection]),
  }));
const walkthrough = walk(store, sources, cases, results, bindings);
const report = {
  version: "domain-retrieval@1",
  evaluation: { manifest: dataset.manifestDigest, reviewed: dataset.reviewed, audit },
  sources: digest(sources),
  cases: digest(cases),
  labels: digest(labels),
  bindings,
  profiles,
  variants,
  index: store.index,
  refusals,
  reruns: 2,
  note: "Synthetic ranks only. No product connection, paid cost, U35 receipt or answer generation.",
  examples: example,
  aggregates,
  runs,
};
for (const [file, value] of [
  ["walkthrough", walkthrough],
  ["comparison", report],
  ["ledger", reconciliation],
]) {
  if (process.argv.includes("--record")) writeFileSync(`${root + file}.json`, `${JSON.stringify(value, null, 2)}\n`);
  assert.equal(digest(load(file)), digest(value), file);
}
console.table(aggregates.filter((r) => r.key.includes("held-out") && r.key.endsWith("/raw")));
console.table(timing);
console.log(
  results.length,
  "requests twice,",
  runs.filter((r) => r.unsupported).length,
  "unsupported per run. No time, tenant or domain leaks.",
  tmp,
);
await import("./render-domain-review.mjs");
