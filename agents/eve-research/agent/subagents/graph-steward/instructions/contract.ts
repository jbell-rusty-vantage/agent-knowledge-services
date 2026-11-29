import { defineDynamic, defineInstructions } from "eve/instructions";
import { localRole } from "../../../lib/contract-schema";
import { instructionContent } from "../../../lib/dynamic-capabilities";
import { legacyStewardInstructions } from "../../../lib/legacy-instructions";
import { resolveMission } from "../../../lib/mission";

export default defineDynamic(async (ctx) => {
  const mission = await resolveMission(ctx, "graph-steward");
  if (!mission) return null;
  if (!mission.spec.schemaVersion) return defineInstructions({ content: legacyStewardInstructions });
  const role = localRole(mission.spec, "graph-steward");
  return role ? defineInstructions({ content: await instructionContent(role, ctx) }) : null;
});
