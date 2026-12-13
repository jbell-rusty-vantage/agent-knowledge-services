import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  domainError,
  resolveWorkspaceDir,
  schemaHash,
  type SchemaGrant,
  type SchemaPage,
  type SchemaProjection,
} from "@aiengineer/knowledge-db";

type Sets = { domains?: string[]; relations?: string[]; functions?: string[] };
type Scope = {
  id: string;
  description: string;
  include: Sets;
  exclude: Sets;
  queries: string[];
  closure: { fk_targets: string };
};
type ObjectRef = { id: string; schema: string; name: string };
type Field = { name: string; type: string };
type IR = {
  vocabularies: Record<string, { rows: { code: string; unit_values?: string[]; subject_kinds: string[] }[] }>;
  build: { contract_version: string; migration_head: string };
  fingerprint: string;
  relations: Record<string, ObjectRef & { columns: (Field & { nullable: boolean })[]; foreign_keys: { to: string }[] }>;
  functions: Record<
    string,
    ObjectRef & { arguments: (Field & { default: string | null })[]; returns: string; touches: { writes: string[] } }
  >;
  enrichment: {
    domains: { slug: string; relations: string[] }[];
    queries: {
      entries: {
        id: string;
        name: string;
        summary: string;
        paramOrder: string[];
        params: { properties: Record<string, { pgType?: string; type: string | string[] }>; required?: string[] };
      }[];
    };
  };
};
type Lenses = {
  names: string[];
  schemas: Record<string, string>;
  relations: Record<string, string>;
  functions: Record<string, string>;
  triggerFunctions: string;
};
type Feature = {
  id: string;
  title: string;
  sources: string[];
  keywords: string[];
  decision: string;
  reads: string[];
  relations: string[];
  functions: string[];
  companions: string[];
  warning: string;
  write?: {
    scopes: string[];
    intent: string;
    fn: string;
    targets: string[];
    fields: string[];
    stream: string;
    unit: string;
  };
};
export type NavigationProfile = {
  ref: string;
  application: string;
  binding: string;
  schemaHead: string;
  release: string;
  fingerprint: string;
  scopes: Record<string, number>;
  lensCeiling: number;
  featureCeiling: number;
  excludedSchemas: string[];
  linksOut: { name: string; to: string }[];
  features: Feature[];
};
function matches(value: string, patterns: string[] = []) {
  return patterns.some((p) =>
    new RegExp(
      "^" +
        p
          .split("*")
          .map((part) => part.replace(/[.+?^$()|[\]{}\\]/g, "\\$&"))
          .join(".*") +
        "$",
    ).test(value),
  );
}
const qualified = (r: ObjectRef) => `${r.schema}.${r.name}`;

