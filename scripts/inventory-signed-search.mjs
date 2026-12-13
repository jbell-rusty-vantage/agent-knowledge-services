import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
function inspect(project, path) {
  const root = `../../aiengineer/${project}`;
  const git = (...args) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8" }).trim();
  assert.equal(git("status", "--porcelain", "--", path), "", "signed search source has local changes");
  const text = readFileSync(`${root}/${path}`, "utf8").replaceAll("\r\n", "\n");
  return {
    project,
    path,
    revision: git("rev-parse", "HEAD"),
    digest: createHash("sha256").update(text).digest("hex"),
    text,
  };
}
const { text: client, ...service } = inspect(
  "ai-engineer-services",
  "packages/application/src/knowledge/search-knowledge.ts",
);
const { text: sql, ...contract } = inspect(
  "agent-engineer-db-contract",
  "supabase/migrations/20261115130000_build08_d82_signed_in_knowledge_reads.sql",
);
const args = client.match(/session, "search_knowledge", \{([\s\S]*?)\n {2}\}\);/)?.[1];
assert.ok(args);
assert.match(args, /p_query: payload.query/);
assert.match(args, /p_lenses: /);
assert.doesNotMatch(args, /p_query_embedding|p_workspace_ids/);
assert.match(sql, /function api.search_knowledge\(p_query text, p_query_embedding halfvec default null/);
assert.match(sql, /not \(p_lenses <@ array\['corpus','evidence'\]::text\[\]\)/);
assert.match(sql, /revoke execute on function api.search_knowledge_1536\(uuid, halfvec, integer\) from authenticated/);
const inventory = {
  service,
  contract,
  rpc: "api.search_knowledge",
  arguments: args
    .trim()
    .split("\n")
    .map((s) => s.trim()),
  optional: "p_query_embedding halfvec default null",
  supplied: false,
  allowedLenses: ["corpus", "evidence"],
  workspaceParameter: false,
  proof: "Source inspection only. Installed grants, indexes and returned channels unknown.",
};
// The checkpoint records the reviewed source, including the HEAD at review time.
// Verify both a new observation and the historical bytes, even during --write.
const original = JSON.parse(readFileSync("fixtures/checkpoint-2/signed-search.json", "utf8"));
for (const key of ["service", "contract"]) {
  const { project, revision, path, digest } = original[key];
  assert.match(revision, /^[0-9a-f]{40}$/);
  assert.equal(project, inventory[key].project);
  assert.equal(path, inventory[key].path);
  const source = execFileSync("git", ["-C", `../../aiengineer/${project}`, "show", `${revision}:${path}`]);
  assert.equal(createHash("sha256").update(source.toString("utf8").replaceAll("\r\n", "\n")).digest("hex"), digest);
  assert.equal(inventory[key].digest, digest, "Changed signed search requires a new semantic review");
}
assert.deepEqual(inventory, {
  ...original,
  service: { ...original.service, revision: service.revision },
  contract: { ...original.contract, revision: contract.revision },
});
const file = "fixtures/checkpoint-2/signed-search-observation.json",
  bytes = `${JSON.stringify(inventory, null, 2)}\n`;
if (process.argv.includes("--write")) writeFileSync(file, bytes);
assert.equal(readFileSync(file, "utf8").replaceAll("\r\n", "\n"), bytes);
console.log(inventory.rpc, "omitted vector, corpus and evidence only. Historical and current source checks passed.");
