// Join the pure contract to the handlers at build time. Never publish a handler merely because its name is known.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

import {
  registry,
  operationContract,
  OPERATION_CONTRACTS,
  AboutInput,
  AboutReply,
  catalogAbout,
  mayDiscover,
  inputJsonSchema,
  outputJsonSchema,
} from "../packages/contracts/src/index.ts";
import { productionAdmittedOperationKinds } from "../packages/application/src/operations/surface.ts";
import { verificationOwnedOperationKinds } from "../packages/application/src/verification/operations/verification-service.ts";
import { requiredSubmissionAction } from "../packages/application/src/access/api-access.ts";
import { buildServer } from "../apps/api/src/server.ts";
import { buildToolDefinitions } from "../apps/mcp/src/tools/register.ts";
import { KS_COMMANDS } from "../apps/cli/src/ks-commands.ts";
import { knowledgeOperations } from "../apps/verification-executor/src/knowledge/operations.ts";
import { createVerificationMcpServer } from "../apps/verification-executor/src/mcp.ts";
import { connectInProcess } from "../apps/mcp/src/tests/in-process-client.ts";
import { createJevMcpServer } from "../apps/jev/src/mcp.ts";
import { handleKnowledgeOperation } from "../apps/verification-executor/src/knowledge-operation/http.ts";
import { predicateInput } from "../packages/jev/src/bounded-decisions.ts";
import { Readable } from "node:stream";
import { hash } from "./replay-candidate.mjs";

const load = (path) => JSON.parse(readFileSync(path, "utf8"));
const baseline = load("fixtures/operation-baseline/matrix.json");
const api = load("packages/contracts/generated/openapi.json");
const changes = load("fixtures/operation-baseline/changes.json");
const routes = new Set();
const server = buildServer({ observeRoute: (method, url) => routes.add(`${method} ${url}`) });
await server.ready();
await server.close();
const handlers = new Set();
const schemaByTool = new Map();
const platformTools = buildToolDefinitions({})
  .filter((t) => typeof t.run === "function")
  .map((t) => t.name);
assert.deepEqual(platformTools.sort(), baseline.listings.platform);
for (const [host, instance] of [
  ["executor", createVerificationMcpServer({}, {}, { credential: () => null })],
  ["jev", createJevMcpServer({})],
]) {
  const connection = await connectInProcess(instance);
  try {
    const { tools } = await connection.client.listTools();
    assert.deepEqual(tools.map((t) => t.name).sort(), baseline.listings[host]);
    for (const tool of tools) {
      if (host === "executor" && tool.name.startsWith("verify_")) {
        const result = await connection.client.callTool({
          name: "knowledge_describe",
          arguments: { ref: `tool:${tool.name}` },
        });
        assert.ok(!result.isError);
        schemaByTool.set(tool.name, JSON.parse(result.content[0].text).arguments);
      } else schemaByTool.set(tool.name, tool.inputSchema);
    }
  } finally {
    await connection.close();
  }
}

// Observe which method the actual K01 HTTP adapter calls without opening a socket.
const methods = {
  invoke: "invoke",
  protocol: "describe",
  invocation: "status",
  invocation_cancel: "cancel",
  effect_receipt: "receipt",
  invocation_artifact: "artifact",
};
async function checkProtocol(row) {
  const [method, path] = row.bindings[0].api[0].split(" ");
  const request = Object.assign(Readable.from([Buffer.from("{}")]), { method, headers: {} });
  let called;
  const service = new Proxy(
    {},
    {
      get: (_, name) => async () => {
        called = name;
        return { state: "succeeded", bytes: new Uint8Array() };
      },
    },
  );
  await handleKnowledgeOperation(
    request,
    { writeHead() {}, end() {} },
    new URL(path.replace(/:(id|key)/g, "fixture"), "http://localhost"),
    service,
  );
  assert.equal(called, methods[row.id.split(".")[1]], row.id);
}
const operations = Object.entries(api.paths).flatMap(([path, methods]) =>
  Object.entries(methods).map(([method, d]) => ({
    route: `${method.toUpperCase()} ${d["x-fastify-route"]}`,
    http: `${method.toUpperCase()} ${path}`,
    operationId: d.operationId,
    definition: d,
  })),
);
const implemented = new Set([...productionAdmittedOperationKinds, ...verificationOwnedOperationKinds]);
const used = new Set();
const executorNames = knowledgeOperations.list().map((d) => d.name);
assert.deepEqual(
  executorNames.sort(),
  registry
    .filter((r) => r.legacyId.startsWith("executor.") && !r.legacyId.startsWith("executor.verify_"))
    .map((r) => r.legacyId.slice(9))
    .sort(),
);

