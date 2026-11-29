import { defineDynamic } from "eve/skills";
import { missionSkills } from "../../../lib/dynamic-capabilities";
import { resolveMission } from "../../../lib/mission";

export default defineDynamic(async (ctx) => {
  const mission = await resolveMission(ctx);
  if (!mission) return null;
  return missionSkills(mission.spec, ctx, mission.role);
});
