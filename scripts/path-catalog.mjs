// Candidate only. Released registries and historical transport shapes remain addressable.
import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { z } from "zod";
import { candidate, digest, load } from "./schema-lab.mjs";
import { offer as decision } from "./decision-lab.mjs";
import { contracts, pathRoutes } from "../packages/knowledge-db/dist/path.js";

const files = "packages/contracts/versions";
const previous = load(`${files}/1.1.0.json`);
assert.deepEqual(candidate(), previous);
const original = load(`${files}/1.0.0.json`).document;
function apply(base, delta) {
  const merged = new Map(base.map((o) => [o.id, o]));
  for (const id of delta.removed) assert(merged.delete(id));
  for (const offer of delta.upsert) merged.set(offer.id, offer);
  return [...merged.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
const base = apply(original, previous);
assert.equal(digest(base), previous.registryHash);
const removed = ["ingest.plan", "assert.chain"];
const upsert = Object.entries(contracts).map(([id, [input, result]]) => {
  const [verb, action] = id.split(".");
  const approval = id === "ingest.approve",
    write = id === "ingest.apply",
    propose = id === "ingest.submit";
  const read = verb === "retrieve" || id === "ingest.receipt";
  const tool =
    approval || write ? null : ["evaluate", "verify"].includes(verb) ? "knowledge_evaluate" : `knowledge_${verb}`;
  const tail = approval || id === "ingest.preview" ? " <intentId>" : id === "retrieve.query" ? " <name>" : "";
  return {
    id,
    verb,
    class: read ? "read" : approval ? "person-only" : write ? "write" : propose ? "propose" : "compute",
    kind: null,
    durable: false,
    auth: "caller",
    action: read ? "knowledge.read" : approval ? "decision.record" : write ? "intent.apply" : "operation.submit",
    principals: approval ? ["person"] : write ? ["person", "service"] : ["person", "agent", "service"],
    admission: "admitted",
    requires: "path@1.2.0",
    bindings: [
      {
        host: "executor",
        api: [`POST /knowledge/${pathRoutes[id]}`],
        mcp: tool ? [tool] : [],
        cli: [`ks ${verb} ${action}${tail}`],
      },
    ],
    mcp: tool,
    exclusion: approval ? "person_only" : write ? "people_and_services" : null,
    handler: id,
    bounds: "checked",
    since: base.find((o) => o.id === id)?.since ?? "1.2.0",
    shape: "bare",
    input: z.toJSONSchema(input, { io: "input" }),
    result: z.toJSONSchema(result),
    idempotency: write || approval || propose ? "idempotencyKey" : "requestId",
  };
});
upsert.push({ ...decision, status: "bounded decision candidate" });
const document = apply(base, { removed, upsert });
assert.equal(document.length, 120);
const data = {
  version: "1.2.0",
  status: "local candidate delta",
  base: previous.registryHash,
  removed,
  registryHash: digest(document),
  entryHashes: Object.fromEntries(upsert.map((o) => [o.id, digest(o)])),
  upsert,
};
const path = `${files}/1.2.0.json`;
if (process.argv.includes("--write")) writeFileSync(path, JSON.stringify(data, null, 2) + "\n");
assert.deepEqual(JSON.parse(readFileSync(path)), data);
console.log("1.2.0", document.length, data.registryHash, "path", Object.keys(contracts).length);