for (const row of registry) {
  if (row.id === "system.about") {
    assert.equal(typeof catalogAbout, "function");
    handlers.add(row.handler);
    continue;
  }
  const observed = baseline.rows.filter((b) => b.id === row.legacyId);
  assert.ok(observed.length, row.id);
  for (const binding of row.bindings) {
    const old = observed.find((b) => b.host === binding.host);
    assert.ok(old, row.id);
    assert.deepEqual(binding.mcp, old.mcp);
    assert.deepEqual(
      binding.api,
      old.api.filter((path) => path !== "POST /v1/a2a/tasks" || row.id === "operation.task"),
    );
    for (const name of binding.cli) if (name.startsWith("ks ")) assert.ok(KS_COMMANDS[name.slice(3)], name);
    if (binding.host === "platform") for (const path of binding.api) assert.ok(routes.has(path), path);
  }
  if (row.kind && row.kind !== "any") {
    assert.ok(implemented.has(row.kind), row.kind);
    assert.equal(row.action, requiredSubmissionAction(row.kind));
  }
  if (row.auth === "protocol") await checkProtocol(row);
  const def = knowledgeOperations.get(row.legacyId.slice("executor.".length));
  if (def) assert.equal(typeof def.run, "function");
  handlers.add(row.legacyId);
}
assert.deepEqual(
  registry.flatMap((r) => (r.contract ? [r.contract] : [])).sort(),
  OPERATION_CONTRACTS.map((c) => c.operation).sort(),
);

const agentWrites = new Set([
  "assert.promotion",
  "ingest.store_create",
  "ingest.store_add",
  "ingest.apply",
  "assert.chain",
]);
const verbs = new Set(
  "discover inspect convert transform assert ingest retrieve evaluate schema verify operation system".split(" "),
);
function validate(rows) {
  const seen = new Set();
  for (const row of rows) {
    if (seen.has(row.id)) throw Error(`duplicate ${row.id}`);
    seen.add(row.id);
    if (!handlers.has(row.handler) || row.legacyId !== row.handler) throw Error(`missing handler ${row.id}`);
    assert.ok(verbs.has(row.verb) && row.id.startsWith(`${row.verb}.`));
    const expected = registry.find((r) => r.id === row.id);
    const restricted = ["transform.decision", "assert.promotion_decision", "assert.review_decision"].includes(row.id);
    const protocol = row.legacyId.startsWith("protocol.");
    const offline = ["system.guide", "system.describe", "system.health"].includes(row.id);
    const expectedActions = {
      "system.status": "system.read",
      "operation.control": "operation.control",
      "operation.callback": "callback.receive",
      "retrieve.plan": "retrieval.plan.validate",
    };
    const action =
      protocol || offline
        ? null
        : row.kind && row.kind !== "any"
          ? requiredSubmissionAction(row.kind)
          : (expectedActions[row.id] ?? (row.class === "read" ? "knowledge.read" : "operation.submit"));
    if (
      row.auth !== (protocol ? "protocol" : offline ? "none" : "caller") ||
      row.action !== action ||
      row.principals.join() !== (protocol ? "run" : restricted ? "person" : "person,agent,service") ||
      restricted !== (row.class === "person_only")
    )
      throw Error(`forbidden grant ${row.id}`);
    if (
      !expected ||
      row.action !== expected.action ||
      row.auth !== expected.auth ||
      row.class !== expected.class ||
      row.principals.join() !== expected.principals.join() ||
      (row.class === "person_only" && (row.principals.join() !== "person" || row.mcp)) ||
      (row.auth === "protocol" && (row.principals.join() !== "run" || row.mcp)) ||
      (row.mcp && ["write", "propose"].includes(row.class) && !agentWrites.has(row.id))
    )
      throw Error(`forbidden grant ${row.id}`);
    if (row.admission === "gated") assert.ok(row.requires);
    for (const b of row.bindings)
      for (const item of [...b.mcp.map((t) => `${b.host}/${t}`), ...b.cli]) {
        if (seen.has(item)) throw Error(`duplicate ${item}`);
        seen.add(item);
      }
  }
}
validate(registry);
assert.throws(() => validate([...registry, registry[0]]), /duplicate/);
for (const [key, patch, reason] of [
  ["operation.status", { handler: "gone" }, /missing handler/],
  ["assert.review_decision", { principals: ["agent"] }, /forbidden grant/],
  ["operation.invoke", { mcp: "knowledge_operation" }, /forbidden grant/],
  ["operation.status", { action: "decision.record" }, /forbidden grant/],
]) {
  assert.throws(() => validate(structuredClone(registry).map((r) => (r.id === key ? { ...r, ...patch } : r))), reason);
}

