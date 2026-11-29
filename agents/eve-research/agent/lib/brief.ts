import type { MissionSpec } from "./mission-schema";
import { slotName } from "./contract-schema";
import { missionMarker } from "./mission-schema";

/** The mission brief the lead sees as a system instruction. */
export function leadBrief(spec: MissionSpec): string {
  const lines: string[] = [];
  lines.push(`# Mission ${spec.id}: ${spec.title}`, "");
  lines.push("## Objective", spec.objective, "");
  lines.push("## Success criteria", ...spec.successCriteria.map((c, i) => `${i + 1}. ${c}`), "");
  if (spec.entities.length) {
    lines.push("## Entities");
    for (const e of spec.entities) {
      const extra = [
        e.aliases.length ? `aliases: ${e.aliases.join(", ")}` : "",
        e.website ? `site: ${e.website}` : "",
        e.notes ?? "",
      ]
        .filter(Boolean)
        .join("; ");
      lines.push(`- ${e.name}${extra ? ` (${extra})` : ""}`);
    }
    lines.push("");
  }
  if (spec.questions.length) lines.push("## Questions", ...spec.questions.map((q) => `- ${q}`), "");
  for (const [i, r] of spec.subagents.entries()) {
    if (r.exposed) lines.push(`Delegate ${r.name} via ${slotName(r, i)}: ${r.description}`);
  }
  if (spec.roles.length) {
    lines.push(`Marker for every delegation: ${missionMarker(spec.id, "<role>")}`);
    lines.push("## Specialist roles (call the `specialist` tool; put the role in the marker)");
    for (const r of spec.roles) lines.push(`- ${r.name}: ${r.description}`);
    lines.push("");
  }
  lines.push(
    "## Outputs (write each with save_artifact)",
    ...spec.outputs.map((o) => `- ${o.name}: ${o.description}`),
    "",
  );
  lines.push(
    "## Budget",
    `Model spend cap: USD ${spec.budget.maxCostUsd}. The runtime pauses the mission at the cap. Plan breadth first; past 70% of the cap, stop opening threads and synthesize.`,
    "",
  );
  if (spec.graph.schemaRelease)
    lines.push(`## Graph`, `Target schema release: ${spec.graph.schemaRelease}. Report schema gaps.`, "");
  if (spec.instructions) lines.push("## Mission instructions", spec.instructions, "");
  return lines.join("\n");
}

/** The brief a specialist sees for its role. */
export function roleBrief(spec: MissionSpec, roleName: string): string {
  const role = spec.roles.find((r) => r.name === roleName);
  const lines = [
    `# You are the ${roleName} specialist on mission ${spec.id}: ${spec.title}`,
    "",
    `Mission objective (context only; do your task, not the whole mission): ${spec.objective}`,
    "",
    role ? role.instructions : "Do the task in your first message precisely and report what you found.",
    "",
    "Rules: follow the research-protocol skill for your slots; record every source and claim with ledger_record as you go;",
    "write your output file with save_artifact; end with a short reply naming the file, the slots filled, and the gaps left.",
  ];
  if (role?.skills.length) lines.push("", `Load these skills first: ${role.skills.join(", ")}.`);
  return lines.join("\n");
}
