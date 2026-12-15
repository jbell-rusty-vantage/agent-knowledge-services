// Run with node --import tsx. No socket, secrets, worker, database or provider.
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { operationCatalog } from "../packages/application/src/operations/catalog.ts";
import { buildServer } from "../apps/api/src/server.ts";
import { runKs } from "../apps/cli/src/ks.ts";
import { KS_COMMANDS } from "../apps/cli/src/ks-commands.ts";
import { createKnowledgeMcpServer } from "../apps/mcp/src/tools/register.ts";
import { connectInProcess } from "../apps/mcp/src/tests/in-process-client.ts";
import { createVerificationMcpServer } from "../apps/verification-executor/src/mcp.ts";
import { knowledgeOperations } from "../apps/verification-executor/src/knowledge/operations.ts";
import { handleKnowledgeOperation } from "../apps/verification-executor/src/knowledge-operation/http.ts";
import { createJevMcpServer } from "../apps/jev/src/mcp.ts";
import { candidateReplay, hash } from "./replay-candidate.mjs";
import { protocol, jev, executorRoutes } from "../packages/contracts/src/operations/registry.ts";

const flags = new Set(process.argv.slice(2));
if (flags.size > 1 || [...flags].some((flag) => !["--capture", "--mismatch"].includes(flag))) {
  console.error("Usage: replay-operation-baseline.mjs [--mismatch | --capture]. Never capture a deliberate mismatch.");
  process.exit(2);
}

