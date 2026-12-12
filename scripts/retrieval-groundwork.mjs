// Offline U37 contract exercise. The deterministic vectors have no semantic quality.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { DeterministicFakeEmbeddingAdapter } from "../packages/retrieval/src/embeddings/fake.ts";
const root = "fixtures/retrieval-groundwork/";
const read = (path) => readFileSync(path, "utf8").replaceAll("\r\n", "\n");
const load = (name) => JSON.parse(read(`${root}${name}`));
const digest = (value) =>
  `sha256:${createHash("sha256")
    .update(typeof value === "string" ? value : JSON.stringify(value))
    .digest("hex")}`;
const freeze = (name, data) => {
  const path = `${root}${name}.json`;
  const bytes = `${JSON.stringify(data, null, 2)}\n`;
  if (process.argv.includes("--freeze")) writeFileSync(path, bytes);
  assert.equal(digest(read(path)), digest(bytes), path);
};
const ledger = "../../belllabs-design/ai-engineer/database/postgres/provenance/query-ledger/QUERY-LEDGER.jsonl";
if (existsSync(ledger)) {
  const text = read(ledger);
  const rows = text.trim().split("\n").map(JSON.parse);
  const count = (f) => new Set(rows.map(f)).size;
  const normalized = rows.map((r) => r.text.normalize("NFC").trim().toLowerCase().replace(/\s+/g, " "));
  const groups = Map.groupBy(normalized, (x) => x);
  const inventory = {
    digestLF: digest(text),
    rows: rows.length,
    uniqueText: count((r) => r.text),
    normalized: groups.size,
    numberOnly: count((r) => r.question),
    levelAndNumber: count((r) => JSON.stringify([r.level, r.question])),
    frequency: Object.fromEntries(
      [...Map.groupBy([...groups.values()], (v) => v.length)].map(([k, v]) => [k, v.length]),
    ),
    imported: 0,
  };
  freeze("ledger", inventory);
  console.log(
    "Ledger",
    inventory.rows,
    "rows,",
    inventory.uniqueText,
    "distinct texts,",
    inventory.imported,
    "imported.",
  );
} else console.log("Sibling ledger missing. Inventory unverified.");
const sdk = load("sdk.json");
const questions = load("cases.json");
const docs = [
  ...load("sources.json"),
  ...load(sdk.source).map((doc) => ({
    ...doc,
    partition: sdk.partition,
    heading: sdk.heading,
    authored: sdk.authored[doc.id],
  })),
];
assert.equal(new Set(docs.map((d) => digest(d.text))).size, docs.length);
const adapter = new DeterministicFakeEmbeddingAdapter();
const { target, sourceDigest } = load("../checkpoint-1/review.json").vector.semantic;
assert.equal(digest(docs.find((d) => d.id === "release").text), sourceDigest);
const pin = {
  model: target.embeddingModel,
  space: target.vectorSpaceVersionId,
  dimensions: target.dimensions,
  index: "fixture-cosine@1",
  provider: "deterministic-fake",
};
const index = { ...pin, ready: true };
let calls = 0;
async function embed(text) {
  calls++;
  const { item, modelDigest, observedProviderRoute } = await adapter.embedOne({
    modelSlug: pin.model,
    vectorSpaceVersionId: pin.space,
    expectedDimensions: pin.dimensions,
    input: { text, projectionId: digest(text) },
    idempotencyKey: digest([pin, text]),
  });
  assert.equal(item.inputDigest, digest(text));
  assert.equal(observedProviderRoute, pin.provider);
  return { vector: item.embedding, receipt: { input: item.inputDigest, output: item.outputDigest, modelDigest } };
}
const denied = new Set(sdk.quarantine);
const selected = docs.filter((doc) => !denied.has(doc.id));
const projections = [];
for (const doc of selected) {
  const span = { source: doc.id, rawDigest: digest(doc.text), start: 0, end: Buffer.byteLength(doc.text) };
  const provenance = {
    partition: doc.partition,
    tenant: doc.tenant,
    effective: doc.effective,
    learned: doc.learned,
    span,
  };
  for (const [kind, text, procedure] of [
    ["raw", doc.text, "exact@1"],
    ["context", `${doc.heading}\n${doc.text}`, "heading@1"],
    ["authored", doc.authored, "synthetic-author@1"],
  ]) {
    assert.ok(text);
    const approval = digest({ provenance, kind, procedure, text, pin });
    const { vector, receipt } = await embed(text);
    projections.push({ kind, text, procedure, ...provenance, approval, receipt, vector });
  }
}
function eligible(doc, q) {
  return (
    doc.tenant === q.tenant &&
    doc.partition === q.partition &&
    doc.effective <= q.effective &&
    doc.learned <= q.known &&
    !denied.has(doc.id)
  );
}
function reopen(hit, q, records = docs) {
  const { source, rawDigest, start, end } = hit.span;
  const doc = records.find((d) => d.id === source);
  if (
    !doc ||
    doc.revoked ||
    !eligible(doc, q) ||
    digest(doc.text) !== rawDigest ||
    start !== 0 ||
    end !== Buffer.byteLength(doc.text)
  )
    throw Error("RAW_PARTNER_UNAVAILABLE");
  return doc;
}
const lexical = (query, text) =>
  query
    .toLowerCase()
    .match(/[a-z]+/g)
    .filter((term) => text.toLowerCase().includes(term)).length;
