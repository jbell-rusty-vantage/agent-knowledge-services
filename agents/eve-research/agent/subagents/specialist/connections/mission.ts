import { defineDynamic } from "eve/connections";
import { missionConnections } from "../../../lib/dynamic-capabilities";
import { resolveMission } from "../../../lib/mission";

export default defineDynamic(async (ctx) => {
  const mission = await resolveMission(ctx);
  if (!mission || mission.spec.mcpServers.length === 0) return null;
  return missionConnections(mission.spec);
});
