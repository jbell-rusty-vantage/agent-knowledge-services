import { registry, type SurfaceScope } from "@aiengineer/knowledge-contracts";
import { API_ACTIONS, isAuthorized, type LocalApiIdentity } from "./auth.js";

export interface CatalogCapabilities {
  retrieval?: boolean;
  replay?: boolean;
  verification?: boolean;
  // Exact installed readers and privileged adapters must be supplied by the host.
  admitted?: readonly string[];
}
export function catalogScope(
  identity: LocalApiIdentity,
  tenantId: string,
  cap: CatalogCapabilities = {},
): SurfaceScope {
  const principal = identity.actor.kind === "human" ? "person" : identity.actor.kind === "model" ? "agent" : "service";
  const actions = API_ACTIONS.filter((a) => isAuthorized(identity, tenantId, a));
  const admitted = registry
    .filter(
      (row) =>
        row.requires &&
        ((row.id === "retrieve.run" && cap.retrieval) ||
          (row.id === "retrieve.replay" && cap.replay) ||
          (row.requires.startsWith("verification configured") && cap.verification) ||
          cap.admitted?.includes(row.id)),
    )
    .map((r) => r.id);
  return { principal, actions, admitted, hosts: ["platform"] };
}