const sortObject = (_, v) =>
  v && typeof v === "object" && !Array.isArray(v)
    ? Object.fromEntries(
        Object.keys(v)
          .sort()
          .map((k) => [k, v[k]]),
      )
    : v;
const digest = (value) => hash(JSON.stringify(value, sortObject));
const schemaRoot = "packages/knowledge-operation-protocol/schemas/";
const index = load(`${schemaRoot}index.json`);
const protocolDigest = digest({
  index,
  schemas: Object.fromEntries(Object.entries(index.schemas).map(([key, path]) => [key, load(schemaRoot + path)])),
});
const protocolRef = (key) => ({ $ref: `../../knowledge-operation-protocol/schemas/${index.schemas[key]}` });
const protocolIO = {
  "operation.invoke": [
    protocolRef("operation-envelope.v2"),
    {
      oneOf: [
        "operation-handle.v2",
        "operation-receipt.v2",
        "knowledge-plan-preview.v1",
        "knowledge-read-intent-result.v1",
      ].map(protocolRef),
    },
  ],
  "operation.protocol": [{ type: "object", additionalProperties: false }, protocolRef("binding-descriptor.v2")],
  "operation.invocation_artifact": [
    { type: "object", required: ["id", "digest"], properties: { id: { type: "string" }, digest: { type: "string" } } },
    { type: "string", format: "binary" },
  ],
  "operation.invocation": [null, protocolRef("operation-status.v2")],
  "operation.invocation_cancel": [null, protocolRef("operation-status.v2")],
  "operation.effect_receipt": [null, protocolRef("receipt-lookup.v2")],
};
function apiShape(op) {
  if (!op) return [];
  const pars = (op.parameters ?? []).filter((p) => p.in === "query" || p.in === "path");
  const params = {
    type: "object",
    properties: Object.fromEntries(pars.map((p) => [p.name, p.schema])),
    required: pars.filter((p) => p.required).map((p) => p.name),
  };
  const body = op.requestBody?.content?.["application/json"]?.schema;
  const reply = Object.entries(op.responses).find(([status]) => status.startsWith("2"))?.[1]?.content?.[
    "application/json"
  ]?.schema;
  return [body && pars.length ? { type: "object", properties: { params, body } } : (body ?? params), reply];
}
function project({ owner, proof, ...row }) {
  const { id, bindings } = row;
  const contract = row.contract && operationContract(row.contract);
  if (contract) contract.input.parse(contract.example);
  const def = knowledgeOperations.get(row.legacyId.slice(9));
  const platform = bindings.find((b) => b.host === "platform");
  const http = operations.filter(
    (p) =>
      platform?.api.includes(p.route) &&
      (!["/v1/:sourceAction", "/v1/representations/:target", "/v1/space-publications/:target"].some((s) =>
        p.route.endsWith(s),
      ) ||
        contract.http.includes(p.http)),
  );
  for (const p of http) {
    assert.ok(!used.has(p.http), p.http);
    used.add(p.http);
  }
  const about = id === "system.about";
  const tool = bindings[0].mcp[0];
  const request = about ? AboutInput : (contract?.input ?? def?.input);
  const result = about ? AboutReply : (contract?.result.schema ?? def?.output);
  const [wireInput, wireReply] = protocolIO[id] ?? apiShape(http[0]?.definition);
  const input = request
    ? inputJsonSchema(request)
    : id === "transform.decide"
      ? inputJsonSchema(predicateInput)
      : (wireInput ?? schemaByTool.get(tool) ?? {});
  const output = result ? outputJsonSchema(result) : (wireReply ?? {});
  assert.ok(Object.keys(input).length, id);
  const wire = http.map((p) => ({ http: p.http, operationId: p.operationId, hash: digest(p.definition) }));
  // K1 pins the about contract separately. Preserve its original wire shape after mounting it.
  if (about) {
    assert.equal(wire.length, 1);
    assert.equal(wire[0].http, "GET /v1/about");
    assert.equal(wire[0].operationId, "system_about");
    delete wire[0].hash;
  }
  return {
    ...row,
    wire,
    shape: contract?.shape ?? "bare",
    input,
    result: output,
    idempotency: row.durable ? "context" : input.properties?.idempotencyKey ? "field" : null,
    ...(row.auth === "protocol" ? { protocolDigest } : {}),
    ...(contract ? { resultName: contract.result.name } : {}),
  };
}
function build() {
  used.clear();
  assert.ok(routes.has("GET /v1/about"));
  const document = registry.map(project).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  assert.equal(document.length, 116);
  assert.equal(
    used.size,
    81,
    operations
      .filter((p) => !used.has(p.http))
      .map((p) => p.http)
      .join(","),
  );
  return {
    version: "1.0.0",
    registryHash: digest(document),
    document,
    entryHashes: Object.fromEntries(document.map((r) => [r.id, digest(r)])),
  };
}
const manifest = build();
const bytes = `${JSON.stringify(manifest, null, 2)}\n`;
assert.equal(hash(bytes), hash(`${JSON.stringify(build(), null, 2)}\n`));
const reader = { principal: "agent", actions: ["knowledge.read"], admitted: [] };
const result = catalogAbout(
  { topic: "catalog", query: "state of one knowledge operation" },
  "platform",
  reader,
  manifest.registryHash,
);
assert.ok(result.items.some((i) => i.key === "operation.status"));
assert.ok(
  !mayDiscover(
    registry.find((r) => r.id === "assert.review_decision"),
    { ...reader, actions: ["decision.record"] },
  ),
);
assert.throws(() => catalogAbout({ topic: "catalog", limit: 101 }, "platform", reader, manifest.registryHash));
assert.throws(
  () => catalogAbout({ topic: "catalog" }, "platform", { ...reader, actions: [] }, manifest.registryHash),
  /FORBIDDEN/,
);
assert.deepEqual(changes.replyChanges, []);
assert.deepEqual(changes.publicRenames, []);
assert.equal(
  manifest.document
    .filter((r) => r.mcp)
    .map((r) => r.mcp)
    .filter((v, i, a) => a.indexOf(v) === i).length,
  13,
);
assert.deepEqual(
  changes.added,
  registry.filter((r) => !baseline.rows.some((b) => b.id === r.legacyId)).map((r) => r.id),
);
const path = "packages/contracts/versions/1.0.0.json";
if (process.argv.includes("--write")) {
  mkdirSync("packages/contracts/versions", { recursive: true });
  writeFileSync(path, bytes);
} else assert.ok(readFileSync(path, "utf8").replaceAll("\r\n", "\n") === bytes, "registry drift");
console.log(
  "K1 candidate",
  manifest.registryHash,
  "protocol",
  protocolDigest,
  "116 entries, 80 retained platform routes. Rejected duplicate, missing handler, forbidden grants and limit 101.",
);
console.log(result.items);
