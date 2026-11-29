import { defineAgent, defineDynamic, defineRemoteAgent } from "eve";
import { bearer } from "eve/agents/auth";
import { defineDynamic as connections } from "eve/connections";
import { defineDynamic as instructions, defineInstructions } from "eve/instructions";
import { defineDynamic as skills } from "eve/skills";
import { defineDynamic as tools } from "eve/tools";
import { localRole } from "./contract-schema";
import { connectionSet, skillSet, instructionContent, credential } from "./dynamic-capabilities";
import { effectiveWindowTokens, type MissionSpec } from "./mission-schema";
import { resolveMission } from "./mission";
import { contractModelId } from "./models";
import {
  ALL_TOOLS,
  graph_read,
  graph_plan,
  graph_cypher_read,
  graph_cypher,
  graph_cypher_delete,
  capture_record,
} from "./tools";
import { capture_document, capture_url, read_capture, locate_quote, search_capture } from "./verify";
import { search_evidence_chunks } from "./evidence-chunks";

const registry = {
  ...ALL_TOOLS,
  graph_read,
  graph_plan,
  graph_cypher_read,
  graph_cypher,
  graph_cypher_delete,
  capture_record,
  capture_document,
  capture_url,
  read_capture,
  locate_quote,
  search_capture,
  search_evidence_chunks,
};
export function localAgent(slot: string) {
  return defineDynamic(async (ctx) => {
    const mission = await resolveMission(ctx);
    if (!mission) return null;
    const spec = mission.spec;
    const role = localRole(spec, slot);
    if (role)
      return defineAgent({
        description: role.name + ". " + role.description,
        model: contractModelId(role.model),
        reasoning: role.model.reasoning,
        modelContextWindowTokens: effectiveWindowTokens(spec),
        compaction: { threshold: 0.7 },
      });
    if (spec.schemaVersion || spec.modelProvider !== "gateway") return null;
    const specialist = slot === "specialist" && spec.roles.length > 0;
    const steward = slot === "graph-steward" && Boolean(spec.graph.schemaRelease);
    if (!specialist && !steward) return null;
    const choice = (specialist ? spec.roleModel : spec.graphModel) ?? spec.model;
    return defineAgent({
      description: specialist
        ? "Research specialist. Use the mission and role marker from the brief."
        : "Graph steward. Use the mission and graph-steward role marker.",
      model: choice.id,
      reasoning: choice.reasoning,
      modelContextWindowTokens: effectiveWindowTokens(spec),
      compaction: { threshold: 0.7 },
    });
  });
}
export function remoteAgent(index: number) {
  return defineDynamic(async (ctx) => {
    const mission = await resolveMission(ctx);
    const role = mission?.spec.subagents[index];
    if (!role?.exposed || role.kind !== "remote") return null;
    const { url, tokenEnv } = role;
    return defineRemoteAgent({
      url,
      description: role.name + ". " + role.description,
      ...(tokenEnv ? { auth: bearer(() => credential(tokenEnv, url)) } : {}),
    });
  });
}
function scope(spec: MissionSpec, slot: string) {
  return slot === "lead" ? spec : localRole(spec, slot);
}
export function scopedSkills(slot: string) {
  return skills(async (ctx) => {
    const mission = await resolveMission(ctx, slot);
    const selected = mission && scope(mission.spec, slot);
    return selected ? skillSet(selected.skills, ctx) : null;
  });
}
export function scopedConnections(slot: string) {
  return connections(async (ctx) => {
    const mission = await resolveMission(ctx, slot);
    const selected = mission && scope(mission.spec, slot);
    return selected ? connectionSet(mission!.spec.id, slot, selected) : null;
  });
}
export function scopedInstructions(slot: string) {
  return instructions(async (ctx) => {
    const mission = await resolveMission(ctx, slot);
    const role = mission && localRole(mission.spec, slot);
    return role ? defineInstructions({ content: await instructionContent(role, ctx) }) : null;
  });
}
export function scopedTools(slot: string, legacy: (keyof typeof registry)[] = []) {
  return tools(async (ctx) => {
    const mission = await resolveMission(ctx, slot);
    if (!mission) return null;
    const names = mission.spec.schemaVersion ? (scope(mission.spec, slot)?.tools ?? []) : legacy;
    return Object.fromEntries(names.map((name) => [name, registry[name]]));
  });
}
