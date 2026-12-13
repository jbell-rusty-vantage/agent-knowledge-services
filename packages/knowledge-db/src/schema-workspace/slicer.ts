import { createHash } from "node:crypto";
import { schemaOperations, type SchemaOperation } from "@aiengineer/knowledge-contracts";
import { domainError } from "./errors.js";

export type SchemaPage = {
  id: string;
  kind: "relation" | "function" | "query" | "node_type" | "relationship_type" | "type";
  title: string;
  summary: string;
  text: string;
  targets?: string[];
  keywords?: string[];
  fields?: { name: string; type: string }[];
};
export type Slicer = {
  name: string;
  version: number;
  schemaHead: string;
  task: string;
  kind: "scope" | "lens";
  includes: string[];
  excludes: string[];
  closure: "stubs" | "none";
  linksOut: { name: string; to: string }[];
  tokenCeiling: number;
  writeList: string[];
};
export type SchemaGrant = { application: string; scopes: readonly string[]; preview: boolean; read: boolean };
export type SchemaProjection = { slicer: Slicer; pages: SchemaPage[] };
export const schemaHash = (text: string) => `sha256:${createHash("sha256").update(text).digest("hex")}`;
const forbidden = (id: string) => /^(?:\w+:)?(?:access|auth|mission_control[^.]*)(?:\.|$)/i.test(id);
const tokens = (text: string) => Math.ceil(Buffer.byteLength(text) / 4);

// Host-owned callbacks recheck authority and the observed head on every read, including file opens.
export function schemaWorkspace(source: {
  grant: () => SchemaGrant;
  head: () => string | undefined;
  project: (name: string, grant: SchemaGrant) => SchemaProjection;
  put?: (bytes: Buffer, grant: SchemaGrant) => string;
}) {
  return (op: SchemaOperation, raw: unknown) => {
    if (!Object.hasOwn(schemaOperations, op)) throw domainError("NOT_FOUND", "operation");
    const parsed = schemaOperations[op].input.safeParse(raw);
    if (!parsed.success) throw domainError("INVALID_CONTRACT", "schema input");
    const input = parsed.data;
    const grant = source.grant();
    if (!grant.read || grant.application !== input.application) throw domainError("FORBIDDEN", "scope");
    const { slicer: s, pages } = source.project(input.slicer, grant);
    const schemaHead = source.head();
    if (
      !schemaHead ||
      schemaHead !== s.schemaHead ||
      ("expectedSchemaHead" in input && input.expectedSchemaHead !== schemaHead)
    )
      throw domainError("HEAD_MISMATCH", "schema");
    if (s.name !== input.slicer || !grant.scopes.includes(s.name.split("/")[0]!))
      throw domainError("FORBIDDEN", "scope");
    if (!Number.isInteger(s.tokenCeiling) || s.tokenCeiling < 1000 || s.tokenCeiling > 200000)
      throw domainError("SLICER_INVALID", "ceiling");
    if (s.includes.some(forbidden)) throw domainError("SLICER_INVALID", "other_owner");
    const ids = new Set(pages.map((p) => p.id));
    if (
      ids.size !== pages.length ||
      ids.size !== s.includes.length ||
      s.includes.some((id) => !ids.has(id) || s.excludes.includes(id)) ||
      s.writeList.some((id) => !grant.preview || !ids.has(id))
    )
      throw domainError("SLICER_INVALID", "members");
    if ("query" in input) {
      const words = [...new Set(input.query.toLowerCase().match(/[a-z0-9_]+/g) ?? [])];
      const matches = pages
        .filter((p) => !input.kinds || input.kinds.includes(p.kind))
        .map((p) => {
          const terms = new Set((p.keywords?.join(" ") ?? `${p.title} ${p.id}`).toLowerCase().match(/[a-z0-9_]+/g));
          return { p, score: words.filter((w) => terms.has(w)).length * (p.keywords ? 10 : 1) };
        })
        .filter((m) => m.score > 0)
        .sort((a, b) => b.score - a.score);
      const items = matches
        .slice(0, input.limit ?? 10)
        .map(({ p: { id, kind, title, summary } }) => ({ id, kind, title, summary }));
      return schemaOperations["schema.search"].result.parse({
        schemaHead,
        items,
        counts: { items: items.length },
        omitted: { items: matches.length - items.length },
        characters: JSON.stringify(items).length,
      });
    }
    if ("id" in input) {
      const page = pages.find((p) => p.id === input.id);
      if (!page) throw domainError("SLICE_OUTSIDE", "object");
      const text = page.text.slice(0, input.maxCharacters ?? 256000);
      return schemaOperations["schema.get"].result.parse({
        schemaHead,
        id: page.id,
        kind: page.kind,
        text,
        truncated: text !== page.text,
        characters: text.length,
      });
    }
    const stubs =
      s.closure === "none"
        ? []
        : [...new Set(pages.flatMap((p) => p.targets ?? []))]
            .filter((id) => !ids.has(id) && !forbidden(id) && !s.excludes.includes(id))
            .sort()
            .map((id) => ({ id, kind: "relation" }));
    const text = [
      `# ${s.name} @ ${schemaHead}`,
      s.task,
      ...pages.map((p) => p.text),
      ...stubs.map((t) => `Stub ${t.id}`),
      ...s.linksOut.map((l) => `${l.name} → ${l.to}`),
    ].join("\n");
    const size = tokens(text);
    if (size > s.tokenCeiling)
      throw domainError("SLICE_OVER_CEILING", "tokens", { tokens: size, tokenCeiling: s.tokenCeiling });
    const sliceHash = schemaHash(text);
    const reply = {
      slicer: s.name,
      slicerVersion: s.version,
      slicerHash: schemaHash(JSON.stringify(s)),
      schemaHead,
      sliceHash,
      tokens: size,
      tokenCeiling: s.tokenCeiling,
      stubs,
      linksOut: s.linksOut,
      characters: text.length,
    };
    const result = schemaOperations["schema.slice"].result;
    if (input.format !== "files") return result.parse({ ...reply, text });
    if (!source.put) throw domainError("CAPABILITY_NOT_ADMITTED", "file custody");
    const bytes = Buffer.from(text);
    return result.parse({ ...reply, artifact: { id: source.put(bytes, grant), hash: sliceHash, bytes: bytes.length } });
  };
}
