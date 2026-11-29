import { z } from "zod";
import { capabilities, slug, Subagent, SandboxSpec, ModelChoice, VERSION, SLOT_COUNT } from "./contract-schema.ts";
export { ModelChoice, SkillSpec, McpServerSpec } from "./contract-schema.ts";

/**
 * A mission spec configures one goal-directed run of the eve research agent.
 * Everything that varies between runs lives here, so one deployment serves every mission:
 * objective and success criteria, instructions, skills, subagent roles, MCP servers,
 * sandbox options, model, budget and compaction.
 *
 * Secrets never travel in a spec. MCP credentials name an environment variable
 * (`tokenEnv`, `${ENV}` placeholders), and only names listed in EVE_ALLOWED_SECRET_ENVS resolve.
 */

export const RoleSpec = z.object({
  name: slug,
  description: z.string().min(10),
  instructions: z.string().min(20),
  skills: z.array(z.string()).default([]),
});

export const EntitySpec = z.object({
  name: z.string().min(1),
  aliases: z.array(z.string()).default([]),
  website: z.string().optional(),
  notes: z.string().optional(),
});

const Fields = z.object({
  id: slug,
  title: z.string().min(3),
  objective: z.string().min(20),
  successCriteria: z.array(z.string().min(5)).min(1),
  entities: z.array(EntitySpec).default([]),
  questions: z.array(z.string()).default([]),
  instructions: z.string().default(""),
  outputs: z
    .array(z.object({ name: z.string().regex(/^[a-zA-Z0-9._/-]+$/), description: z.string() }))
    .default([{ name: "report.md", description: "The final report" }]),
  schemaVersion: z.literal(VERSION).optional(),
  ...capabilities,
  readMissions: z.array(slug).default([]),
  subagents: z.array(Subagent).max(SLOT_COUNT).default([]),
  roles: z.array(RoleSpec).default([]),

  model: ModelChoice.default({ id: "anthropic/claude-sonnet-5.5", reasoning: "medium" }),
  roleModel: ModelChoice.optional(),
  /** Model for the graph steward (pre-flight, ingestion selection, retrieval experiments). */
  graphModel: ModelChoice.optional(),
  /** anthropic = direct Anthropic API (ANTHROPIC_API_KEY); gateway = Vercel AI Gateway (needs credits). */
  modelProvider: z.enum(["anthropic", "gateway"]).default("anthropic"),
  sandbox: SandboxSpec.default({ vcpus: 2 }),
  budget: z
    .object({
      maxCostUsd: z.number().positive().max(100).default(5),
      maxNewInputTokens: z.number().int().positive().default(8_000_000),
    })
    .default({ maxCostUsd: 5, maxNewInputTokens: 8_000_000 }),
  compaction: z
    .object({
      /** Compact when the conversation reaches this many tokens (eve compacts at 0.7 of the window it is given). */
      compactAtTokens: z.number().int().min(40_000).max(900_000).default(140_000),
    })
    .default({ compactAtTokens: 140_000 }),
  graph: z
    .object({
      schemaRelease: z.string().optional(),
      emitSchemaGaps: z.boolean().default(true),
    })
    .default({ emitSchemaGaps: true }),
});