const root = "fixtures/operation-baseline/";
const uuid = "00000000-0000-4000-8000-000000000001";
const identity = {
  actor: { kind: "service", id: uuid, serviceIdentity: "mission_control_client" },
  grants: [{ tenantId: uuid, roles: ["knowledge_reader"], scopes: [] }],
};
const routes = [];
const api = buildServer({
  resolveIdentity: (key) => (key === "fixture-only" ? identity : undefined),
  observeRoute: (method, url) => {
    if (method !== "HEAD") routes.push(`${method} ${url}`);
  },
});
const hosts = {
  platform: await connectInProcess(
    createKnowledgeMcpServer({ identity, apiOrigin: "https://example.invalid", operationService: {} }),
  ),
  executor: await connectInProcess(
    createVerificationMcpServer(
      {
        artifact: async () => {
          throw Error("ARTIFACT_NOT_FOUND");
        },
        supportedMediaTypes: () => [],
        listCaptures: async () => [],
      },
      {
        config: { defaultTenantId: uuid },
        workspace: { manifest: {}, dir: "synthetic", migrationHead: "offline" },
        reads: { databaseHead: async () => "offline", head: async () => 0 },
        chain: { evidenceUnits: async () => [] },
      },
      { service: undefined, credential: () => null },
    ),
  ),
  jev: await connectInProcess(
    createJevMcpServer({ stats: () => ({ queued: 0 }), list: () => [], get: () => null, cancel: () => null }),
  ),
};
const cases = [];
function record(key, transport, caller, request, status, response, ok) {
  cases.push({
    fixture: `${key}/${transport}/${cases.length}`,
    key,
    transport,
    caller,
    request,
    status,
    disposition: ok ? "success" : "refusal",
    response,
  });
}
async function http(key, route, auth = false) {
  const [method, url] = route.split(" ");
  const result = await api.inject({
    method,
    url,
    headers: {
      "x-correlation-id": "offline",
      ...(auth ? { authorization: "Bearer fixture-only", "x-tenant-id": uuid } : {}),
    },
  });
  assert.ok(result.statusCode < 500, `${route} ${result.body}`);
  record(key, "http", auth ? "reader" : "anonymous", route, result.statusCode, result.json(), result.statusCode < 400);
}
async function tool(key, host, name, args) {
  const result = await hosts[host].client.callTool({ name, arguments: args });
  record(
    key,
    `${host}.mcp`,
    host === "platform" ? "reader" : "fixture",
    { name, args },
    result.isError ? "error" : "ok",
    result,
    !result.isError && !result.content[0].text.includes('"error":"NOT_FOUND"'),
  );
}
async function describe(ref) {
  const key = "system.describe";
  await http(key, `GET /v1/describe?ref=${encodeURIComponent(ref)}`, true);
  await tool(key, "platform", "knowledge_describe", { ref });
  let out = "",
    err = "";
  const argv = ["describe", ref];
  const code = await runKs(argv, {
    env: {},
    stdout: (t) => {
      out += t;
    },
    stderr: (t) => {
      err += t;
    },
  });
  record(key, "ks", "offline", argv, code, { out, err }, code === 0);
  const [a, b, c] = cases.slice(-3);
  assert.deepEqual([a.status, b.status, c.status], ref.endsWith("missing") ? [404, "error", 2] : [200, "ok", 0]);
  if (!code) assert.deepEqual(a.response, b.response.structuredContent);
  assert.deepEqual(JSON.parse(out || err), b.response.structuredContent);
}
const targets = {
  source_vetting: "vet",
  vector_store_evaluation: "evaluate",
  representation_comparison: "compare",
  representation_decision: "decide",
  publication_verification: "verify",
  publication_rollback: "rollback",
  control: "retry",
};
function sample(route, row) {
  return route
    .replace(":sourceAction", row.kind === "source_discovery" ? "sources:discover" : "sources:resolve")
    .replace(":target", `${uuid}:${targets[row.kind ?? "control"]}`)
    .replace(":runId(^[^:]+)", uuid)
    .replace(/\/:(id|operationId|profileName|runId|providerAttemptId|comparisonId|key)\b/g, `/${uuid}`)
    .replace("::", ":")
    .replace("/*", "/start");
}
async function replay() {
  await describe("operation:operation_status");
  await describe("operation:missing");
  const listings = {};
  for (const [name, host] of Object.entries(hosts))
    listings[name] = (await host.client.listTools()).tools.map((t) => t.name).sort();
  const rows = [];
  for (const op of operationCatalog) {
    if (op.admission === "executor") {
      const { mcp, cli, ks } = op.executor;
      const def = knowledgeOperations.get(mcp);
      if (cli) assert.equal(def.cli.command.join(" "), cli);
      rows.push({
        id: op.id,
        host: "executor",
        api: def ? [`POST /knowledge/${mcp}`] : (executorRoutes[mcp] ?? []),
        mcp: [mcp],
        cli: cli ? [cli] : [],
        ks: ks ? [ks] : [],
      });
      await tool(op.id, "executor", mcp, {});
    } else {
      rows.push({
        id: op.id,
        host: "platform",
        api: op.api.on ?? [],
        mcp: op.mcp.on ?? [],
        cli: op.cli.on ?? [],
        excluded: Object.fromEntries(
          ["api", "mcp", "cli"].filter((k) => op[k].excluded).map((k) => [k, op[k].excluded]),
        ),
      });
      for (const route of op.api.on ?? []) await http(op.id, sample(route, op));
    }
  }
  for (const row of protocol) {
    rows.push({ ...row, host: "executor" });
    const route = sample(row.api[0], row);
    const [method, path] = route.split(" ");
    let status, body;
    const handled = await handleKnowledgeOperation(
      { method },
      {
        writeHead: (s) => {
          status = s;
        },
        end: (v) => {
          body = JSON.parse(v);
        },
      },
      new URL(path, "http://localhost"),
      undefined,
    );
    assert.ok(handled);
    assert.equal(body.code, "CAPABILITY_UNAVAILABLE");
    delete body.occurredAt;
    record(row.id, "executor.http", "unconfigured", route, status, body, false);
  }
  for (const row of jev) {
    rows.push({ ...row, host: "jev" });
    if (row.mcp.length)
      await tool(row.id, "jev", row.mcp[0], ["jev.get", "jev.cancel"].includes(row.id) ? { id: "missing" } : {});
  }
  for (const [host, api, mcp] of [
    ["executor", ["GET /health"], []],
    ["jev", ["GET /v1/jev/health"], []],
    ["executor", [], ["knowledge_guide"]],
    ["executor", [], ["knowledge_describe"]],
  ]) {
    rows.push({ id: `system.${mcp[0]?.slice(10) ?? "health"}`, host, api, mcp, cli: [] });
  }
  for (const [host, names] of Object.entries(listings))
    assert.deepEqual(
      rows
        .filter((r) => r.host === host)
        .flatMap((r) => r.mcp)
        .sort(),
      names,
      host,
    );
  const decide = spawnSync(process.execPath, ["--import", "tsx", "apps/jev/src/index.ts", "decide"], {
    encoding: "utf8",
  });
  assert.equal(decide.status, 2);
  record("jev.decide", "jev.cli", "offline", ["decide"], 2, JSON.parse(decide.stderr), false);
  const actualRoutes = [...new Set(routes)].sort();
  assert.deepEqual(
    [...new Set([...rows.filter((r) => r.host === "platform").flatMap((r) => r.api), "GET /v1/about"])].sort(),
    actualRoutes,
  );
  const commands = rows.flatMap((r) => (r.host === "platform" ? r.cli : (r.ks ?? [])));
  for (const name of commands) assert.ok(KS_COMMANDS[name], name);
  const utilities = Object.keys(KS_COMMANDS).filter((name) => !commands.includes(name));
  for (const name of utilities) assert.equal(KS_COMMANDS[name].profile, "utility", name);
  for (const row of rows) {
    const calls = cases.filter(
      (c) =>
        c.key === row.id &&
        (c.transport.startsWith(`${row.host}.`) || (row.host === "platform" && ["ks", "http"].includes(c.transport))),
    );
    row.fixtures = calls.map((c) => c.fixture);
    row.coverage = calls.length ? "offline only" : "registration only";
  }
  return {
    version: "f0bed40",
    excludedVolatile: ["executor.http.response.occurredAt"],
    receipt: "candidate.json",
    pending: "P03 for DB-backed successes and durable custody. No live providers.",
    rows,
    listings,
    utilities,
  };
}
function verify(file, data) {
  const path = root + file;
  assert.doesNotMatch(
    data,
    /fixture-only|Bearer |eyJ[\w-]+\.eyJ|-----BEGIN|"(?:authorization|password|privateKey|apiKey)"\s*:/i,
  );
  if (flags.has("--capture")) writeFileSync(path, data, { flag: "wx" });
  const frozen = readFileSync(path, "utf8").replaceAll("\r\n", "\n");
  if (frozen !== data) {
    const lines = frozen.split("\n");
    const actual = data.split("\n");
    let i = 0;
    while (i < actual.length && actual[i] === lines[i]) i++;
    const id = file === "replies.jsonl" && cases[i] ? ` (${cases[i].fixture})` : "";
    throw Error(
      `baseline mismatch ${file} line ${i + 1}${id}. Compare the handler and retained fixture. Do not refresh.`,
    );
  }
  console.log(file, hash(data));
}
try {
  const matrix = await replay();
  const candidate = await candidateReplay();
  if (flags.has("--mismatch")) cases[0].status = 418;
  verify("replies.jsonl", cases.map((c) => `${JSON.stringify(c)}\n`).join(""));
  verify("matrix.json", `${JSON.stringify(matrix, null, 2)}\n`);
  verify("candidate.json", `${JSON.stringify(candidate, null, 2)}\n`);
  const uncalled = matrix.rows.filter((r) => !r.fixtures.length).map((r) => `${r.host}/${r.id}`);
  console.log("Recorded refusals:", cases.filter((c) => c.disposition === "refusal").length);
  console.log("Registration only:", uncalled.join(", "));
  console.log(
    cases.length,
    "transport cases. describe",
    cases
      .slice(0, 6)
      .map((c) => c.status)
      .join(" "),
    candidate.receipt.details.state,
    "one write. judge.sdk verified. Other audience",
    candidate.denied[1].code,
  );
} finally {
  await api.close();
  for (const host of Object.values(hosts)) await host.close();
}
