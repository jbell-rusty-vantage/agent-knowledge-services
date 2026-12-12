import { randomBytes } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { CallToolRequestSchema, ListToolsRequestSchema, type CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import {
  checkOffer,
  contractPin,
  LookupError,
  operationSummary,
  operationContract,
  surfaceProblem,
  systemLookup,
  visibleOperations,
  type SurfaceScope,
  type RegistryEntry,
} from "@aiengineer/knowledge-contracts";
import { catalogScope, type LocalApiIdentity } from "@aiengineer/knowledge-host";
import { buildToolDefinitions } from "./register.js";
import type { KnowledgeMcpServerOptions } from "./executors.js";

// Installed in-process adapters only. Never forward a service token to a child server.
export interface PublicAdapter {
  host: "executor" | "jev";
  operations: readonly string[];
  invoke: (request: {
    operation: string;
    input: Record<string, unknown>;
    tenantId: string;
    identity: LocalApiIdentity;
    signal: AbortSignal;
  }) => Promise<CallToolResult>;
}
export type GatewayOptions = KnowledgeMcpServerOptions & {
  tenantId: string;
  adapters?: readonly PublicAdapter[];
  replay?: boolean;
  admitted?: readonly string[];
  allowedOperations?: readonly string[];
};
const instructions =
  "Start with knowledge_about to find an operation or knowledge_guide to browse the workspace. Use knowledge_describe with ref operation:<id> before calling a task. Send operation, input and the issued context. Poll accepted work with operation.status. Never infer access from a skill.";
const labels: Record<string, string> = {
  knowledge_discover: "Search for new sources or rank supplied candidates.",
  knowledge_capture: "Capture a source or an exact fragment.",
  knowledge_inspect: "Inspect schemas, source passages and artifacts.",
  knowledge_convert: "Convert captured content to readable text.",
  knowledge_transform: "Compare representations, chunk or embed content.",
  knowledge_assert: "Propose knowledge for independent review.",
  knowledge_ingest: "Plan placement and inspect storage receipts.",
  knowledge_retrieve: "Read knowledge and recover supporting passages.",
  knowledge_evaluate: "Evaluate results and inspect failures.",
  knowledge_operation: "Inspect operation progress and results.",
  knowledge_guide: "Browse workspace, then follow a returned path as topic.",
  knowledge_describe: "Read one operation contract or refusal code by ref.",
  knowledge_about: "Find authorized operations by keyword.",
};
function systemSchema(id: string) {
  if (id === "system.guide")
    return { type: "object", properties: { topic: { type: "string" } }, additionalProperties: false };
  if (id === "system.describe")
    return { type: "object", properties: { ref: { type: "string" } }, required: ["ref"], additionalProperties: false };
  return contractPin(id).input;
}
export function describeSurface(scope: SurfaceScope) {
  const offered = visibleOperations(scope).filter((row) => row.mcp && row.class !== "person_only");
  const tools = Array.from(
    Map.groupBy(offered, (r) => r.mcp!),
    ([name, rows]) => {
      const first = rows[0]!;
      const inputSchema =
        first.verb === "system"
          ? systemSchema(first.id)
          : {
              type: "object",
              properties: { operation: { type: "string" }, input: { type: "object" }, context: { type: "object" } },
              required: ["operation", "input"],
              additionalProperties: false,
              oneOf: rows.map((r) => ({
                properties: { operation: { const: r.id }, input: { required: contractPin(r.id).input.required ?? [] } },
                description: operationSummary(r).slice(0, 100),
              })),
            };
      return { name, description: labels[name]!, inputSchema };
    },
  );
  const bytes = Buffer.byteLength(JSON.stringify({ tools })) + Buffer.byteLength(instructions);
  const tokens = Math.ceil(bytes / 4);
  if (tools.length > 13 || tokens > 6000 || instructions.length > 1000 || tools.some((t) => !t.description))
    throw Error("PUBLIC_CATALOG_LIMIT");
  return { tools, instructions, bytes, tokens };
}
function requestId() {
  const bytes = randomBytes(16);
  bytes.writeUIntBE(Date.now(), 0, 6);
  bytes[6] = 0x70 | (bytes[6]! & 15);
  bytes[8] = 0x80 | (bytes[8]! & 63);
  return bytes.toString("hex").replace(/^(.{8})(.{4})(.{4})(.{4})(.+)$/, "$1-$2-$3-$4-$5");
}
const argsSchema = z.strictObject({
  operation: z.string().max(128),
  input: z.record(z.string(), z.unknown()),
  context: z.record(z.string(), z.unknown()).optional(),
});
const reply = (data: Record<string, unknown>, id: string, isError = false): CallToolResult => ({
  content: [{ type: "text", text: JSON.stringify(data) }],
  structuredContent: data,
  _meta: { requestId: id },
  ...(isError ? { isError: true } : {}),
});
export function createPublicGateway(options: GatewayOptions) {
  const { identity, tenantId, adapters = [] } = options;
  if (!identity.grants.some((g) => g.tenantId === tenantId)) throw Error("TENANT_REQUIRED");
  const legacy = new Map(buildToolDefinitions(options).map((d) => [d.name, d]));
  const binding = (row: RegistryEntry) =>
    row.bindings.find((b) => b.host === "platform" && b.mcp.some((m) => legacy.has(m)));
  const adapter = (row: RegistryEntry) =>
    adapters.find((a) => a.operations.includes(row.id) && row.bindings.some((b) => b.host === a.host && b.mcp.length));
  const scope = (): SurfaceScope => {
    const base = catalogScope(identity, tenantId, {
      retrieval: Boolean(options.knowledge?.retrievalExecutor && options.knowledge.retrievalOperations),
      verification: Boolean(options.verificationOperations && options.resolveVerificationContext),
      replay: Boolean(options.replay),
      admitted: options.admitted ?? [],
    });
    const hosts = ["platform", ...adapters.map((a) => a.host)];
    const operations = visibleOperations({ ...base, hosts })
      .filter(
        (row) =>
          row.mcp &&
          (row.verb === "system" || binding(row) || adapter(row)) &&
          (!options.allowedOperations || options.allowedOperations.includes(row.id) || row.verb === "system"),
      )
      .map((r) => r.id);
    return { ...base, hosts, operations };
  };
  const server = new McpServer(
    { name: "knowledge-services", version: "1.0.0" },
    { instructions, capabilities: { tools: {} } },
  );
  server.server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: describeSurface(scope()).tools }));
  server.server.setRequestHandler(CallToolRequestSchema, async ({ params }, extra) => {
    const id = requestId();
    try {
      const current = scope();
      const system = visibleOperations(current).find((r) => r.verb === "system" && r.mcp === params.name);
      if (system) return reply(systemLookup(current, system.id, params.arguments ?? {}), id);
      const args = argsSchema.parse(params.arguments);
      const row = checkOffer(current, args.operation, params.name);
      if (args.context && args.context.tenantId !== tenantId) throw new LookupError("FORBIDDEN", "tenant");
      if (extra.signal.aborted) throw new LookupError("INVALID_CONTRACT", "cancelled");
      const direct = binding(row);
      if (!direct) {
        const backend = adapter(row);
        if (!backend) throw new LookupError("CAPABILITY_NOT_ADMITTED", "binding");
        const result = await backend.invoke({
          operation: row.id,
          input: args.input,
          tenantId,
          identity,
          signal: extra.signal,
        });
        return { ...result, _meta: { requestId: id } };
      }
      const target = legacy.get(direct.mcp[0]!)!;
      const contract = row.contract ? operationContract(row.contract) : undefined;
      const input = contract ? contract.input.parse(args.input) : args.input;
      const context = args.context;
      const fields =
        contract?.shape === "request"
          ? { request: input, context }
          : contract?.shape === "flat"
            ? { ...args.input, context }
            : { input, context, expectedVersions: {} };
      const value = z.strictObject(target.inputSchema).parse(fields);
      const result = await target.run(value);
      return { ...result, _meta: { requestId: id } };
    } catch (e) {
      const error =
        e instanceof LookupError
          ? e
          : e instanceof z.ZodError
            ? new LookupError("INVALID_CONTRACT", "input")
            : e instanceof Error && e.message === "NOT_FOUND"
              ? new LookupError("NOT_FOUND", "resource")
              : null;
      if (!error) return reply({ code: "INTERNAL_ERROR", requestId: id }, id, true);
      return reply(surfaceProblem(error.code, id, error.reason), id, true);
    }
  });
  return server;
}
