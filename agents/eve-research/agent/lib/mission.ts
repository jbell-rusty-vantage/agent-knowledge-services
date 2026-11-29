import { localRole } from "./contract-schema";
import { defineState } from "eve/context";
import { MissionSpec, parseMissionMarker } from "./mission-schema";
import { directModelKeys, missionPrice } from "./models";
import { getText } from "./store";

/** The mission a session belongs to, and its role when it is a specialist. */
export const missionBinding = defineState<{ missionId: string | null; role: string | null; revision?: string | null }>(
  "belllabs.mission.binding",
  () => ({ missionId: null, role: null }),
);

/** The mission budget, copied from the spec so the runtime limit callback can read it. */
export type BudgetState = {
  gateway?: boolean;
  maxCostUsd: number;
  maxNewInputTokens: number;
  price: { in: number; out: number; read: number; write: number };
};
export const DEFAULT_BUDGET = (): BudgetState => ({
  maxCostUsd: Number(process.env.EVE_DEFAULT_MAX_COST_USD ?? 3),
  maxNewInputTokens: 6_000_000,
  price: { in: 8, out: 40, read: 0.8, write: 10 },
});
export const missionBudget = defineState<BudgetState>("belllabs.mission.budget", DEFAULT_BUDGET);

export const specPath = (missionId: string) => `missions/${missionId}/spec.json`;

export function revisionPath(id: string, revision: string) {
  if (!/^[a-f0-9]{64}$/.test(revision)) throw new Error("Invalid contract revision");
  return `missions/${id}/contracts/${revision}.json`;
}
export async function loadSpec(missionId: string, revision?: string): Promise<MissionSpec | null> {
  const raw = await getText(revision ? revisionPath(missionId, revision) : specPath(missionId));
  if (!raw) return null;
  return MissionSpec.parse(JSON.parse(raw));
}

type MinimalCtx = {
  readonly session: {
    readonly id: string;
    readonly auth?: {
      readonly current: {
        readonly authenticator: string;
        readonly attributes: Readonly<Record<string, unknown>>;
      } | null;
    };
  };
  readonly channel: { readonly continuationToken?: string };
  readonly turn: unknown;
  readonly memo: <T>(key: unknown, fn: () => T | Promise<T>) => Promise<T>;
};

/**
 * Finds the mission for this session, in order: the bound state, the channel address
 * (`mission:<id>` for sessions the missions channel starts), then a `[mission:<id> role:<r>]`
 * marker in the turn input (specialist sessions and sessions started on /eve/v1).
 */
export function bindingFromContext(ctx: MinimalCtx): { missionId: string; role?: string } | null {
  const principal = ctx.session.auth?.current;
  const missionId = principal?.attributes.missionId;
  if (principal?.authenticator === "belllabs-mission-token" && typeof missionId === "string") return { missionId };
  try {
    const bound = missionBinding.get();
    if (bound.missionId) return { missionId: bound.missionId, role: bound.role ?? undefined };
  } catch {
    // state unavailable in this context
  }
  const token = ctx.channel?.continuationToken ?? "";
  const fromAddress = /^mission:([a-z][a-z0-9_-]{0,47})$/.exec(token);
  if (fromAddress) return { missionId: fromAddress[1]! };
  const fromTurn = parseMissionMarker(JSON.stringify(ctx.turn ?? ""));
  return fromTurn;
}

export async function resolveMission(
  ctx: MinimalCtx,
  slot = "lead",
): Promise<{ spec: MissionSpec; role?: string } | null> {
  const binding = bindingFromContext(ctx);
  if (!binding) return null;
  const value = ctx.session.auth?.current?.attributes.contractRevision;
  const revision = typeof value === "string" ? value : undefined;
  const spec = await ctx.memo(
    ["mission-spec", binding.missionId, revision ?? (ctx.turn as { id?: string } | null)?.id ?? null],
    async () => {
      const s = await loadSpec(binding.missionId, revision);
      return s ? JSON.parse(JSON.stringify(s)) : null;
    },
  );
  if (!spec) return null;
  const parsed = MissionSpec.parse(spec);
  if (
    parsed.schemaVersion &&
    (ctx.session.auth?.current?.authenticator !== "belllabs-mission-token" ||
      ctx.session.auth.current.attributes.missionId !== parsed.id ||
      !revision)
  )
    throw new Error("Contract session requires a channel-bound mission identity");
  const role = parsed.schemaVersion && slot !== "lead" ? localRole(parsed, slot)?.name : binding.role;
  try {
    missionBinding.update(() => ({ missionId: parsed.id, role: role ?? null, revision: revision ?? null }));
    missionBudget.update(() => ({
      ...parsed.budget,
      gateway: parsed.modelProvider === "gateway" && directModelKeys(parsed).size === 0,
      price: missionPrice(parsed),
    }));
  } catch {
    // not writable here
  }
  return { spec: parsed, role };
}

/** Tools run outside dynamic resolution: they read the bound state only. */
export function currentMissionId(): string {
  const { missionId } = missionBinding.get();
  if (!missionId) throw new Error("This session is not bound to a mission yet");
  return missionId;
}

export function currentRole(): string {
  return missionBinding.get().role ?? "lead";
}
