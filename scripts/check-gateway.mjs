import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { createHttpServer } from "../apps/verification-executor/src/http.ts";
import { createJevHttpServer } from "../apps/jev/src/http.ts";
import { buildKnowledgeMcpApp } from "../apps/mcp/src/server/http.ts";
import { CatalogClient } from "../packages/client/src/catalog.ts";
import { createLocalIdentityResolver } from "../packages/host/src/config/auth.ts";

export async function mountedProof(options) {
  const { tenantId, identity, operationService, apiOrigin } = options;
  const token = randomUUID();
  const identities = JSON.stringify([{ token, ...identity }]);
  const servers = [];
  const open = async (server) => {
    servers.push(server);
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    return `http://127.0.0.1:${server.address().port}`;
  };
  let app;
  try {
    const executor = await open(
      createHttpServer(
        { store: { tenantId } },
        {
          identities,
          knowledge: {
            config: { defaultTenantId: tenantId },
            workspace: { migrationHead: "fixture@1" },
            reads: { head: async () => 2, databaseHead: async () => "fixture@1" },
          },
        },
      ),
    );
    const jev = await open(createJevHttpServer({ list: async () => [] }, { identities, tenantId }));
    const headers = { authorization: `Bearer ${token}`, "x-tenant-id": tenantId };
    for (const [origin, path] of [
      [executor, "/knowledge/about"],
      [jev, "/v1/jev/about"],
    ]) {
      const url = `${origin + path}?topic=catalog`;
      assert.equal((await fetch(url)).status, 401);
      assert.equal((await fetch(url, { headers: { ...headers, authorization: "Bearer stale" } })).status, 401);
      assert.equal((await fetch(url, { headers: { ...headers, "x-tenant-id": randomUUID() } })).status, 403);
      assert.equal((await fetch(url, { headers })).status, 200);
      assert.equal((await fetch(`${origin}/mcp`, { headers })).status, 404);
    }
    const input = { tenantId };
    const result = await new CatalogClient({ url: executor, host: "executor", token, tenant: tenantId }).call(
      "retrieve.head",
      input,
    );
    assert.equal(result.body.knowledgeHead, 2);
    const remote = new CatalogClient({ url: executor, host: "executor", token, tenant: tenantId });
    assert.equal((await remote.call("system.describe", { ref: "operation:retrieve.head" })).body.id, "retrieve.head");
    assert.equal((await remote.call("system.describe", { ref: "operation:retrieve.run" })).status, 403);
    app = buildKnowledgeMcpApp({
      operationService,
      apiOrigin,
      resolveIdentity: createLocalIdentityResolver(identities),
      mounts: { executor, jev },
    });
    const url = await app.listen({ port: 0, host: "127.0.0.1" });
    const rpc = async (method, params = {}) => {
      const response = await fetch(`${url}/mcp`, {
        method: "POST",
        headers: { ...headers, accept: "application/json, text/event-stream", "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });
      assert.equal(response.status, 200);
      const value = await response.json();
      assert.equal(value.error, undefined, JSON.stringify(value.error));
      return value.result;
    };
    const { tools } = await rpc("tools/list");
    const branch = (name, id) =>
      tools.find((t) => t.name === name)?.inputSchema.oneOf.some((b) => b.properties.operation.const === id);
    assert.ok(branch("knowledge_retrieve", "retrieve.head"));
    assert.ok(branch("knowledge_transform", "transform.decide_jobs"));
    const head = await rpc("tools/call", {
      name: "knowledge_retrieve",
      arguments: { operation: "retrieve.head", input },
    });
    assert.deepEqual(head.structuredContent, result.body);
    const jobs = await rpc("tools/call", {
      name: "knowledge_transform",
      arguments: { operation: "transform.decide_jobs", input: { limit: 1 } },
    });
    assert.deepEqual(jobs.structuredContent, { items: [] });
    return {
      tools: tools.map((t) => t.name),
      executorHead: head.structuredContent.knowledgeHead,
      jevJobs: jobs.structuredContent.items.length,
      childMcp: 404,
      staleBearer: 401,
      wrongTenant: 403,
    };
  } finally {
    await app?.close();
    for (const server of servers) {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  }
}
