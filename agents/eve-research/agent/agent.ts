import { defineAgent, defineDynamic } from "eve";
import { COMPACTION_THRESHOLD, effectiveWindowTokens } from "./lib/mission-schema";
import { DEFAULT_BUDGET, missionBudget, resolveMission } from "./lib/mission";
import { estimateCostUsd, leadModel, routeModel } from "./lib/models";

/**
 * Root agent: the mission lead. The model, reasoning effort and compaction point come from the
 * mission spec. Compaction is "smart" in two ways: the spec sets the token count at which the
 * lead compacts (`compaction.compactAtTokens`, applied as the model window eve plans against),
 * and the ledger keeps every finding outside the conversation, so a compaction loses no evidence.
 */
export default defineAgent({
  tool: false,
  description: "Goal-directed research lead for one BellLabs mission.",
  model: defineDynamic(async (ctx) => {
    const mission = await resolveMission(ctx);
    if (!mission) throw new Error("Start a bound mission through POST /missions");
    const { spec } = mission;
    return {
      model: spec.schemaVersion ? leadModel(spec.model) : routeModel(spec.model.id, spec.modelProvider),
      reasoning: spec.model.reasoning,
      modelContextWindowTokens: effectiveWindowTokens(spec),
    };
  }),
  compaction: { threshold: COMPACTION_THRESHOLD },
  limits: {
    sessionUsage: ({ window }) => {
      let budget = DEFAULT_BUDGET();
      try {
        budget = missionBudget.get();
      } catch {
        // outside a session context: keep the default cap
      }
      const reported = window.costUsd ?? 0;
      const cost = budget.gateway && reported > 0 ? reported : Math.max(reported, estimateCostUsd(window, budget.price));
      return cost >= budget.maxCostUsd || window.inputTokens - window.cacheReadTokens >= budget.maxNewInputTokens;
    },
    sessionTimeoutMs: 3 * 24 * 60 * 60 * 1000,
  },
});
