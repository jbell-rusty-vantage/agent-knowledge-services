import { defineDynamic } from "eve/skills";
import { graphSkills } from "../../../lib/graph-skills";
import { localRole } from "../../../lib/contract-schema";
import { skillSet, missionSkills } from "../../../lib/dynamic-capabilities";
import { resolveMission } from "../../../lib/mission";

export default defineDynamic(async (ctx) => {
  const mission = await resolveMission(ctx, "graph-steward");
  if (!mission) return null;
  if (mission.spec.schemaVersion) {
    const selected = localRole(mission.spec, "graph-steward")?.skills ?? [];
    const expanded = selected.map((s) =>
      "library" in s ? (graphSkills.find((g) => "name" in g && g.name === s.library) ?? s) : s,
    );
    return skillSet(expanded, ctx);
  }
  return { ...(await skillSet(graphSkills, ctx)), ...(await missionSkills(mission.spec, ctx, mission.role)) };
});
