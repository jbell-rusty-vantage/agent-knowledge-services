import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { inventory } from "./domain-inventory.mjs";
import { digest } from "./domain-store.mjs";

const read = (name) => JSON.parse(readFileSync(`fixtures/${name}.json`));
const ids = [
  "quota-before",
  "quota-after",
  "quota-dispute",
  "model-pin",
  "orchestrate",
  "lookup-workflow",
  "fanout",
  "gap",
  "old-label",
  "new-label",
  "substance",
  "label-trial",
  "arm",
  "outcome",
  "salt",
  "trial-gap",
  "cross-tenant",
  "cross-tenant-bio",
];
const { bindings } = inventory();
const questions = read("domain-retrieval/cases").cases.filter((q) => ids.includes(q.id));
assert.equal(questions.length, ids.length);
const replay = () =>
  JSON.parse(
    execFileSync(process.execPath, ["--import", "tsx", "scripts/checkpoint-reader.mjs"], {
      input: JSON.stringify({ bindings, questions }),
      maxBuffer: 8 * 1024 * 1024,
      encoding: "utf8",
      windowsHide: true,
    }),
  );
const observation = replay();
assert.deepEqual(replay(), observation);

// Evaluation begins after both independent runs have exited.
const baseline = read("domain-retrieval/comparison");
const { domains } = read("domain-evidence/companion.v1");
const { head, passages, packets } = observation;
assert.equal(head, baseline.index.head);
const find = (id, channel) => packets.find((p) => p.id === id && p.channel === channel);
let derived = 0;
for (const p of packets) {
  const frozen = baseline.runs.find((r) => r.id[2] === p.id && r.id[3] === p.channel && r.id[4] === p.kinds.join("+"));
  if (p.unsupported) {
    assert.equal(p.unsupported, frozen.unsupported);
    continue;
  }
  assert.equal(p.packet, frozen.packet);
  if (p.tenant === "B") assert.equal(p.ranked.length, 0);
  derived += p.ranked.filter((h) => !h.projection.endsWith("/raw")).length;
}
assert.ok(derived > 0);
const uses = [];
for (const d of domains) {
  for (const r of [d.first, d.text, d.structured]) {
    const selection = r === d.first ? d.earlier : d.current;
    for (const u of r.manifest.uses) {
      const f = selection.findings.find((f) => f.support.id === u.support.id);
      const hits = f.links.map((l) => {
        const event = selection.encounters.find((x) => x.receipt === l.receipt);
        const p = find(event.case, event.channel);
        assert.equal(p.packet, event.packet);
        const h = p.ranked.find((h) => h.source === l.ref.id);
        const c = selection.captures.find((c) => c.fragment.id === h.source).fragment;
        assert.equal(h.rank, l.rank);
        assert.equal(passages[h.source].capture, c.capture.digest);
        assert.equal(h.quoteDigest, c.selectedDigest);
        return {
          case: event.case,
          packet: p.packet,
          rank: h.rank,
          source: h.source,
          role: f.support.contrary.some((x) => x.id === h.source) ? "contrary" : "required",
        };
      });
      uses.push({
        domain: d.domain,
        question: f.question,
        revision: r.envelope.revision,
        bundle: r.envelope.bundle,
        occurrence: u.occurrence.id,
        support: u.support.digest,
        hits,
      });
    }
  }
}
const comparisons = [];
for (const [id, targets] of [
  ["lookup-workflow", ["runbook", "sdk-retry"]],
  ["orchestrate", ["runbook", "sdk-retry"]],
  ["substance", ["material", "compound"]],
]) {
  for (const channel of ["exact", "text", "relationship"]) {
    const p = find(id, channel);
    const ranks = targets.map((t) => p.ranked.find((h) => h.source === t)?.rank ?? null);
    const run = baseline.runs.find((r) => r.packet === p.packet);
    assert.deepEqual(ranks, run.ranks);
    comparisons.push({
      id,
      question: p.question,
      channel,
      targets,
      ranks,
      recallAt10: run.recall,
      opens: p.ranked.length,
      lookups: p.lookups,
      packet: p.packet,
    });
  }
}
const gaps = ["gap", "trial-gap"].map((id) => {
  const p = find(id, "text");
  const hits = p.ranked.map((h) => passages[h.source].quote);
  const supported = hits.some((q) =>
    id === "gap" ? /platinum/i.test(q) && /indemnity/i.test(q) : /pediatric/i.test(q) && /fracture/i.test(q),
  );
  assert.equal(supported, false);
  if (id === "trial-gap") {
    assert.equal(hits.length, 10);
    assert.equal(p.abstain, null);
  }
  return {
    id,
    question: p.question,
    textHits: hits.length,
    retrievalAbstained: p.abstain !== null,
    exactHits: find(id, "exact").ranked.length,
    claim: supported ? "review" : "withheld",
  };
});
const result = {
  version: "targeted-replay@1",
  bindings,
  head,
  requests: packets.length,
  unsupported: packets.filter((p) => p.unsupported).length,
  derived,
  comparisons,
  gaps,
  uses,
  passages,
  packets,
};
const path = "fixtures/domain-retrieval/targeted.v1.json";
if (process.argv.includes("--record")) writeFileSync(path, `${JSON.stringify(result, null, 2)}\n`);
assert.equal(digest(JSON.parse(readFileSync(path))), digest(result));
console.table(comparisons.map(({ id, channel, ranks, lookups }) => ({ id, channel, ranks: ranks.join("/"), lookups })));
console.log(
  "U37",
  result.requests,
  "requests twice",
  result.unsupported,
  "unsupported per run",
  derived,
  "derived hits per run",
  uses.length,
  "uses reopened",
  gaps,
);
