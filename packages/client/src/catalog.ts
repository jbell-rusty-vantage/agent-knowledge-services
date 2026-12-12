import {
  systemLookup,
  AboutReply,
  catalogDigest,
  type SurfaceScope,
  offlineScope,
  LookupError,
  surfaceProblem,
  contractPin,
  registry,
} from "@aiengineer/knowledge-contracts";
export type Connection = {
  host?: "platform" | "executor" | "jev";
  url: string;
  tenant: string;
  token: string;
  fetch?: typeof fetch;
};
export interface CatalogResult {
  status: number;
  requestId: string;
  body: unknown;
}
export class CatalogClient {
  constructor(private readonly connection?: Connection) {}
  async call(
    id: string,
    input: Record<string, unknown>,
    requestId: string = crypto.randomUUID(),
    signal?: AbortSignal,
  ): Promise<CatalogResult> {
    if (!/^[a-zA-Z0-9._-]{1,128}$/.test(requestId)) throw Error("INVALID_REQUEST_ID");
    const local = (scope: SurfaceScope) => {
      try {
        return { status: 200, requestId, body: systemLookup(scope, id, input) };
      } catch (e) {
        const fault = e instanceof LookupError ? e : new LookupError("INVALID_CONTRACT", "input");
        return {
          status: fault.code === "NOT_FOUND" ? 404 : fault.code === "INVALID_CONTRACT" ? 400 : 403,
          requestId,
          body: surfaceProblem(fault.code, requestId, fault.reason),
        };
      }
    };
    // Offline guidance is limited to the explicit file-store operations and public metadata.
    if (!this.connection) return local({ ...offlineScope, actions: ["knowledge.read", "operation.submit"] });
    const { url, tenant, token, fetch: send = fetch } = this.connection;
    if (!token || !tenant) throw Error("CONNECTION_REQUIRED");
    const origin = new URL(url);
    if (
      origin.username ||
      origin.password ||
      !(
        origin.protocol === "https:" ||
        (origin.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname))
      )
    )
      throw Error("INVALID_ORIGIN");
    const op = registry.find((r) => r.id === id && r.auth !== "protocol");
    const host = this.connection.host ?? "platform";
    // Children publish the caller's allowed set. Only resolve pinned local contracts inside that set.
    if (host !== "platform" && (id === "system.describe" || id === "system.guide")) {
      const reply = await this.call("system.about", { topic: "catalog", limit: 100 }, requestId, signal);
      if (reply.status !== 200) return reply;
      const page = AboutReply.parse(reply.body);
      if (page.registryHash !== catalogDigest || page.next !== null) throw Error("CATALOG_MISMATCH");
      const operations = page.items.map((item) => item.key);
      const actions = registry
        .filter((row) => operations.includes(row.id))
        .flatMap((row) => (row.action ? [row.action] : []));
      return local({ principal: "agent", operations, actions, admitted: operations, hosts: [host] });
    }
    const executor = op?.bindings.find(
      (b) => b.host === host && host !== "platform" && b.api[0]?.startsWith("POST /knowledge/"),
    );
    const child = host !== "platform" && op?.bindings.find((b) => b.host === host);
    if (host !== "platform" && (!child || !(id === "system.about" || executor || host === "jev")))
      throw Error("NO_READ_BINDING");
    const wire = contractPin(id).wire;
    const route = child ? child.api[0] : wire.find((w) => w.http.startsWith("GET "))?.http;
    if (!route) throw Error("NO_READ_BINDING");
    const [method, template] = route.split(" ");
    const query = { ...input };
    if (
      host === "jev" &&
      template?.includes(":id") &&
      (typeof input.id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(input.id))
    )
      throw Error("INVALID_JOB_ID");
    const path =
      id === "system.guide"
        ? "/v1/guide/" +
          String(input.topic ?? "workspace")
            .split("/")
            .map(encodeURIComponent)
            .join("/")
        : template!.replace(":id", "{id}").replace(/\{(\w+)\}/g, (_, key: string) => {
            const val = query[key];
            delete query[key];
            if (typeof val !== "string" || !val || val === "." || val === "..") throw Error("INVALID_PARAMETER");
            return encodeURIComponent(val);
          });
    if (id === "system.guide" && !/^\/v1\/guide\/workspace(?:\/[a-z_.]+)*$/.test(path))
      throw Error("INVALID_WORKSPACE_PATH");
    const target = new URL(path, origin);
    if (target.origin !== origin.origin || target.pathname !== path) throw Error("INVALID_PATH");
    if (method === "GET" && id !== "system.guide")
      for (const [key, value] of Object.entries(query)) target.searchParams.set(key, String(value));
    const response = await send(target, {
      method: method!,
      headers: {
        authorization: `Bearer ${token}`,
        "x-tenant-id": tenant,
        "ks-request-id": requestId,
        ...(method === "POST" ? { "content-type": "application/json" } : {}),
      },
      ...(method === "POST" ? { body: JSON.stringify(input) } : {}),
      signal: signal ?? AbortSignal.timeout(30000),
      redirect: "error",
    });
    return {
      status: response.status,
      requestId: response.headers.get("ks-request-id") ?? requestId,
      body: await response.json(),
    };
  }
}
