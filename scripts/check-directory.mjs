import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { schemaCandidate } from "../apps/mcp/src/tests/schema-candidate.ts";
import { connectInProcess } from "../apps/mcp/src/tests/in-process-client.ts";
import { request } from "../packages/knowledge-db/src/schema-workspace/directory.mjs";
import { select, size, hash } from "../packages/knowledge-db/src/schema-workspace/selection.mjs";
import { publish, open } from "../packages/knowledge-db/src/schema-workspace/portable.mjs";
import { fixture } from "./schema-directory.mjs";
import { load } from "./schema-lab.mjs";
import { mkdirSync } from "node:fs";
mkdirSync(resolve("../../.artifacts/tmp/ks-checkpoint3"), { recursive: true });
const tasks = load("fixtures/checkpoint-3/tasks.json").cases;
const tmp = mkdtempSync(resolve("../../.artifacts/tmp/ks-checkpoint3/snapshot-"));
const proof = {};
const fail = (fn, code) => assert.throws(fn, (e) => e.code === code);
for (const id of ["mission", "earlier", "graph"]) {
  const task = tasks.find((t) => t.id === id);
  const directory = fixture(task.role);
  const input = request(directory, task);
  const path = join(tmp, id);
  const pin = publish(`${path}-issuer`, directory, input, new Date(Date.now() + 3600000).toISOString());
  cpSync(`${path}-issuer`, path, { recursive: true });
  const local = (op, data) => {
    const p = spawnSync(
      process.execPath,
      ["ks.mjs", "schema", op.split(".")[1], "--request", JSON.stringify(data), "--workspace", ".", "--pin", pin],
      { cwd: path, encoding: "utf8", env: { SystemRoot: process.env.SystemRoot } },
    );
    if (p.status) return p.stderr.trim();
    return JSON.parse(p.stdout);
  };
  let change = {};
  const server = schemaCandidate(
    () => change.grant?.read !== false,
    (op, data) => {
      const current = fixture(task.role, change);
      const defaults = {
        application: current.scope.application,
        slicer: current.scope.slicer,
        ...(op === "schema.search" ? { catalog: current.catalog, expectedSchemaHead: current.scope.head } : {}),
      };
      return select(current, op, { ...defaults, ...data });
    },
    "schema.search by mission, stage and question. Use the same query and token budget with schema.slice, ids, catalog and expectedSchemaHead from the result. No effects.",
  );
  const { client, close } = await connectInProcess(server);
  try {
    const compare = async (op, data, expected) => {
      const reply = await client.callTool({ name: "knowledge_inspect", arguments: { operation: op, input: data } });
      const result = reply.isError ? reply.content[0].text : JSON.parse(reply.content[0].text);
      assert.deepEqual(result, local(op, data));
      if (expected) assert.equal(result, expected);
      return result;
    };
    const first = await compare("schema.search", input);
    assert.equal(first.items[0].id, id === "graph" ? "feature:station" : "feature:dated-fact");
    const choice = { ...input, ids: first.items.map((i) => i.id), resume: first.inputDigest };
    const second = await compare("schema.slice", choice);
    assert.deepEqual(await compare("schema.slice", choice), second);
    if (id === "earlier") assert.doesNotMatch(JSON.stringify(directory), /assert_state|40 requests|proposalId/);
    if (id === "mission") {
      assert.match(second.slices[0].text, /fact.assert_state/);
      const page = select(directory, "schema.search", { ...input, limit: 1 });
      assert.ok(page.cursor);
      assert.equal(
        select(directory, "schema.search", { ...input, limit: 1, cursor: page.cursor }).items[0].id,
        first.items[1].id,
      );
      fail(
        () =>
          select(fixture("reader"), "schema.search", {
            ...request(fixture("reader"), task),
            limit: 1,
            cursor: page.cursor,
          }),
        "FORBIDDEN",
      );
      const broken = structuredClone(directory);
      broken.features[0].objects.pop();
      fail(() => select(broken, "schema.slice", choice), "INVALID_BUNDLE");
      const { catalog, ...incomplete } = broken;
      assert.equal(catalog, choice.catalog);
      broken.catalog = hash(incomplete);
      fail(
        () => select(broken, "schema.slice", { ...choice, catalog: broken.catalog, resume: undefined }),
        "COMPANION_MISSING",
      );
      fail(() => select(directory, "schema.search", { ...input, tenant: "B" }), "INVALID_CONTRACT");
      for (const [verb, value] of [
        ["search", "SDK limit change"],
        ["slice", "ingestion/dated-fact"],
      ]) {
        const p = spawnSync(
          process.execPath,
          ["ks.mjs", "schema", verb, value, "--query", "SDK limit change", "--workspace", ".", "--pin", pin],
          { cwd: path, encoding: "utf8", env: { SystemRoot: process.env.SystemRoot } },
        );
        assert.equal(p.status, 0, p.stderr);
        const result = JSON.parse(p.stdout);
        if (verb === "search") assert.equal(result.items[0].handle, "ingestion/dated-fact");
        else assert.equal(result.slices[0].sliceHash, second.slices[0].sliceHash);
      }
      for (const grant of [
        { tenant: "B" },
        { task: "unknown" },
        { profile: "other" },
        { binding: "other" },
        { purpose: "read" },
        { release: "other" },
        { profileHash: "other" },
        { preview: false },
      ])
        fail(() => fixture("producer", { grant }), "FORBIDDEN");
    }
    await compare("schema.slice", { ...choice, ids: ["auth.users"] }, "SLICE_OUTSIDE");
    await compare("schema.slice", { ...choice, expectedSchemaHead: "old" }, "HEAD_MISMATCH");
    await compare("schema.slice", { ...choice, question: "new" }, "SELECTION_CHANGED");
    await compare("schema.slice", { ...choice, budget: 1, resume: undefined }, "NARROW_SELECTION");
    await compare("schema.slice", { ...choice, currentAuthorization: true }, "ONLINE_REQUIRED");
    if (id !== "graph") {
      change = { grant: { read: false } };
      assert.deepEqual((await client.listTools()).tools, []);
      const denied = await client.callTool({
        name: "knowledge_inspect",
        arguments: { operation: "schema.slice", input: choice },
      });
      assert.equal(denied.content[0].text, "FORBIDDEN");
    }
    fail(() => open(path, pin, Date.now() + 7200000), "EXPIRED");
    const file = join(path, "directory.json");
    const original = readFileSync(file);
    writeFileSync(file, "{}");
    assert.equal(local("schema.search", input), "INVALID_BUNDLE");
    writeFileSync(file, original);
    proof[id] = {
      input,
      first,
      second,
      estimatedTokens: [size(first), size(second)],
      refusals: [
        "SLICE_OUTSIDE",
        "HEAD_MISMATCH",
        "SELECTION_CHANGED",
        "NARROW_SELECTION",
        "ONLINE_REQUIRED",
        "EXPIRED",
        "INVALID_BUNDLE",
      ],
    };
    console.log(id, path, pin, proof[id].estimatedTokens, second.receipt.sliceDigest);
  } finally {
    await close();
  }
}
const file = "fixtures/checkpoint-3/directory.json";
if (process.argv.includes("--record")) writeFileSync(file, `${JSON.stringify(proof, null, 2)}\n`);
assert.equal(hash(load(file)), hash(proof));
