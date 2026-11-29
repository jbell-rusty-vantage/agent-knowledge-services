import { defineMcpClientConnection, defineOpenAPIConnection } from "eve/connections";
import { defineSkill } from "eve/skills";
import { allowedSecretNames, scopedCredential, resolveSecretTemplate, type MissionSpec } from "./mission-schema";
import type { Scope } from "./contract-schema";
import { ALWAYS_ON_SKILLS, SKILL_LIBRARY } from "./skill-library";

type Ctx = { memo: <T>(key: unknown, fn: () => Promise<T>) => Promise<T> };
function loadUrl(url: string, ctx: Ctx, key = url) {
  return ctx.memo(["text", key, url], async () => {
    const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error("Contract content HTTP " + response.status);
    const text = await response.text();
    if (text.length > 120000) throw new Error("Contract URL exceeds 120000 characters");
    return text;
  });
}
export async function instructionContent(scope: { instructions: string; instructionUrls: string[] }, ctx: Ctx) {
  return [scope.instructions, ...(await Promise.all(scope.instructionUrls.map((url) => loadUrl(url, ctx))))].join(
    "\n\n",
  );
}
export async function skillSet(items: Scope["skills"], ctx: Ctx) {
  const out: Record<string, ReturnType<typeof defineSkill>> = {};
  for (const item of items) {
    if ("library" in item) {
      const lib = SKILL_LIBRARY[item.library];
      if (!lib) throw new Error("Unknown skill library entry " + item.library);
      out[item.library] = defineSkill(lib);
    } else {
      out[item.name] = defineSkill({
        ...("files" in item ? { files: item.files } : {}),
        description: item.description,
        content: "content" in item ? item.content : await loadUrl(item.url, ctx, item.name),
      });
    }
  }
  return out;
}
export function missionSkills(spec: MissionSpec, ctx: Ctx, role?: string) {
  const libraries = [...ALWAYS_ON_SKILLS, ...(spec.roles.find((r) => r.name === role)?.skills ?? [])];
  return skillSet(
    spec.schemaVersion ? spec.skills : [...libraries.map((library) => ({ library })), ...spec.skills],
    ctx,
  );
}
export const credential = (name: string, url: string) => scopedCredential(name, url, process.env);
export function connectionSet(id: string, slot: string, scope: Scope, legacy = false) {
  const out: Record<string, ReturnType<typeof defineMcpClientConnection> | ReturnType<typeof defineOpenAPIConnection>> =
    {};
  for (const server of scope.mcpServers) {
    const expand = (text: string) =>
      legacy
        ? resolveSecretTemplate(text, process.env, allowedSecretNames(process.env))
        : text.replace(/\$\{([A-Z][A-Z0-9_]*)\}/g, (_, name: string) => credential(name, server.url));
    const url = expand(server.url);
    if (new URL(url).origin !== new URL(server.url).origin) throw new Error("Secret in endpoint origin");
    const tokenEnv = server.tokenEnv;
    out[server.name] = defineMcpClientConnection({
      url,
      description: server.description,
      instanceKey: [id, slot, server.name, server.url, tokenEnv].join(":"),
      headers: Object.fromEntries(Object.entries(server.headers ?? {}).map(([key, value]) => [key, expand(value)])),
      ...(tokenEnv ? { auth: { getToken: async () => ({ token: expand("${" + tokenEnv + "}") }) } } : {}),
      ...(server.allowTools ? { tools: { allow: server.allowTools } } : {}),
    });
  }
  for (const api of scope.openapi) {
    const tokenEnv = api.tokenEnv;
    out[api.name] = defineOpenAPIConnection({
      description: api.description,
      spec: api.spec,
      baseUrl: api.baseUrl,
      instanceKey: [id, slot, api.name, api.baseUrl, tokenEnv].join(":"),
      operations: { allow: api.allowOperations },
      ...(tokenEnv ? { auth: { getToken: async () => ({ token: credential(tokenEnv, api.baseUrl) }) } } : {}),
    });
  }
  return out;
}
export const missionConnections = (spec: MissionSpec) => connectionSet(spec.id, "lead", spec, !spec.schemaVersion);
