import { renderReport } from "./render-checkpoint-1.mjs";
import { mountedProof } from "./check-gateway.mjs";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { buildServer } from "../apps/api/src/server.ts";
import { createPublicGateway, describeSurface } from "../apps/mcp/src/tools/gateway.ts";
import { connectInProcess } from "../apps/mcp/src/tests/in-process-client.ts";
import { runKs } from "../apps/cli/src/ks.ts";
import { canonicalCommand, generatedCommands } from "../apps/cli/src/catalog.ts";
import { registry, contractPin } from "../packages/contracts/src/index.ts";
import { KnowledgeIntegrationService } from "../packages/application/src/operations/surface.ts";
import { CanonicalRetrievalExecutor } from "../packages/application/src/knowledge/retrieval/canonical-retrieval-executor.ts";
import { DeterministicFakeEmbeddingAdapter } from "../packages/retrieval/src/embeddings/fake.ts";
import { hash, notes } from "./replay-candidate.mjs";
const load = (path) => JSON.parse(readFileSync(path, "utf8"));
const uuid = (n) => `00000000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const tenantId = uuid(1),
  origin = "http://127.0.0.1",
  actor = {
    kind: "model",
    id: uuid(2),
    model: "fixture",
    providerRunId: "fixture",
    serviceIdentity: "content_curator_agent",
  };
const identity = (role) => ({ actor, grants: [{ tenantId, roles: [role], scopes: [] }] });
const operator = identity("knowledge_operator"),
  reader = identity("knowledge_reader");
const person = { ...identity("knowledge_admin"), actor: { kind: "human", id: uuid(12) } };
const context = {
  tenantId,
  actor,
  operationId: uuid(3),
  attemptId: uuid(4),
  contractVersion: "v1",
  capabilityVersion: "v1",
  correlationId: "k1-review",
  idempotencyKey: "checkpoint-one",
  reason: "inspect SDK change",
};
const service = new KnowledgeIntegrationService();
const options = { identity: operator, tenantId, apiOrigin: origin, operationService: service };
const api = buildServer({
  operationService: service,
  resolveIdentity: (token) => ({ operator, reader, person })[token],
});
const url = "/v1/describe?ref=operation:operation.status";
const inject = (url, token = "operator", method = "GET", payload, tenant = tenantId) =>
  api.inject({
    url,
    method,
    headers: { authorization: `Bearer ${token}`, "x-tenant-id": tenant, "ks-request-id": context.correlationId },
    payload,
  });
const fetchLocal = async (raw, init) => {
  const target = new URL(raw);
  assert.equal(target.origin, origin);
  const r = await api.inject({
    url: target.pathname + target.search,
    headers: Object.fromEntries(new Headers(init.headers)),
    method: init.method,
    payload: init.body,
  });
  return new Response(r.body, { status: r.statusCode, headers: r.headers });
};
async function cli(argv, token = "operator", expected = 0) {
  let out = "",
    err = "";
  const code = await runKs(
    argv,
    {
      env: token ? { KNOWLEDGE_TENANT_ID: tenantId, KNOWLEDGE_API_TOKEN: token, KNOWLEDGE_API_URL: origin } : {},
      stdout: (t) => {
        out += t;
      },
      stderr: (t) => {
        err += t;
      },
    },
    { fetch: fetchLocal },
  );
  assert.equal(code, expected, err);
  return JSON.parse((out || err).split("\n")[0]);
}
const call = (client, name, args) => client.callTool({ name, arguments: args });
const describe = (client, id) => call(client, "knowledge_describe", { ref: `operation:${id}` });
const task = (client, name, operation, input, ctx = context) => call(client, name, { operation, input, context: ctx });
const normalized = ({ requestId, correlationId, ...body }) => body;
const peers = [];
async function connect(input) {
  const peer = await connectInProcess(createPublicGateway(input));
  peers.push(peer);
  return peer.client;
}
const report = { version: "1.0.0" };
try {
  const agent = await connect(options);
  const limited = await connect({ ...options, identity: reader });
  assert.equal(canonicalCommand(["operation", "control"]), undefined);
  assert.equal(canonicalCommand(["operation", "retry"]), "operation.control");
  assert.equal((await cli(["about", "--profile", "local", "--query", "status"])).items[0].key, "operation.status");
  assert.equal(
    (await cli(["describe", "operation:inspect.capture_file", "--profile", "local"])).command,
    "ks inspect capture-file",
  );
  let localCall;
  const localCode = await runKs(
    ["convert", "media-types", "--profile", "local"],
    { env: {}, stdout: () => {}, stderr: () => {} },
    {
      loadLocal: async () => ({
        runLocalCommand: async (name, operation, args) => {
          localCall = { name, operation, args };
          return 0;
        },
      }),
    },
  );
  assert.equal(localCode, 0);
  assert.deepEqual(localCall, {
    name: "verify capture media-types",
    operation: "verify_supported_media_types",
    args: [],
  });
  const listing = await agent.listTools();
  const instructions = agent.getInstructions();
  const size = Buffer.byteLength(JSON.stringify(listing)) + Buffer.byteLength(instructions);
  assert.ok(size <= 24000 && instructions.length <= 1000);
  const full = describeSurface({
    principal: "agent",
    actions: [...new Set(registry.map((r) => r.action))],
    admitted: registry.map((r) => r.id),
    hosts: ["platform", "executor", "jev"],
  });
  assert.equal(full.tools.length, 13);
  assert.ok(!JSON.stringify(full.tools).includes("verify_claims"));
  const listIds = (tools) => tools.flatMap((t) => t.inputSchema.oneOf?.map((b) => b.properties.operation.const) ?? []);
  const restricted = "transform.decision";
  const readerTools = (await limited.listTools()).tools;
  for (const tools of [listing.tools, readerTools, full.tools]) {
    assert.ok(!listIds(tools).includes(restricted));
    assert.ok(!listIds(tools).includes("operation.control"));
    assert.equal(new Set(listIds(tools)).size, listIds(tools).length);
  }
  assert.ok(!listIds(readerTools).includes("discover.rank"));
  assert.ok(listIds(listing.tools).includes("discover.rank"));
  const human = (await inject("/v1/about?topic=catalog&limit=100", "person")).json();
  assert.ok(human.items.some((r) => r.key === restricted));
  const about = (await inject("/v1/about?topic=catalog&limit=100", "reader")).json();
  assert.ok(about.items.every((r) => r.key !== restricted));
  assert.equal(about.characters, JSON.stringify(about).length);
  assert.equal((await inject("/v1/about?topic=catalog&limit=101")).statusCode, 400);
  assert.equal((await inject(url, "operator", "GET", undefined, uuid(9))).statusCode, 403);
  const page1 = await cli(["about", "--limit", "2"]);
  const page2 = await cli(["about", "--limit", "2", "--after", page1.next]);
  assert.ok(page2.items[0].key > page1.next);
  const find = await call(agent, "knowledge_about", { topic: "catalog", query: "status" });
  assert.equal(find.structuredContent.items[0].key, "operation.status");
  const http = await inject(url);
  assert.equal(http.headers["ks-request-id"], "k1-review");
  const entry = http.json();
  const mcp = await describe(agent, "operation.status");
  assert.match(mcp._meta.requestId, /^[\da-f]{8}-[\da-f]{4}-7/);
  assert.deepEqual(mcp.structuredContent, entry);
  assert.deepEqual(await cli(["describe", entry.ref]), entry);
  assert.deepEqual(await cli(["describe", entry.ref], null), entry);
  assert.deepEqual((await api.inject({ url })).json(), entry);
  const start = await cli(["guide", "workspace"]);
  const branch = await cli(["guide", start.links.find((l) => l.name === "operation").path]);
  const leaf = branch.links.find((l) => l.name === entry.id).path;
  assert.deepEqual(await cli(["guide", leaf]), entry);
  assert.deepEqual((await call(agent, "knowledge_guide", { topic: leaf })).structuredContent, entry);
  assert.equal(entry.input.properties.operationId.format, "uuid");
  assert.deepEqual(entry.next, ["operation.result"]);
  assert.equal((await describe(agent, entry.next[0])).structuredContent.id, "operation.result");
  const denials = [];
  for (const [id, code, status] of [
    [restricted, "PERSON_ONLY", 403],
    ["operation.nothing", "NOT_FOUND", 404],
    ["discover.rank", "FORBIDDEN", 403],
  ]) {
    const ref = `operation:${id}`;
    const a = await inject(`/v1/describe?ref=${ref}`, "reader");
    assert.equal(a.statusCode, status);
    const b = await describe(limited, id);
    assert.ok(b.isError);
    const c = await cli(["describe", ref], "reader", status === 403 ? 3 : 1);
    const d = await cli(["guide", `workspace/${id.split(".")[0]}/${id}`], "reader", status === 403 ? 3 : 1);
    for (const v of [b.structuredContent, c, d]) assert.deepEqual(normalized(v), normalized(a.json()));
    assert.equal(a.json().code, code);
    denials.push({ id, status, ...normalized(c) });
  }
  assert.equal(
    (await inject("/v1/describe?ref=operation:representation_decision", "reader")).json().code,
    "PERSON_ONLY",
  );
  const direct = await task(limited, "knowledge_transform", restricted, {});
  assert.equal(direct.structuredContent.code, "PERSON_ONLY");
  assert.equal(
    (await inject(`/v1/representations/${uuid(2)}:decide`, "reader", "POST", {})).json().code,
    "PERSON_ONLY",
  );
  assert.equal(
    (
      await task(
        agent,
        "knowledge_operation",
        "operation.status",
        { operationId: uuid(5) },
        { ...context, tenantId: uuid(9) },
      )
    ).structuredContent.code,
    "FORBIDDEN",
  );
  assert.equal(
    (await task(agent, "knowledge_operation", "operation.status", { operationId: "bad" })).structuredContent.code,
    "INVALID_CONTRACT",
  );
  const envelope = { context, input: {}, expectedVersions: { api: "v1" } };
  service.submit("retrieval_run", envelope, origin);
  const operationId = context.operationId;
  const statusPath = `/v1/operations/${operationId}`;
  async function compare() {
    const http = (await inject(statusPath)).json();
    const result = await task(agent, "knowledge_operation", "operation.status", { operationId });
    assert.deepEqual(result.structuredContent, http);
    assert.deepEqual(await cli(["operation", "status", "--operation-id", operationId]), http);
    return http;
  }
  const before = await compare();
  assert.equal((await inject(`${statusPath}:cancel`, "reader", "POST", envelope)).statusCode, 403);
  const cancelled = await cli([
    "operation",
    "cancel",
    "--operation-id",
    operationId,
    "--context",
    JSON.stringify(context),
  ]);
  assert.equal(cancelled.state, "cancelled");
  assert.deepEqual(await compare(), cancelled);
  const work = { ...context, operationId: uuid(7), idempotencyKey: "receipt-case" };
  service.submit("retrieval_run", { ...envelope, context: work }, origin);
  const claim = service.claimOperation(work.operationId, "fixture");
  const receipt = service.execute(claim);
  const after = (await inject(`/v1/operations/${work.operationId}`)).json();
  assert.ok(after.receiptIds.includes(receipt.id));
  assert.deepEqual(
    (await task(agent, "knowledge_operation", "operation.status", { operationId: work.operationId })).structuredContent,
    after,
  );
  assert.deepEqual(await cli(["operation", "status", "--operation-id", work.operationId]), after);
  report.discovery = {
    instructions,
    tools: listing.tools.map((t) => t.name),
    readerTools: readerTools.map((t) => t.name),
    initial: listing.tools,
    reader: readerTools,
    readerTokens: Math.ceil(
      (Buffer.byteLength(JSON.stringify({ tools: readerTools })) + Buffer.byteLength(instructions)) / 4,
    ),
    bytes: size,
    tokens: Math.ceil(size / 4),
    full: { tools: full.tools.map((t) => t.name), tokens: full.tokens },
    branches: listIds(listing.tools),
    commands: generatedCommands.size,
    workspace: [start.path, branch.path, leaf],
    lookups: {
      http: `GET ${url}`,
      mcp: { name: "knowledge_describe", arguments: { ref: entry.ref } },
      cli: `ks describe ${entry.ref}`,
      workspace: leaf,
      commonEntryHash: entry.entryHash,
    },
    entry,
    denials,
    status: { before: before.state, after: cancelled.state, receipts: after.receiptIds.length },
  };
  console.log(
    "Lookup parity, next action, receipt, cancellation and denials passed.",
    report.discovery.tokens,
    "estimated tokens.",
    full.tokens,
    "all bindings.",
  );
  // Only the binding and model are synthetic. Exercise the actual plan, submission, executor and packet contracts.
  const question = "How often can I call the SDK?";
  const plan = {
    query: question,
    policyVersion: uuid(10),
    intents: ["knowledge_evidence"],
    spaces: ["source_native_sections"],
    anchors: { entities: [], concepts: [], useCases: [] },
    hardFilters: [],
    softBoosts: [],
    temporalScope: {},
    worldScope: { kind: "at", at: "2026-05-04T00:00:00Z" },
    knowledgeScope: { atKnowledgeSeq: 2 },
    subqueries: [{ id: "limit", text: question, coverageRole: "required" }],
    candidateK: 10,
    finalK: 3,
    graph: { maxDepth: 0, allowedEdges: [] },
    abstention: { minimumCoverage: 1 },
  };
  const adapter = new DeterministicFakeEmbeddingAdapter();
  const target = {
    vectorSpace: "source_native_sections",
    vectorSpaceVersionId: uuid(11),
    dimensions: 1536,
    embeddingModel: "synthetic@1",
    projectionProcedureId: uuid(13),
  };
  const release = notes.find((n) => n.id === "release");
  const example = { tenantId, artifactId: uuid(14), digest: release.digest, mediaType: "text/plain" };
  const locator = {
    representationId: uuid(16),
    startOffset: 0,
    endOffset: Buffer.byteLength(release.text),
    quoteDigest: release.digest,
  };
  const vectorItemId = uuid(17),
    searchProjectionId = uuid(18);
  const published = uuid(19);
  const embedInput = {
    modelSlug: target.embeddingModel,
    vectorSpaceVersionId: target.vectorSpaceVersionId,
    expectedDimensions: 1536,
  };
  const document = await adapter.embedOne({
    ...embedInput,
    input: { text: release.text, projectionId: searchProjectionId },
    idempotencyKey: "document-fixture",
  });
  let packet,
    queryReceipt,
    calls = 0,
    publishedOk = true;
  const receipts = [];
  const db = {
    getRetrievalRunResource: async () => undefined,
    resolveRetrievalPolicy: async () => ({
      version: 1,
      targets: [target],
      policy: {
        admittedSpaces: plan.spaces,
        allowedFilterFields: [],
        allowedVisibilities: ["tenant"],
        maxCandidateK: 10,
        maxFinalK: 5,
        rrfK: 60,
        minimumCoverage: 1,
        providerRoute: ["deterministic-fake"],
      },
    }),
    retrievalKnowledgeClock: async (t, n) => {
      assert.equal(t, tenantId);
      return n;
    },
    retrievalPublications: async () => new Map(publishedOk ? [[target.vectorSpaceVersionId, published]] : []),
    hybridSearch: async (request) => {
      assert.equal(request.tenantId, tenantId);
      assert.equal(request.publicationId, published);
      assert.equal(request.knowledgeSeq, 2);
      assert.equal(request.queryEmbedding.length, 1536);
      const score = request.queryEmbedding.reduce((v, x, i) => v + x * document.item.embedding[i], 0);
      return [
        {
          vectorItemId,
          searchProjectionId,
          searchText: release.text,
          fusedScore: 1 / 61,
          channelScores: { ann: { score, rank: 1 } },
        },
      ];
    },
    getRetrievalEvidenceRecords: async () => [
      {
        vectorItemId,
        searchProjectionId,
        locator,
        sourceText: release.text,
        canonicalRecord: { tenantId },
        artifactReference: example,
        assurance: "low",
        authority: "canonical",
        freshnessAt: "2026-05-03T00:00:00Z",
      },
    ],
    resolveRetrievalSupport: async () => [
      {
        vectorItemId,
        target: { kind: "chunk", canonicalId: uuid(20), projectionTargetId: uuid(21) },
        sourceFamilyIds: [uuid(22)],
        paths: [
          {
            claimId: uuid(23),
            claimStatus: "verified",
            verificationRunId: uuid(24),
            assessmentVerdict: "directly_supported",
            admissionDigest: hash("synthetic admission"),
            locatorId: uuid(25),
            selectorDigest: hash(JSON.stringify(locator)),
            selectedContentDigest: release.digest,
            captureId: uuid(26),
            sourceFamilyId: uuid(22),
            representationId: locator.representationId,
            captureArtifact: example,
            qualifiers: [],
          },
        ],
        contradictionIds: [],
        supersedesIds: [],
        graphPaths: [],
        truncated: false,
      },
    ],
    storeRetrievalExecution: async (_, record) => {
      packet = record.packet;
    },
    listSteps: async () => [],
    claimOperation: async (_, id, owner) => {
      const claim = service.claimOperation(id, owner);
      return claim ? { claim, stepKey: claim.step.name } : undefined;
    },
    completeStep: async (_, lease, r) => {
      service.execute(lease.claim, r.output);
      receipts.push(r.id);
    },
    failStep: async (_, lease, r) => {
      throw Error(JSON.stringify(r));
    },
  };
  const executor = new CanonicalRetrievalExecutor(
    db,
    {
      embedOne: async (input) => {
        calls++;
        assert.equal(input.input.text, question);
        assert.equal(input.modelSlug, target.embeddingModel);
        queryReceipt = await adapter.embedOne(input);
        return queryReceipt;
      },
    },
    { now: () => new Date("2026-05-04T00:00:00Z") },
  );
  const history = {
    host: "executor",
    operations: ["retrieve.query"],
    invoke: async ({ operation, input, tenantId: t, identity: actual }) => {
      assert.equal(operation, "retrieve.query");
      assert.equal(t, tenantId);
      assert.equal(actual, reader);
      const { intent } = input;
      assert.equal(intent.name, "sdk.limit.history@1");
      const rows = notes
        .filter((n) => n.tenant === "A" && n.learned <= intent.knownAt && n.effective <= intent.effectiveAt)
        .map((n) => ({ text: n.text, digest: n.digest }));
      return { content: [{ type: "text", text: JSON.stringify(rows) }], structuredContent: { rows } };
    },
  };
  const named = await connect({
    ...options,
    identity: reader,
    allowedOperations: ["retrieve.query"],
    adapters: [history],
  });
  const namedListing = await named.listTools();
  assert.deepEqual(listIds(namedListing.tools), ["retrieve.query"]);
  const namedResult = await task(named, "knowledge_retrieve", "retrieve.query", {
    intent: { name: "sdk.limit.history@1", knownAt: "2026-05-02", effectiveAt: "2026-05-02" },
  });
  assert.equal(namedResult.structuredContent.rows.length, 1);
  assert.equal(namedResult.structuredContent.rows[0].digest, notes[0].digest);
  const match = await connect({
    ...options,
    allowedOperations: ["retrieve.run", "retrieve.plan", "operation.status", "retrieve.run_status", "retrieve.packet"],
    knowledge: { retrievalExecutor: executor, retrievalOperations: service },
  });
  const readyListing = await match.listTools();
  const run = (client, n) =>
    task(
      client,
      "knowledge_retrieve",
      "retrieve.run",
      { plan },
      { ...context, operationId: uuid(n), idempotencyKey: `vector-run-${n}` },
    );
  const denied = await run(named, 30);
  assert.equal(denied.structuredContent.code, "FORBIDDEN");
  assert.equal(calls, 0);
  assert.equal(service.get(uuid(30), tenantId), undefined);
  const validated = await task(match, "knowledge_retrieve", "retrieve.plan", { plan });
  assert.deepEqual(validated.structuredContent, plan);
  const found = await run(match, 31);
  assert.ok(!found.isError, JSON.stringify(found));
  assert.equal(calls, 1);
  assert.deepEqual(receipts, packet.receiptIds);
  assert.equal(packet.members[0].support.paths[0].selectedContentDigest, release.digest);
  publishedOk = false;
  await assert.rejects(
    executor.execute(
      { context: { ...context, operationId: uuid(32) }, input: { plan }, expectedVersions: { retrieval: "v1" } },
      operator,
    ),
    /RETRIEVAL_PUBLICATION_NOT_AUTHORIZED/,
  );
  assert.equal(calls, 1);
  report.vector = {
    question,
    named: {
      tools: listIds(namedListing.tools),
      may2: namedResult.structuredContent.rows,
      refusal: normalized(denied.structuredContent),
    },
    semantic: {
      tools: listIds(readyListing.tools),
      plan,
      target,
      locator,
      provider: queryReceipt.observedProviderRoute,
      dimensions: queryReceipt.item.embedding.length,
      inputDigest: queryReceipt.item.inputDigest,
      outputDigest: queryReceipt.item.outputDigest,
      packetDigest: packet.digest,
      receiptIds: receipts,
      quote: release.text,
      sourceDigest: release.digest,
      publication: published,
      missingPublication: "RETRIEVAL_PUBLICATION_NOT_AUTHORIZED",
      embeddingCalls: calls,
    },
  };
  console.log(
    "Named query and vector search passed.",
    calls,
    "embedding,",
    receipts.length,
    "step receipts. Missing publication stopped before embedding.",
  );
  report.mounted = await mountedProof(options);
  console.log("One HTTP gateway over platform, executor and Jev.", report.mounted);
  const base = load("fixtures/checkpoint-0/effective-jobs.json");
  assert.equal(base.registryHash, entry.registryHash);
  const method = readFileSync("fixtures/checkpoint-1/retrieval-method.txt", "utf8").replaceAll("\r\n", "\n");
  assert.equal(hash(method), "sha256:97b8ef77ada1b9c69e43aa538221839358e1955976576e88eedeb8a900fa09b3");
  function preview(job, route) {
    const { initial, onDemand } = job;
    const ids = route ? report.vector[route].tools : initial.tools.map((t) => t.id);
    const tools = ids.map((id) => {
      const row = registry.find((r) => r.id === id);
      assert.ok(row?.mcp);
      return {
        operation: id,
        tool: row.mcp,
        action: row.action,
        requires: row.requires,
        required: contractPin(id).input.required ?? [],
      };
    });
    const first = { ...initial, tools };
    let guidance = onDemand[0];
    if (route) {
      const namedOnly = route === "named";
      const line = method
        .split("\n")
        .find((l) => l.startsWith(namedOnly ? "- Use `retrieve.query`" : "- Use `retrieve.plan`"));
      assert.ok(line);
      first.route = namedOnly
        ? "Use the named history query with both clocks. Abstain on semantic requests."
        : "Submit only the scoped retrieval plan. Reopen the original and cite the passage. Abstain without publication access.";
      first.deny = ["producer transcript", "answer key", "content changes", "publication"];
      guidance = { lookup: "method", excerpt: line, methodDigest: hash(method) };
    }
    return {
      initial: first,
      estimatedTokens: Math.ceil(Buffer.byteLength(JSON.stringify(first)) / 4),
      onDemand: [guidance, onDemand[1]],
    };
  }
  const [ingestion, retrieval, review] = base.previews;
  report.presets = {
    inherited: base.provenance,
    ingestion: preview(ingestion),
    named: preview(retrieval, "named"),
    semantic: preview(retrieval, "semantic"),
    review: preview(review),
  };
  const save = (path, bytes) => {
    if (process.argv.includes("--render")) writeFileSync(path, bytes);
    assert.equal(hash(readFileSync(path, "utf8").replaceAll("\r\n", "\n")), hash(bytes), path);
  };
  save("features/checkpoint-1.html", renderReport(report));
  save("fixtures/checkpoint-1/review.json", `${JSON.stringify(report, null, 2)}\n`);
} finally {
  for (const peer of peers) await peer.close();
  await api.close();
}
