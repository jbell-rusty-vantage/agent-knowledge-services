import { defineDynamic, defineInstructions } from "eve/instructions";
import { instructionContent } from "../lib/dynamic-capabilities";
import { legacyInstructions } from "../lib/legacy-instructions";
import { leadBrief } from "../lib/brief";
import { resolveMission } from "../lib/mission";

/** The mission brief, built from the spec bound to this session. */
export default defineDynamic(async (ctx) => {
  const mission = await resolveMission(ctx);
  if (!mission) return null;
  const spec = mission.spec;
  const extra = spec.schemaVersion ? await instructionContent({ ...spec, instructions: "" }, ctx) : legacyInstructions;
  return defineInstructions({ content: [leadBrief(spec), extra].join("\n\n") });
});