// Only consume the installed contract. Never resolve paths from caller input.
export function postgresSchema(profile: NavigationProfile) {
  const dir = resolveWorkspaceDir({ env: {} });
  const load = (path: string) => JSON.parse(readFileSync(join(dir, path), "utf8"));
  const ir: IR = load("schema-ir.json");
  const { lenses }: { lenses: Lenses } = load("../workspace.config.json");
  if (
    ir.build.contract_version !== profile.release ||
    ir.build.migration_head !== profile.schemaHead ||
    ir.fingerprint !== profile.fingerprint
  )
    throw domainError("HEAD_MISMATCH", "schema");
  const scopes = new Map(
    Object.keys(profile.scopes).map((name) => {
      const scope: Scope = load(`../workspace-scopes/${name}.json`);
      if (scope.id !== name) throw domainError("SLICER_INVALID", "name");
      return [name, scope];
    }),
  );
  const names = [...scopes.keys(), ...lenses.names];
  const profileHash = schemaHash(JSON.stringify(profile));
  function project(name: string, grant: SchemaGrant): SchemaProjection {
    const [base = "", focus, ...other] = name.split("/");
    const scope = scopes.get(base);
    if (!scope && !lenses.names.includes(base)) throw domainError("SLICER_UNKNOWN", "scope");
    if (!grant.scopes.includes(base) || grant.application !== profile.application)
      throw domainError("FORBIDDEN", "scope");
    if (other.length || focus === "") throw domainError("SLICE_OUTSIDE", "feature");
    const domains = new Set(
      ir.enrichment.domains.filter((d) => scope?.include.domains?.includes(d.slug)).flatMap((d) => d.relations),
    );
    const allowed = (r: ObjectRef, kind: "relations" | "functions") => {
      if (matches(r.schema, profile.excludedSchemas)) return false;
      const key = qualified(r);
      if (!scope)
        return (
          (lenses[kind][key] ??
            ("returns" in r && r.returns === "trigger" ? lenses.triggerFunctions : lenses.schemas[r.schema])) === base
        );
      return (
        !matches(key, scope.exclude[kind]) &&
        (matches(key, scope.include[kind]) || (kind === "relations" && domains.has(r.id)))
      );
    };
    const available = new Map<string, SchemaPage>();
    for (const r of Object.values(ir.relations)) {
      if (!allowed(r, "relations")) continue;
      const title = qualified(r);
      available.set(title, {
        id: r.id,
        title,
        kind: "relation",
        summary: "Structure only. No direct writes.",
        fields: r.columns.map(({ name, type }) => ({ name, type })),
        targets: r.foreign_keys
          .filter((f) => !matches(f.to.slice(4).split(".")[0]!, profile.excludedSchemas))
          .map((f) => f.to),
        text: `${title}(${r.columns.map((c) => `${c.name}:${c.type}${c.nullable ? "?" : ""}`).join(", ")})`,
      });
    }
    // Scope membership is an upper bound. Publish only functions with a profiled purpose.
    for (const f of Object.values(ir.functions)) {
      if (!allowed(f, "functions")) continue;
      const title = qualified(f);
      const read = profile.features.some((x) => x.functions.includes(title));
      const write =
        grant.preview &&
        profile.features.some(
          (x) =>
            x.write?.fn === title &&
            x.write.scopes.includes(base) &&
            x.write.targets.every((t) => available.has(t) && f.touches.writes.includes(t)),
        );
      if (!read && !write) continue;
      if (available.has(title)) throw domainError("SLICER_INVALID", "ambiguous signature");
      available.set(title, {
        id: f.id,
        title,
        kind: "function",
        summary: read ? "Named read dependency" : "Processor only",
        fields: f.arguments.map(({ name, type }) => ({ name, type })),
        text:
          title +
          "(" +
          f.arguments.map((a) => `${a.name} ${a.type}${a.default === null ? "" : ` = ${a.default}`}`).join(", ") +
          ") → " +
          f.returns,
      });
    }
    for (const q of ir.enrichment.queries.entries) {
      if (!scope || !matches(q.name, scope.queries) || !profile.features.some((x) => x.reads.includes(q.name)))
        continue;
      available.set(q.name, {
        id: q.id,
        title: q.name,
        kind: "query",
        summary: q.summary,
        fields: q.paramOrder.map((name) => ({
          name,
          type: String(q.params.properties[name]?.pgType ?? q.params.properties[name]?.type),
        })),
        text:
          q.name +
          "(" +
          q.paramOrder
            .map(
              (p) =>
                p +
                (q.params.required?.includes(p) ? "" : "?") +
                ":" +
                (q.params.properties[p]?.pgType ?? q.params.properties[p]?.type),
            )
            .join(", ") +
          ") — " +
          q.summary,
      });
    }
    const pages: SchemaPage[] = [];
    const writes = new Set<string>();
    const selected = new Set<string>();
    for (const f of profile.features) {
      if (focus && focus !== f.id) continue;
      const members = [...f.relations, ...f.functions, ...f.reads];
      if (!members.every((k) => available.has(k))) continue;
      const w = f.write;
      const write =
        w && grant.preview && w.scopes.includes(base) && available.has(w.fn)
          ? {
              ...w,
              subjectKinds: ir.vocabularies["voc:temporal.stream_kind"]!.rows.find(
                (r) => r.code === w.stream && r.unit_values?.includes(w.unit),
              )?.subject_kinds,
            }
          : null;
      if (write && !write.subjectKinds) throw domainError("SLICER_INVALID", "stream");
      if (write) {
        members.push(write.fn);
        for (const target of write.targets) writes.add(available.get(target)!.id);
      }
      for (const key of members) selected.add(key);
      const child = `${base}/${f.id}`;
      const summary =
        f.decision +
        " Read " +
        f.reads.join(", ") +
        ". " +
        (write ? `Preview only via ${write.intent}. ` : "Read only. ") +
        "Next schema.slice " +
        child;
      const card = {
        feature: f.id,
        version: 1,
        schemaHead: profile.schemaHead,
        profile: profile.ref,
        profileHash,
        binding: profile.binding,
        sources: f.sources,
        decision: f.decision,
        reads: f.reads,
        companions: f.companions,
        warning: f.warning,
        write,
        proof: "scripted lab only",
      };
      const text = JSON.stringify(card);
      if (Buffer.byteLength(text) > 3200 || summary.length > 500) throw domainError("SLICE_OVER_CEILING", "card");
      pages.push({ kind: "type", id: `feature:${f.id}`, title: f.title, summary, text, keywords: f.keywords });
    }
    if (focus && !pages.length) throw domainError("SLICE_OUTSIDE", "feature");
    for (const [key, p] of available) if (!focus || selected.has(key)) pages.push(p);
    const slicer = {
      name,
      kind: scope ? ("scope" as const) : ("lens" as const),
      version: 1,
      task: focus ? pages[0]!.title : (scope?.description ?? `Inspect ${base}`),
      includes: pages.map((p) => p.id),
      excludes: profile.excludedSchemas,
      closure: !focus && scope?.closure.fk_targets === "stub" ? ("stubs" as const) : ("none" as const),
      linksOut: profile.linksOut,
      tokenCeiling: focus ? profile.featureCeiling : (profile.scopes[base] ?? profile.lensCeiling),
      writeList: [...writes],
      schemaHead: profile.schemaHead,
    };
    return { slicer, pages };
  }
  return { project, names, profileHash };
}
