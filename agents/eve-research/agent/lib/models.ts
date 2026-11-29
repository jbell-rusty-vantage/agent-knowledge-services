import { anthropic } from "eve/models/anthropic";
import type { MissionSpec } from "./mission-schema";
import { nativeAnthropicId } from "./model-routing.ts";
export { nativeAnthropicId, contractModelId, leadModel } from "./model-routing.ts";

/** USD per million tokens: input, output, cache read, cache write (5 min). */
export const PRICES: Record<string, { in: number; out: number; read: number; write: number }> = {
  // The Sol fallback uses the more expensive long-context tier.
  "openai/gpt-6.2-sol": { in: 4, out: 15, read: 0.2, write: 5 },
  // Conservative long-context rates, including the 12-hour cache write tier.
  "openai/gpt-6.1-terra": { in: 2, out: 7.5, read: 0.1, write: 5 },
  "google/gemini-4-carbon": { in: 2, out: 10, read: 0.1, write: 2 },
  "google/gemini-4-neon": { in: 3, out: 15, read: 0.15, write: 3 },
  "anthropic/claude-sonnet-5.5": { in: 2, out: 10, read: 0.1, write: 2.5 },
  "anthropic/claude-opus-5.5": { in: 4, out: 20, read: 0.2, write: 5 },
  "anthropic/claude-haiku-5.5": { in: 0.1, out: 0.5, read: 0.01, write: 0.125 },
  "anthropic/claude-fable-5.2": { in: 8, out: 40, read: 0.2, write: 10 },
};
const FALLBACK_PRICE = { in: 8, out: 40, read: 0.8, write: 10 };

export function directModelKeys(spec: MissionSpec): Set<"OPENAI_API_KEY" | "ANTHROPIC_API_KEY"> {
  const keys = new Set<"OPENAI_API_KEY" | "ANTHROPIC_API_KEY">();
  const children = spec.subagents.flatMap((role) => role.kind === "local-slot" && role.exposed ? [role.model] : []);
  for (const model of [spec.model, ...children]) {
    if (model.route === "direct-openai") keys.add("OPENAI_API_KEY");
    if (model.route === "direct-anthropic") keys.add("ANTHROPIC_API_KEY");
  }
  return keys;
}

export function routeModel(id: string, provider: MissionSpec["modelProvider"]) {
  if (provider === "anthropic" && id.startsWith("anthropic/")) return anthropic(nativeAnthropicId(id));
  return id;
}

/** The most expensive price among the mission's models, so the token-based cap is conservative. */
export function missionPrice(spec: MissionSpec) {
  const ids = [
    spec.model.id,
    spec.roleModel?.id,
    spec.graphModel?.id,
    ...spec.subagents.flatMap((r) => (r.kind === "local-slot" && r.exposed ? [r.model.id] : [])),
  ].filter(Boolean) as string[];
  return ids
    .map((id) => PRICES[id] ?? FALLBACK_PRICE)
    .reduce((a, b) => ({
      in: Math.max(a.in, b.in),
      out: Math.max(a.out, b.out),
      read: Math.max(a.read, b.read),
      write: Math.max(a.write, b.write),
    }));
}

export type Usage = {
  inputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  outputTokens: number;
  costUsd?: number;
};

export function estimateCostUsd(u: Usage, p: { in: number; out: number; read: number; write: number }): number {
  const fresh = Math.max(0, u.inputTokens - u.cacheReadTokens - u.cacheWriteTokens);
  const est =
    (fresh * p.in + u.cacheReadTokens * p.read + u.cacheWriteTokens * p.write + u.outputTokens * p.out) / 1_000_000;
  return Math.max(est, u.costUsd ?? 0);
}
