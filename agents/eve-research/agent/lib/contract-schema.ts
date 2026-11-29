import { z } from "zod";

export const VERSION = "eve-agent-contract.v1";
export const SLOT_COUNT = 4;
export const slug = z.string().regex(/^[a-z][a-z0-9_-]{0,47}$/);
const https = z.url({ protocol: /^https$/ }).refine((value) => {
  const url = new URL(value);
  return !url.username && !url.password;
}, "HTTPS URL without credentials required");
const envName = z.string().regex(/^[A-Z][A-Z0-9_]*$/);
export const SkillSpec = z.union([
  z.strictObject({ library: slug, description: z.string().optional() }),
  z.strictObject({
    name: slug,
    description: z.string().min(10),
    content: z.string().min(20),
    files: z
      .record(z.string().regex(/^(?!.*(?:^|\/)\.{1,2}(?:\/|$))[a-zA-Z0-9_-][a-zA-Z0-9._/-]*$/), z.string())
      .optional(),
  }),
  z.strictObject({ name: slug, description: z.string().min(10), url: https }),
]);
export const McpServerSpec = z.strictObject({
  name: slug,
  url: https,
  description: z.string().min(10),
  tokenEnv: envName.optional(),
  headers: z.record(z.string(), z.string()).optional(),
  allowTools: z.array(z.string()).optional(),
});
export const OpenApiSpec = z.strictObject({
  name: slug,
  description: z.string().min(10),
  spec: z.union([https, z.record(z.string(), z.json())]),
  baseUrl: https,
  tokenEnv: envName.optional(),
  allowOperations: z.array(z.string()).min(1),
});
export const ModelId = z.enum([
  "anthropic/claude-sonnet-5.5",
  "anthropic/claude-opus-5.5",
  "anthropic/claude-haiku-5.5",
  "anthropic/claude-fable-5.2",
  "openai/gpt-6.2-sol",
  "openai/gpt-6.1-terra",
  "openai/gpt-6-luna",
  "google/gemini-3.5-flash",
  "google/gemini-4-carbon",
  "google/gemini-4-neon",
]);
export const ModelChoice = z.strictObject({
  id: ModelId.default("anthropic/claude-sonnet-5.5"),
  route: z.enum(["gateway", "direct-openai", "direct-anthropic"]).optional(),
  reasoning: z.enum(["provider-default", "none", "minimal", "low", "medium", "high", "xhigh"]).default("medium"),
}).refine(({ route, id }) =>
  !route || route === "gateway" || id.startsWith(route.slice("direct-".length) + "/"),
  "Direct route must match the model provider",
);
export const SandboxSpec = z.strictObject({
  vcpus: z.number().int().min(1).max(8).default(2),
  allowDomains: z.array(z.string().regex(/^(?:\*\.)?[a-z\d.-]+$/i)).optional(),
});
export const capabilities = {
  instructionUrls: z
    .array(https)
    .refine((urls) => new Set(urls).size === urls.length, "Duplicate instruction URL")
    .default([]),
  skills: z.array(SkillSpec).default([]),
  mcpServers: z.array(McpServerSpec).default([]),
  openapi: z.array(OpenApiSpec).default([]),
  tools: z
    .array(
      z.enum([
        "pubmed_search",
        "pubmed_abstracts",
        "trials_search",
        "trial_get",
        "europepmc_search",
        "openfda_query",
        "sec_fulltext_search",
        "ledger_record",
        "ledger_read",
        "save_artifact",
        "read_artifact",
        "list_artifacts",
        "report_schema_gap",
        "capture_record",
        "capture_document",
        "capture_url",
        "locate_quote",
        "search_capture",
        "search_evidence_chunks",
        "read_capture",
        "graph_read",
        "graph_plan",
        "graph_cypher_read",
        "graph_cypher",
        "graph_cypher_delete",
      ]),
    )
    .default([]),
};
const identity = { name: slug, description: z.string().min(10), exposed: z.boolean().default(true) };
export const Subagent = z.discriminatedUnion("kind", [
  z.strictObject({
    ...identity,
    kind: z.literal("local-slot"),
    instructions: z.string().min(1),
    ...capabilities,
    model: ModelChoice,
    sandbox: SandboxSpec.default({ vcpus: 2 }),
    profile: z.enum(["general", "graph-workspace"]).default("general"),
  }),
  z.strictObject({ ...identity, kind: z.literal("remote"), url: https, tokenEnv: envName.optional() }),
]);
export type Subagent = z.infer<typeof Subagent>;
export type LocalRole = Extract<Subagent, { kind: "local-slot" }>;
export type Scope = Pick<LocalRole, keyof typeof capabilities>;
export function slotName(role: Subagent, index: number) {
  if (role.kind === "remote") return `remote_${index + 1}`;
  return role.profile === "graph-workspace" ? "graph-steward" : `agent_${index + 1}`;
}

export function localRole(spec: { subagents: Subagent[] }, slot: string): LocalRole | undefined {
  return spec.subagents.find((r, i): r is LocalRole => r.kind === "local-slot" && r.exposed && slotName(r, i) === slot);
}
