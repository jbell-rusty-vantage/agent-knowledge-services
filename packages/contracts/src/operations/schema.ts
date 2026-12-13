import { z } from "zod";

// Candidate overlay. The released catalog and retained decoder still use their original pins.
const text = (n: number) => z.string().min(1).max(n);
const base = { application: text(32), slicer: text(64) };
const head = { schemaHead: text(128) };
const count = z.int().nonnegative();
const characters = count.max(800000);
const digest = z
  .string()
  .regex(/^sha256:[0-9a-f]{64}$/)
  .length(71);
const kind = z.enum(["schema", "relation", "column", "function", "query", "type", "node_type", "relationship_type"]);
const item = { id: text(300), kind };
const counts = z.strictObject({ items: count });
export const schemaOperations = {
  "schema.search": {
    positional: "query",
    input: z.strictObject({
      ...base,
      query: text(200),
      kinds: z.array(kind).max(6).optional(),
      limit: z.int().min(1).max(50).optional(),
    }),
    result: z.strictObject({
      ...head,
      items: z.array(z.strictObject({ ...item, title: text(200), summary: text(500) })).max(50),
      counts,
      omitted: counts,
      characters,
    }),
  },
  "schema.get": {
    positional: "id",
    input: z.strictObject({ ...base, id: text(300), maxCharacters: z.int().min(256).max(256000).optional() }),
    result: z.strictObject({ ...head, ...item, text: text(256000), truncated: z.boolean(), characters }),
  },
  "schema.slice": {
    positional: "slicer",
    input: z.strictObject({
      ...base,
      expectedSchemaHead: text(128).optional(),
      format: z.enum(["markdown", "files"]).optional(),
    }),
    result: z.strictObject({
      ...head,
      slicer: base.slicer,
      slicerVersion: z.int().min(1).max(9999),
      slicerHash: digest,
      sliceHash: digest,
      tokens: count.max(200000),
      tokenCeiling: z.int().min(1000).max(200000),
      text: text(800000).optional(),
      artifact: z.strictObject({ id: text(64), hash: digest, bytes: count.max(800000) }).optional(),
      stubs: z.array(z.strictObject(item)).max(256),
      linksOut: z.array(z.strictObject({ name: text(64), to: text(200) })).max(32),
      characters,
    }),
  },
};
export type SchemaOperation = keyof typeof schemaOperations;
export const schemaOffers = Object.entries(schemaOperations).map(([id, op]) => ({
  id,
  verb: "schema",
  class: "read",
  durable: false,
  kind: null,
  auth: "caller",
  action: "knowledge.read",
  principals: ["person", "agent", "service"],
  admission: "admitted",
  requires: null,
  bindings: [
    {
      host: "executor",
      api: [`POST /knowledge/${id.replace(".", "_")}`],
      mcp: ["knowledge_inspect"],
      cli: [`ks ${id.replace(".", " ")} <${op.positional}>`],
    },
  ],
  mcp: "knowledge_inspect",
  handler: id,
  bounds: "checked",
  since: "1.1.0",
  shape: "bare",
  input: z.toJSONSchema(op.input),
  result: z.toJSONSchema(op.result),
}));