async function retrieve(q, store, health = index, fallback = false) {
  const problem = !health.ready
    ? "INDEX_UNAVAILABLE"
    : Object.keys(pin).some((k) => pin[k] !== health[k])
      ? "INCOMPATIBLE_SPACE"
      : null;
  if (problem && !fallback) throw Error(problem);
  const channel = problem ? "lexical" : "vector";
  const query = channel === "vector" ? await embed(q.text) : null;
  const settings = {
    question: q,
    pin,
    observed: health,
    requested: "vector",
    fallback,
    channel,
    problem,
    limit: 10,
    fusion: "none",
    reranker: "none",
    queryReceipt: query?.receipt ?? null,
  };
  const candidates = store.rows
    .filter((r) => eligible(r, q))
    .map((row) => {
      const score = query ? query.vector.reduce((n, x, i) => n + x * row.vector[i], 0) : lexical(q.text, row.text);
      return { row, score };
    })
    .sort((a, b) => b.score - a.score);
  const ranked = [];
  const seen = new Set();
  for (const { row, score } of candidates) {
    const source = reopen(row, q);
    if (seen.has(source.id)) continue;
    seen.add(source.id);
    ranked.push({ rank: ranked.length + 1, score, kind: row.kind, projection: row.receipt.input, span: row.span });
    if (ranked.length === 10) break;
  }
  const packet = { ingestion: store.digest, settings: digest(settings), ranked, abstained: !ranked.length };
  return { settings, packet, packetDigest: digest(packet) };
}
const variants = [];
for (const kinds of [["raw"], ["raw", "context"], ["raw", "authored"], ["raw", "context", "authored"]]) {
  const rows = projections.filter((r) => kinds.includes(r.kind));
  const ingestion = {
    kinds,
    pin,
    approvalMode: "fixture-only",
    quarantine: docs.filter((d) => denied.has(d.id)).map((d) => digest(d.text)),
    members: rows.map(({ vector, ...r }) => r),
  };
  const store = { rows, digest: digest(ingestion) };
  const runs = [];
  for (const q of questions) {
    const result = await retrieve(q, store);
    assert.deepEqual(result, await retrieve(q, store));
    runs.push(result);
  }
  variants.push({ ingestion, digest: store.digest, runs });
}
const now = questions.find((q) => q.id === "now");
const testStore = { rows: projections, digest: variants.at(-1).digest };
const before = calls;
await assert.rejects(retrieve(now, testStore, { ...index, model: "wrong@1" }), /INCOMPATIBLE_SPACE/);
await assert.rejects(retrieve(now, testStore, { ...index, ready: false }), /INDEX_UNAVAILABLE/);
const alternate = await retrieve(now, testStore, { ...index, ready: false }, true);
assert.equal(alternate.settings.channel, "lexical");
assert.equal(alternate.settings.queryReceipt, null);
assert.equal(calls, before);
const hit = projections.find((r) => r.kind === "authored" && r.span.source === "release");
for (const patch of [{ revoked: true }, { tenant: "B" }, { text: "corrected" }]) {
  assert.throws(
    () =>
      reopen(
        hit,
        now,
        docs.map((d) => (d.id === "release" ? { ...d, ...patch } : d)),
      ),
    /RAW_PARTNER_UNAVAILABLE/,
  );
}
assert.throws(() => reopen(hit, now, []), /RAW_PARTNER_UNAVAILABLE/);
// Only the scorer reads judgments, after all four runs and the fallback have completed.
const judgments = load("judgments.json");
assert.deepEqual(Object.keys(judgments).sort(), questions.map((q) => q.id).sort());
for (const run of [...variants.flatMap((v) => v.runs), alternate]) {
  const { id } = run.settings.question;
  const expected = judgments[id];
  const actual = run.packet.ranked.map((r) => r.span.source);
  assert.deepEqual([...actual].sort(), [...expected].sort(), id);
  run.score = {
    recallAt10: expected.length ? expected.filter((ref) => actual.includes(ref)).length / expected.length : null,
    firstExpectedRank: expected.length ? actual.indexOf(expected[0]) + 1 : null,
    correctAbstention: expected.length ? null : run.packet.abstained,
  };
}
freeze("early", {
  version: "synthetic@1",
  questions: digest(questions),
  judgments: digest(judgments),
  variants,
  alternate,
});
console.log(
  "4 configurations × 6 cases replayed twice. Tenant and time bounds passed. Wrong model, missing index and four invalid partner cases refused. Explicit lexical fallback used zero embeddings.",
);
