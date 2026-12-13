// Isolated process. Input is the question set and binding pins only. No producer state.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildStore, health, profiles, reopen, runQuery, variants } from "./domain-store.mjs";
const { bindings, questions } = JSON.parse(readFileSync(0, "utf8"));
const { sources } = JSON.parse(readFileSync("fixtures/domain-retrieval/sources.json"));
const store = await buildStore(sources, bindings);
assert.equal(health(store), null);
const packets = [],
  passages = {};
for (const q of questions) {
  for (const channel of ["named", "exact", "text", "relationship", "hybrid"]) {
    const kinds = channel === "hybrid" ? variants[3] : variants[0];
    const profile = profiles.find((p) => p.name === channel);
    const result = await runQuery(store, sources, q, profile, kinds);
    const identity = {
      id: q.id,
      question: q.question,
      domain: q.domain,
      tenant: q.tenant,
      at: q.at,
      known: q.known,
      channel,
      kinds,
    };
    if (result.unsupported) {
      packets.push({ ...identity, unsupported: result.unsupported, request: result.runId, lookups: 0 });
      continue;
    }
    const { ranked, abstain, runId } = result.packet;
    assert.equal(new Set(ranked.map((h) => h.source)).size, ranked.length);
    for (const hit of ranked) {
      const raw = store.records.find((r) => r.id === `${hit.source}/raw`);
      const projection = store.records.find((r) => r.id === hit.projection);
      const quote = reopen(sources, raw, q);
      assert.equal(quote, reopen(sources, projection, q));
      assert.equal(raw.locators[0].quoteDigest, hit.quoteDigest);
      passages[hit.source] = { quote, locator: raw.locators[0], capture: raw.captureDigest };
    }
    packets.push({ ...identity, runId, packet: result.digest, abstain, lookups: 1 + ranked.length, ranked });
  }
}
process.stdout.write(JSON.stringify({ head: store.index.head, passages, packets }));
