import type { IncomingMessage } from "node:http";
import { actorsMatch, isAuthorized, type LocalApiIdentity, type ResolveApiIdentity } from "../config/auth.js";
import {
  dispatchPath,
  offeredPath,
  pathRoutes,
  PathError,
  type PathGrant,
  type PathRuntime,
  type PathOperation,
} from "@aiengineer/knowledge-db/path";
import { z } from "zod";

export interface PathService {
  readonly runtime: PathRuntime;
  readonly resolve: ResolveApiIdentity;
  readonly grants: readonly { actor: LocalApiIdentity["actor"]; grant: PathGrant }[];
}
const operations = Object.keys(pathRoutes) as PathOperation[];
function allowed(identity: LocalApiIdentity, service: PathService, grant: PathGrant, op: PathOperation) {
  const action =
    op === "ingest.approve"
      ? "decision.record"
      : op === "ingest.apply"
        ? "publication.execute"
        : op.startsWith("retrieve.") || op === "ingest.receipt"
          ? "knowledge.read"
          : "operation.submit";
  return isAuthorized(identity, service.runtime.tenant, action) && offeredPath(service.runtime, grant, op);
}
export async function pathRequest(
  service: PathService,
  request: IncomingMessage,
  url: URL,
  body: () => Promise<Uint8Array>,
) {
  const refuse = (status: number, code: string, reason?: string, why?: string) => ({
    status,
    value: { code, reason, why },
  });
  const header = request.headers.authorization;
  const identity = header?.startsWith("Bearer ") ? await service.resolve(header.slice(7)) : undefined;
  if (!identity) return refuse(401, "UNAUTHORIZED");
  if (request.headers["x-tenant-id"] !== service.runtime.tenant) return refuse(403, "FORBIDDEN", "tenant");
  const grants = service.grants.filter(
    (row) =>
      actorsMatch(identity.actor, row.actor) &&
      row.grant.caller.id === identity.actor.id &&
      row.grant.caller.kind === identity.actor.kind,
  );
  const grant = grants[0]?.grant;
  if (!grant || grants.length !== 1 || !grant.active()) return refuse(403, "FORBIDDEN", "grant");
  const enabled = operations.filter((op) => allowed(identity, service, grant, op));
  if (request.method === "GET" && url.pathname === "/knowledge/operations")
    return {
      status: 200,
      value: {
        version: "1.2.0",
        pin: service.runtime.pin,
        operations: enabled.map((id) => ({ id, path: `/knowledge/${pathRoutes[id]}` })),
      },
    };
  const op = operations.find((id) => url.pathname === `/knowledge/${pathRoutes[id]}`);
  if (!op || request.method !== "POST") return refuse(404, "NOT_FOUND");
  if (!enabled.includes(op)) return refuse(403, "FORBIDDEN", "operation");
  const requestId = request.headers["x-request-id"];
  if (typeof requestId !== "string") return refuse(400, "INVALID_CONTRACT", "request_id");
  try {
    const bytes = await body();
    const input: unknown = JSON.parse(new TextDecoder("utf8", { fatal: true }).decode(bytes));
    const value = await dispatchPath(service.runtime, grant, op, input, requestId);
    return { status: 200, value };
  } catch (error) {
    if (error instanceof PathError) {
      const status =
        error.code === "FORBIDDEN" || error.code === "SCOPE_DENIED"
          ? 403
          : error.code === "NOT_FOUND"
            ? 404
            : error.code === "INVALID_CONTRACT"
              ? 400
              : 409;
      return refuse(status, error.code, error.reason, error.why);
    }
    if (
      error instanceof SyntaxError ||
      error instanceof z.ZodError ||
      (error instanceof TypeError && "code" in error && error.code === "ERR_ENCODING_INVALID_ENCODED_DATA")
    )
      return refuse(400, "INVALID_CONTRACT");
    if (error instanceof Error && error.message === "BODY_TOO_LARGE") return refuse(413, "BODY_TOO_LARGE");
    return refuse(503, "CAPABILITY_UNAVAILABLE", "transaction");
  }
}
