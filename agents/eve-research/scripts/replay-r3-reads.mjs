// Matched retrieval control: query every domain subject declared by the approved round-two batch.
// Usage: set BKS_EXECUTOR_URL and BKS_EXECUTOR_READER_TOKEN in the caller; pass an offline output directory.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
const out = process.argv[2];
if (
  !out ||
  process.env.BKS_EXECUTOR_URL !== "https://bks-executor.vercel.app" ||
  !process.env.BKS_EXECUTOR_READER_TOKEN
)
  throw Error("Expected the fixture's Biotech reader configuration and an output directory");
const read = (file) => JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
const dir = "reviews/batch-r2-1/intents";
const inputs = readdirSync(dir).map((f) => read(join(dir, f)));
const pins = { schemaReleaseDigest: inputs[0].pins.schemaReleaseDigest };
const types = new Map();
for (const i of inputs)
  for (const s of i.subjects)
    if (s.nodeType) {
      if (!types.has(s.nodeType)) types.set(s.nodeType, new Set());
      types.get(s.nodeType).add(s.name);
    }
const calls = [],
  rows = { R1: [], R2: [] };
async function call(route, body) {
  const res = await fetch(process.env.BKS_EXECUTOR_URL + "/kg/" + route, {
    method: "POST",
    redirect: "error",
    headers: { "content-type": "application/json", "x-api-key": process.env.BKS_EXECUTOR_READER_TOKEN },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60000),
  });
  if (!res.ok) throw Error(route + " HTTP " + res.status);
  const result = await res.json();
  if (!["ok", "empty"].includes(result.status))
    throw Error(body.intentId + " " + result.status + " " + JSON.stringify(result.reasons).slice(0, 350));
  for (const p of result.parts ?? [])
    if (!["ok", "empty"].includes(p.status)) throw Error(body.intentId + " " + p.status);
  calls.push({
    route,
    body,
    rowsSha256: createHash("sha256")
      .update(JSON.stringify(result.parts.map((p) => p.rows)))
      .digest("hex"),
    counts: result.parts.map((p) => p.rows.length),
  });
  return result.parts.flatMap((p) => p.rows);
}
const typed = (id, op) => ({
  schemaVersion: "biotech-knowledge-read-intent.v2",
  intentId: "control-" + id,
  pins,
  purpose: "Matched pre-approval retrieval control",
  operations: [{ opId: "op", ...op }],
});
const subjects = [];
for (const [label, names] of types) {
  const list = await call("read", typed("list-" + label, { op: "list", nodeType: label, limit: 500 }));
  for (const row of list) {
    const n = row.node;
    if (names.has(n.name)) subjects.push({ label, uid: n.uid, name: n.name });
  }
}
if (!subjects.length) throw Error("No approved fixture subjects resolved by exact name");
const template = {
  id: "K/Q-K-15",
  statementDigest: "sha256:7173d178598cb84941238c5ae1e3c0feb198f335a831a2e2dd55e04010583af8",
};
const unpack = (x) => (x && typeof x === "object" && "$type" in x ? x.value : x);
const summarize = (n) => (n ? { uid: n.uid, name: n.name } : null);
let next = 0;
await Promise.all(
  Array.from({ length: 4 }, async () => {
    while (next < subjects.length) {
      const i = next++,
        s = subjects[i];
      const r = await call("read", typed("r1-" + i, { op: "assertion", about: { uid: s.uid }, limit: 100 }));
      rows.R1.push({
        subject: s,
        rows: r.map((x) => ({
          id: x.assertion.uid,
          predicate: x.assertion.predicate,
          value: unpack(x.assertion.valueNumber) ?? x.assertion.valueString ?? x.assertion.valueBoolean,
          unit: x.assertion.unitCode,
          validFrom: unpack(x.assertion.validFrom),
          validObservedAt: unpack(x.assertion.validObservedAt),
          subject: summarize(x.subject),
          object: summarize(x.object),
          asserter: summarize(x.asserter),
          evidence: x.evidence,
        })),
      });
      const t = await call("read/cypher", {
        schemaVersion: "biotech-cypher-read-intent.v1",
        intentId: "control-r2-" + i,
        pins,
        bindingRef: "internal",
        purpose: "Matched pre-approval retrieval control",
        template,
        parameters: { label: s.label, uid: s.uid },
      });
      rows.R2.push({ subject: s, rows: t });
    }
  }),
);
mkdirSync(out, { recursive: true });
for (const arm of ["R1", "R2"])
  writeFileSync(
    join(out, arm + ".json"),
    JSON.stringify(rows[arm].sort((a, b) => a.subject.uid.localeCompare(b.subject.uid))),
  );
writeFileSync(
  join(out, "requests.json"),
  JSON.stringify(calls.sort((a, b) => a.body.intentId.localeCompare(b.body.intentId))),
);
console.log(
  "subjects",
  subjects.length,
  "typed rows",
  rows.R1.flatMap((x) => x.rows).length,
  "catalog rows",
  rows.R2.flatMap((x) => x.rows).length,
  "verified requests",
  calls.length,
);
