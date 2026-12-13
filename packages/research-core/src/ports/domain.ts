import type { AuthScope } from "./scope.js";
export type DomainPin = { application: string; binding: string; release: string; schemaHead: string };
const ports = ["apply", "officialRead", "recordedRead", "reportProjection", "schemaWorkspace", "rank"] as const;
export type DomainPort = (typeof ports)[number];
export type DomainAccess = DomainPin & { tenant: string; ports: readonly DomainPort[] };
type Handler = (input: never, scope: AuthScope) => unknown;

// Resolve the active installation for every listing and invocation, never from caller-supplied fields.
export function bindDomain<T extends Partial<Record<DomainPort, Handler>>>(
  pin: DomainPin,
  access: (scope: AuthScope) => DomainAccess,
  handlers: T,
  permitted: (scope: AuthScope, port: DomainPort) => boolean = () => true,
) {
  const expected = { ...pin };
  const installed = Object.freeze({ ...handlers });
  function supported(scope: AuthScope) {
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
    return Object.freeze(
      ports.filter(
        (port) =>
          active.ports.includes(port) && Object.hasOwn(installed, port) && typeof installed[port] === "function",
      ),
    );
  }
  function call<K extends DomainPort>(
    scope: AuthScope,
    port: K,
    input: Parameters<NonNullable<T[K]>>[0],
  ): ReturnType<NonNullable<T[K]>> {
    if (!supported(scope).includes(port)) throw Error("PORT_UNAVAILABLE");
    if (!permitted(scope, port)) throw Error("SCOPE_DENIED");
    const handler = installed[port] as (
      request: Parameters<NonNullable<T[K]>>[0],
      scope: AuthScope,
    ) => ReturnType<NonNullable<T[K]>>;
    return handler(input, scope);
  }
  return Object.assign(call, {
    available: (scope: AuthScope) => Object.freeze(supported(scope).filter((port) => permitted(scope, port))),
  });
}
