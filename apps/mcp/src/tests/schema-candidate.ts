import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { schemaOffers } from "@aiengineer/knowledge-contracts";

// A single scoped tool over a linked SDK transport. No installed gateway registrations.
export function schemaCandidate(
  list: () => boolean,
  dispatch: (operation: string, input: unknown) => unknown,
  selection?: string,
) {
  const server = new McpServer({ name: "schema-lab", version: "1.1.0" }, { capabilities: { tools: {} } });
  const tool = {
    name: "knowledge_inspect",
    description:
      selection ??
      "Find a feature by purpose with schema.search. Follow its schema.slice link at the returned head. schema.get opens one object.",
    inputSchema: {
      type: "object",
      oneOf: schemaOffers
        .filter((row) => !selection || row.id !== "schema.get")
        .map((row) => ({
          type: "object",
          properties: {
            operation: { const: row.id },
            input: {
              type: "object",
              required: selection
                ? [
                    "mission",
                    "stage",
                    "question",
                    "query",
                    "budget",
                    ...(row.id === "schema.slice" ? ["catalog", "expectedSchemaHead", "ids"] : []),
                  ]
                : row.input.required,
            },
          },
          required: ["operation", "input"],
          additionalProperties: false,
        })),
    },
  };
  server.server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: list() ? [tool] : [] }));
  server.server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    const { operation, input, ...extra } = params.arguments ?? {};
    if (
      params.name !== tool.name ||
      typeof operation !== "string" ||
      Object.keys(extra).length ||
      !schemaOffers.some((o) => o.id === operation)
    )
      return { isError: true, content: [{ type: "text", text: "INVALID_CONTRACT" }] };
    try {
      return { content: [{ type: "text", text: JSON.stringify(dispatch(operation, input)) }] };
    } catch (e) {
      return {
        isError: true,
        content: [{ type: "text", text: String((e as { code?: string }).code ?? "INVALID_CONTRACT") }],
      };
    }
  });
  return server;
}
