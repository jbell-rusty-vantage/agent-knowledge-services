import { defineDynamic, defineInstructions } from "eve/instructions";
import { roleBrief } from "../../../lib/brief";
import { resolveMission } from "../../../lib/mission";

export default defineDynamic(async (ctx) => {
  const mission = await resolveMission(ctx);
  if (!mission) {
    return defineInstructions({
      content: "Your first message must start with [mission:<id> role:<role>]. It did not, so reply that you cannot start and stop.",
    });
  }
  return defineInstructions({ content: roleBrief(mission.spec, mission.role ?? "entity-researcher") });
});
