import { z } from "zod";
import snapshot from "../../versions/1.0.0.json" with { type: "json" };
import { AboutInput, AboutReply, mayDiscover, registry, type RegistryEntry, type Caller } from "./registry.js";
import { operationContract } from "./operation-contracts.js";

export const catalogDigest: string = snapshot.registryHash;
export type SurfaceScope = Caller & { hosts: readonly string[]; operations?: readonly string[] };
export const offlineScope: SurfaceScope = {
  principal: "agent",
  actions: ["knowledge.read"],
  admitted: [],
  hosts: ["platform", "executor"],
  operations: registry
    .filter(
      (r) =>
        r.id.startsWith("system.") ||
        r.id === "operation.status" ||
        r.id === "operation.result" ||
        r.bindings.some((b) => b.host === "executor" && b.cli.some((c) => c.startsWith("ks "))),
    )
    .map((r) => r.id),
};
type Schema = Record<string, unknown> & { required?: string[] };
type Pinned = { id: string; input: Schema; result: Schema; shape: string; wire: { http: string }[] };
const pins = new Map<string, Pinned>((snapshot.document as unknown as Pinned[]).map((p) => [p.id, p]));
export const contractPin = (id: string): Pinned => {
  const p = pins.get(id);
  if (!p) throw Error("UNKNOWN_OPERATION");
  return p;
};
export function commandName(row: RegistryEntry) {
  if (row.auth === "protocol") return null;
  if (row.id === "operation.control") return "ks operation cancel";
  if (["system.about", "system.describe", "system.guide"].includes(row.id)) return `ks ${row.id.slice(7)}`;
  if (row.verb === "verify") return row.bindings.flatMap((b) => b.cli).find((c) => c.startsWith("ks ")) ?? null;
  if (
    row.id !== "transform.chunk_strategies" &&
    !row.bindings.some(
      (b) =>
        b.cli.some((c) => c.startsWith("ks ")) ||
        b.api[0]?.startsWith("POST /knowledge/") ||
        (b.host === "jev" && b.api.length),
    )
  )
    return null;
  return `ks ${row.id.replace(".", " ").replaceAll("_", "-")}`;
}
const explanations: Record<string, string> = {
  "operation.status": "Poll a knowledge operation by its UUID. Use operation.result when it finishes.",
  "operation.result": "Read the outputs of a finished operation.",
  "discover.search": "Search for new sources via an admitted discovery route.",
  "discover.rank": "Order candidates already supplied. No new sources are fetched.",
  "retrieve.query": "Run an allowed named query with typed filters. No embedding is needed.",
  "retrieve.run":
    "Search a published space with a validated plan. KS embeds the question and the store ranks candidates.",
  "retrieve.plan": "Validate the retrieval plan before searching.",
  "retrieve.run_status": "Read a retrieval run and locate its evidence packet.",
  "system.about": "Find operations available here by keyword.",
  "system.guide": "Navigate allowed tasks and read a method.",
  "system.describe": "Inspect one operation, its required fields and its next action.",
};
export function operationSummary(row: RegistryEntry) {
  const text =
    explanations[row.id] ??
    (row.contract ? operationContract(row.contract)?.summary : null) ??
    row.id.replace(/[._]/g, " ");
  return text.slice(0, 200);
}
export function offered(scope: SurfaceScope, row: RegistryEntry) {
  return (
    row.auth !== "protocol" &&
    row.bindings.some((b) => scope.hosts.includes(b.host)) &&
    mayDiscover(row, scope) &&
    (!scope.operations || scope.operations.includes(row.id))
  );
}
export function visibleOperations(scope: SurfaceScope) {
  return registry.filter((row) => offered(scope, row)).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
const reasons = {
  NOT_FOUND: "Check the operation ID in system.about.",
  PERSON_ONLY: "This action requires a person.",
  FORBIDDEN: "Use an authorized scope.",
  CAPABILITY_NOT_ADMITTED: "Check the installed capabilities before retrying.",
  INVALID_CONTRACT: "Inspect the required fields with knowledge_describe.",
};
export type LookupCode = keyof typeof reasons;
export function surfaceProblem(code: LookupCode, requestId: string, reason: string) {
  return { code, reason, requestId, correlationId: requestId, detail: reasons[code], see: `refusal:${code}` };
}
export class LookupError extends Error {
  constructor(
    readonly code: LookupCode,
    readonly reason: string,
  ) {
    super(code);
  }
}
export function checkOffer(scope: SurfaceScope, id: string, tool?: string) {
  const row = registry.find((r) => r.id === id && r.auth !== "protocol");
  if (!row) throw new LookupError("NOT_FOUND", "operation");
  if (row.class === "person_only" && (tool || scope.principal !== "person"))
    throw new LookupError("PERSON_ONLY", "principal");
  if (!offered(scope, row) || (tool && row.mcp !== tool)) throw new LookupError("FORBIDDEN", "scope");
  return row;
}
const next: Record<string, string[]> = {
  "operation.status": ["operation.result"],
  "retrieve.plan": ["retrieve.run"],
  "retrieve.run": ["operation.status", "retrieve.run_status"],
  "retrieve.run_status": ["retrieve.packet"],
  "retrieve.packet": ["retrieve.replay"],
  "discover.search": ["discover.rank"],
};
export function describeEntry(scope: SurfaceScope, ref: string) {
  if (ref.startsWith("refusal:") && Object.hasOwn(reasons, ref.slice(8)))
    return { ref, detail: reasons[ref.slice(8) as LookupCode] };
  if (!ref.startsWith("operation:")) throw new LookupError("NOT_FOUND", "operation");
  const row = checkOffer(scope, ref.slice(10));
  const pin = contractPin(row.id);
  const entryHash = (snapshot.entryHashes as Record<string, string>)[row.id]!;
  return {
    ref,
    id: row.id,
    summary: operationSummary(row),
    contractVersion: snapshot.version,
    registryHash: catalogDigest,
    entryHash,
    class: row.class,
    action: row.action,
    requires: row.requires,
    bounds: row.bounds,
    tool: row.mcp,
    command: commandName(row),
    routes: row.bindings.filter((b) => scope.hosts.includes(b.host)).flatMap((b) => b.api),
    input: pin.input,
    result: pin.result,
    shape: pin.shape,
    next: (next[row.id] ?? (row.durable ? ["operation.status"] : [])).filter((id) =>
      visibleOperations(scope).some((r) => r.id === id),
    ),
    ...(row.id === "operation.status" ? { example: { operationId: "00000000-0000-7000-8000-000000000001" } } : {}),
  };
}
export function scopedAbout(scope: SurfaceScope, raw: unknown) {
  const { topic, query, after, limit } = AboutInput.parse(raw);
  checkOffer(scope, "system.about");
  const words = (query ?? "").toLowerCase().split(/\s+/);
  const matches = visibleOperations(scope)
    .filter((r) => r.id > (after ?? ""))
    .map((r) => ({ key: r.id, title: r.id, summary: operationSummary(r) }))
    .filter((r) => words.every((w) => `${r.key} ${r.summary}`.toLowerCase().includes(w)));
  const items = matches.slice(0, limit);
  const page = {
    topic,
    contractVersion: snapshot.version,
    registryHash: catalogDigest,
    items,
    next: matches.length > limit ? items.at(-1)?.key : null,
    counts: { items: items.length },
    omitted: { items: matches.length - items.length },
    characters: 0,
  };
  while (page.characters !== JSON.stringify(page).length) page.characters = JSON.stringify(page).length;
  return AboutReply.parse(page);
}
export const WorkspacePath = z
  .string()
  .max(180)
  .regex(/^workspace(?:\/[a-z_]+(?:\/[a-z_]+\.[a-z_]+)?)?$/);
export function workspacePage(scope: SurfaceScope, path = "workspace") {
  const [, verb, id] = WorkspacePath.parse(path).split("/");
  const rows = visibleOperations(scope).filter((r) => !verb || r.verb === verb);
  if (id && id.split(".")[0] !== verb) throw new LookupError("NOT_FOUND", "operation");
  if (id) return describeEntry(scope, `operation:${id}`);
  if (!rows.length) throw new LookupError("NOT_FOUND", "operation");
  const links = verb
    ? rows.map((r) => ({ name: r.id, path: `${path}/${r.id}`, summary: operationSummary(r) }))
    : [...new Set(rows.map((r) => r.verb))].map((name) => ({ name, path: `workspace/${name}` }));
  return {
    path,
    registryHash: catalogDigest,
    method: "Choose a verb, then open an operation. Inspect its input and follow next. Use only your current grants.",
    links,
  };
}
export function systemLookup(scope: SurfaceScope, id: string, input: unknown): Record<string, unknown> {
  if (id === "system.about") return scopedAbout(scope, input);
  if (id === "system.describe")
    return describeEntry(scope, z.strictObject({ ref: z.string().min(1).max(200) }).parse(input).ref);
  if (id === "system.guide")
    return workspacePage(scope, z.strictObject({ topic: WorkspacePath.optional() }).parse(input).topic);
  throw new LookupError("NOT_FOUND", "operation");
}
