import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
// Candidate transports take their address and allowed routes from the same projection.
export function decisionSurfaces(offer, eligible, run) {
  const { api, cli, mcp } = offer.bindings.at(-1);
  const [method, path] = api[0].split(" ");
  const [name] = mcp;
  const discover = () => ({
    ...offer.input,
    properties: { ...offer.input.properties, route: { enum: offer.routes.filter(eligible) } },
  });
  const server = new McpServer({ name: "decision-lab", version: "1.0.0" }, { capabilities: { tools: {} } });
  server.server.setRequestHandler(ListToolsRequestSchema, () => ({
    tools: offer.routes.some(eligible)
      ? [
          {
            name,
            description: "Score schema relevance only. No admission.",
            inputSchema: {
              type: "object",
              properties: { operation: { const: offer.id }, input: discover() },
              required: ["operation", "input"],
              additionalProperties: false,
            },
          },
        ]
      : [],
  }));
  server.server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    try {
      if (
        params.name !== name ||
        params.arguments?.operation !== offer.id ||
        Object.keys(params.arguments).length !== 2
      )
        throw Error();
      return { content: [{ type: "text", text: JSON.stringify(await run(params.arguments.input)) }] };
    } catch (e) {
      return { isError: true, content: [{ type: "text", text: e.code ?? "INVALID_CONTRACT" }] };
    }
  });
  return {
    server,
    discover,
    async http(request) {
      if (request.method !== method || new URL(request.url).pathname !== path)
        return new Response(null, { status: 404 });
      try {
        return Response.json(await run(await request.json()));
      } catch (e) {
        return Response.json({ error: e.code ?? "INVALID_CONTRACT" }, { status: e.code === "FORBIDDEN" ? 403 : 400 });
      }
    },
    async cli(argv) {
      if (argv.slice(0, -1).join(" ") !== cli[0]) throw Error("NOT_FOUND");
      return run(JSON.parse(argv.at(-1)));
    },
  };
}
