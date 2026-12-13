import type { AuthScope } from "./scope.js";
export type DomainPin = { application: string; binding: string; release: string; schemaHead: string };
export type DomainPort = "apply" | "officialRead" | "recordedRead" | "reportProjection" | "schemaWorkspace" | "rank";
export type DomainAccess = DomainPin & { tenant: string; ports: readonly DomainPort[] };
type Handler = (input: never, scope: AuthScope) => unknown;

// The authenticated scope and the installed route are supplied by the host, never read from an agent payload.
export function bindDomain<T extends Record<DomainPort, Handler>>(
  pin: DomainPin,
  access: (scope: AuthScope) => DomainAccess,
  handlers: T,
) {
  const expected = { ...pin };
  return function call<K extends DomainPort>(scope: AuthScope, port: K, input: Parameters<T[K]>[0]): ReturnType<T[K]> {
    const active = access(scope);
    if (
      !active.tenant ||
      scope.tenant !== active.tenant ||
      scope.application !== expected.application ||
      scope.binding !== expected.binding ||
      active.application !== expected.application ||
      active.binding !== expected.binding ||
      scope.origin.applicationId !== scope.application ||
      scope.origin.tenantId !== scope.tenant
    )
      throw Error("SCOPE_DENIED");
    if (active.release !== expected.release) throw Error("RELEASE_MISMATCH");
    if (active.schemaHead !== expected.schemaHead) throw Error("HEAD_MISMATCH");
    if (!active.ports.includes(port) || !Object.hasOwn(handlers, port) || typeof handlers[port] !== "function")
      throw Error("PORT_UNAVAILABLE");
    return (handlers[port] as (request: Parameters<T[K]>[0], scope: AuthScope) => ReturnType<T[K]>)(input, scope);
  };
}
