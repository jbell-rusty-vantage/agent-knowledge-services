import { slotName } from "./contract-schema";
import { loadSpec } from "./mission";

type Session = { auth: { current: { attributes: Readonly<Record<string, unknown>>; authenticator: string } | null } };
export async function openOptions(session: Session, slot: string) {
  const principal = session.auth.current;
  const id = principal?.attributes.missionId;
  if (principal?.authenticator !== "belllabs-mission-token" || typeof id !== "string")
    return { resources: { vcpus: 2 } };
  const revision = principal.attributes.contractRevision;
  const spec = await loadSpec(id, typeof revision === "string" ? revision : undefined);
  if (!spec) throw new Error("Missing sandbox contract");
  const role = spec.subagents.find((role, index) => role.exposed && slotName(role, index) === slot);
  const sandbox = slot === "lead" ? spec.sandbox : role?.kind === "local-slot" ? role.sandbox : undefined;
  if (!sandbox) throw new Error("Sandbox slot is unavailable");
  return {
    resources: { vcpus: sandbox.vcpus },
    ...(sandbox.allowDomains
      ? {
          networkPolicy: {
            allow: Object.fromEntries(sandbox.allowDomains.map((domain) => [domain, []])),
          },
        }
      : {}),
  };
}
