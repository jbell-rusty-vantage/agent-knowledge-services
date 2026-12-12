import type { IncomingMessage, ServerResponse } from "node:http";
import { registry, offered, scopedAbout, type SurfaceScope } from "@aiengineer/knowledge-contracts";
import { catalogScope } from "./surface.js";
import { createLocalIdentityResolver } from "./auth.js";

// A child store belongs to exactly one installation. Never derive the store tenant from a request.
export function distributionAccess(
  host: "executor" | "jev",
  installationTenant: string | undefined,
  configured: string,
  installed: (id: string) => boolean,
) {
  const resolve = createLocalIdentityResolver(configured);
  return async (request: IncomingMessage, response: ServerResponse): Promise<boolean> => {
    const finish = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": status === 200 ? "application/json" : "application/problem+json" });
      response.end(JSON.stringify(body));
      return false;
    };
    const url = new URL(request.url ?? "/", "http://localhost");
    if (url.pathname === "/mcp") return finish(404, { code: "NOT_FOUND" });
    const auth = request.headers.authorization;
    const identity = auth?.startsWith("Bearer ") ? await resolve(auth.slice(7)) : undefined;
    if (!identity) return finish(401, { code: "UNAUTHORIZED" });
    const tenant = request.headers["x-tenant-id"];
    if (!tenant || typeof tenant !== "string")
      return finish(400, { code: "INVALID_CONTRACT", reason: "tenant_required" });
    if (tenant !== installationTenant || !identity.grants.some((g) => g.tenantId === tenant))
      return finish(403, { code: "FORBIDDEN", reason: "tenant" });
    const rows = registry.filter(
      (row) =>
        row.auth !== "protocol" && row.bindings.some((b) => b.host === host && b.api.length) && installed(row.id),
    );
    const scope: SurfaceScope = { ...catalogScope(identity, tenant), hosts: [host], operations: rows.map((r) => r.id) };
    const method = request.method;
    const row = rows.find((r) =>
      r.bindings.some(
        (b) =>
          b.host === host &&
          b.api.some((path) => {
            const [verb, pattern] = path.split(" ");
            const parts = url.pathname.split("/");
            const expected = pattern!.split("/");
            return (
              verb === method &&
              parts.length === expected.length &&
              expected.every((s, i) => (s.startsWith(":") ? Boolean(parts[i]) : s === parts[i]))
            );
          }),
      ),
    );
    if (!row) return finish(404, { code: "NOT_FOUND" });
    if (!offered(scope, row)) return finish(403, { code: "FORBIDDEN", reason: "scope" });
    if (row.id === "system.about") {
      const q = Object.fromEntries(url.searchParams);
      try {
        return finish(200, scopedAbout(scope, { ...q, ...(q.limit !== undefined ? { limit: Number(q.limit) } : {}) }));
      } catch {
        return finish(400, { code: "INVALID_CONTRACT" });
      }
    }
    return true;
  };
}