export const MissionSpec = z
  .union([
    Fields.strict().extend({
      schemaVersion: z.literal(VERSION),
      modelProvider: z.literal("gateway").default("gateway"),
    }),
    Fields.extend({ schemaVersion: z.undefined().optional() }),
  ])
  .superRefine((spec, ctx) => {
    const reject = (message: string) => ctx.addIssue({ code: "custom", message });
    if (!spec.schemaVersion) {
      if ([spec.model, spec.roleModel, spec.graphModel].some((model) => model?.route))
        reject("Per-agent model routes require eve-agent-contract.v1");
      if (spec.subagents.length || spec.openapi.length || spec.tools.length || spec.instructionUrls.length)
        reject("Contract capabilities require eve-agent-contract.v1");
      return;
    }
    if (spec.roles.length || spec.roleModel || spec.graphModel)
      reject("Use subagents and per-agent model settings for eve-agent-contract.v1");
    if (new Set(spec.subagents.map((r) => r.name)).size !== spec.subagents.length) reject("Duplicate subagent name");
    if (spec.subagents.filter((r) => r.kind === "local-slot" && r.profile === "graph-workspace").length > 1)
      reject("Only one prepared graph workspace slot is available");
    for (const scope of [spec, ...spec.subagents.filter((r) => r.kind === "local-slot")]) {
      if (
        scope.tools.some((tool) => tool === "graph_cypher" || tool === "graph_cypher_delete") &&
        (!("profile" in scope) || scope.profile !== "graph-workspace")
      )
        reject("Graph writes require the prepared graph role");
      for (const server of scope.mcpServers) {
        if (Object.values(server.headers ?? {}).some((value) => !/^(?:Bearer )?\$\{[A-Z][A-Z0-9_]*\}$/.test(value)))
          reject("Contract MCP headers must reference an environment variable");
      }
      const names = [...scope.mcpServers, ...scope.openapi].map((item) => item.name);
      if (new Set(names).size !== names.length) reject("Duplicate connection name within scope");
      if (
        names.some(
          (n) => n === "eve" || n.startsWith("eve__") || scope.tools.some((t) => t === n || t.startsWith(n + "__")),
        )
      )
        reject("Reserved or conflicting connection name");
      const skills = scope.skills.map((s) => ("library" in s ? s.library : s.name));
      if (new Set(skills).size !== skills.length) reject("Duplicate skill name within scope");
    }
  });

export type MissionSpec = z.infer<typeof MissionSpec>;
export type MissionSpecInput = z.input<typeof MissionSpec>;

/** The marker that ties a session (root or specialist) to its mission. */
export const MISSION_MARKER = /\[mission:([a-z][a-z0-9_-]{0,47})(?:\s+role:([a-z][a-z0-9_-]{0,47}))?\]/;

export function missionMarker(id: string, role?: string): string {
  return role ? `[mission:${id} role:${role}]` : `[mission:${id}]`;
}

export function parseMissionMarker(text: string): { missionId: string; role?: string } | null {
  const m = MISSION_MARKER.exec(text);
  if (!m) return null;
  return { missionId: m[1]!, role: m[2] };
}

/** eve compacts at `threshold` of the window it believes the model has. */
export const COMPACTION_THRESHOLD = 0.7;

export function effectiveWindowTokens(spec: MissionSpec): number {
  return Math.round(spec.compaction.compactAtTokens / COMPACTION_THRESHOLD);
}

/** Resolves `${NAME}` placeholders and `tokenEnv` against an allowlist; never returns unlisted secrets. */
export function resolveSecretTemplate(
  template: string,
  env: Record<string, string | undefined>,
  allowed: Set<string>,
): string {
  return template.replace(/\$\{([A-Z][A-Z0-9_]*)\}/g, (_, name: string) => {
    if (!allowed.has(name)) throw new Error(`Secret ${name} is not in EVE_ALLOWED_SECRET_ENVS`);
    const value = env[name];
    if (!value) throw new Error(`Secret ${name} is not set on this deployment`);
    return value;
  });
}

export function allowedSecretNames(env: Record<string, string | undefined>): Set<string> {
  return new Set(
    (env.EVE_ALLOWED_SECRET_ENVS ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );
}

export function scopedCredential(name: string, url: string, env: Record<string, string | undefined>) {
  const origin = new URL(url).origin;
  const bindings = JSON.parse(env.EVE_SECRET_ORIGINS ?? "{}") as Record<string, string[]>;
  if (!bindings[name]?.includes(origin)) throw new Error("Secret destination is not configured for " + name);
  return resolveSecretTemplate("${" + name + "}", env, allowedSecretNames(env));
}
