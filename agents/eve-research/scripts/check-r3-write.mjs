import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
const dir = "results/r3-write-rehearsal-20261123/";
const { cypher, parameters } = JSON.parse(readFileSync(dir + "w2.json"));
const checks = JSON.parse(readFileSync(dir + "checks.json"));
const db = "eve-r3-catalog-db";
assert.equal(
  execFileSync("docker", ["inspect", "--format", "{{.HostConfig.NetworkMode}} {{.Config.Image}}", db], {
    encoding: "utf8",
  }).trim(),
  "eve-r3-fixture-isolated neo4j:5.26-community",
);
assert.equal(
  execFileSync("docker", ["network", "inspect", "--format", "{{.Internal}}", "eve-r3-fixture-isolated"], {
    encoding: "utf8",
  }).trim(),
  "true",
);
assert.ok(!/\b(delete|detach|drop|load csv)\b/i.test(cypher));
assert.equal(parameters.runId, "r3-write-rehearsal-20261123-cypher-arm");
function literal(o) {
  if (Array.isArray(o)) return "[" + o.map(literal).join(",") + "]";
  if (o && typeof o === "object")
    return (
      "{" +
      Object.entries(o)
        .map(([k, v]) => {
          if (!/^\w+$/.test(k)) throw Error("Unexpected key");
          return k + ":" + literal(v);
        })
        .join(",") +
      "}"
    );
  return JSON.stringify(o);
}
function run(q, p = {}) {
  return execFileSync("docker", ["exec", "-i", db, "cypher-shell", "--non-interactive", "--format", "plain"], {
    input: ":param " + literal(p) + "\n" + q + ";\n",
    encoding: "utf8",
    stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const counts = () =>
  run(
    "MATCH (n {cypherArmRun:$runId}) WITH count(n) AS nodes OPTIONAL MATCH ()-[r {cypherArmRun:$runId}]->() RETURN nodes, count(r) AS edges",
    { runId: parameters.runId },
  );
const before = counts();
assert.match(before, /0, 0$/, "Use a clean disposable graph for this rehearsal");
run("EXPLAIN " + cypher, parameters);
const first = run(cypher, parameters);
const after = counts();
const second = run(cypher, parameters);
const replay = counts();
assert.equal(after, replay);
assert.notEqual(before, after);
const results = [];
for (const c of checks) {
  if (/\b(MERGE|CREATE|DELETE|DETACH|SET|REMOVE|DROP)\b/i.test(c.cypher.replace(/\/\/[^\n]*/g, "")))
    throw Error("Check is not read-only");
  try {
    results.push({
      name: c.name,
      rows: run(
        c.cypher
          .replace(/\/\/[^\n]*/g, "")
          .trim()
          .replace(/;$/, ""),
        c.parameters ?? {},
      ),
    });
  } catch (e) {
    results.push({ name: c.name, error: String(e.stderr).slice(0, 450) });
  }
}
if (process.argv[2])
  writeFileSync(process.argv[2], JSON.stringify({ before, after, replay, first, second, results }, null, 2));
console.log({ before, after, replay, checks: results.length, failed: results.filter((r) => r.error).length });
