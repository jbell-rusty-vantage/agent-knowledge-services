// Pure selector. This exact file travels with authorized snapshots.
import { createHash } from "node:crypto";
export const hash = (value) =>
  "sha256:" +
  createHash("sha256")
    .update(typeof value === "string" || Buffer.isBuffer(value) ? value : JSON.stringify(value))
    .digest("hex");
export const size = (value) =>
  Math.ceil(Buffer.byteLength(typeof value === "string" ? value : JSON.stringify(value)) / 4);
export function refuse(code) {
  throw Object.assign(new Error(code), { code });
}
const stop = new Set("the and for from this that what when how can with about are was".split(" "));
const words = (text) => new Set((text.toLowerCase().match(/[a-z0-9_]{3,}/g) ?? []).filter((t) => !stop.has(t)));
export function candidates(directory, depth = "fields") {
  return directory.features.flatMap((f) => {
    const common = { feature: f.id, area: f.area, handle: f.handle };
    const rows = [{ ...common, id: f.id, description: [f.title, ...f.vocabulary].join(" ") }];
    if (depth !== "features")
      for (const o of f.objects) {
        rows.push({ ...common, id: o.id, description: `${o.title} ${o.purpose}` });
        if (depth === "fields")
          for (const field of o.fields) rows.push({ ...common, id: field.id, description: field.name });
      }
    return rows;
  });
}
export function rank(directory, query, depth = "fields", hierarchy = false) {
  const terms = words(query);
  const score = (text) => [...words(text)].filter((t) => terms.has(t));
  const dropped = directory.areas.filter((a) => hierarchy && !score(a.description).length).map((a) => a.id);
  const rows = candidates(directory, depth)
    .filter((c) => !dropped.includes(c.area))
    .map((c) => ({ ...c, reasons: score(c.description) }))
    .filter((c) => c.reasons.length)
    .sort((a, b) => b.reasons.length - a.reasons.length);
  return { rows, dropped };
}
export function verifyDirectory({ catalog, ...data }) {
  if (hash(data) !== catalog) refuse("INVALID_BUNDLE");
}
export function select(directory, operation, input) {
  verifyDirectory(directory);
  const { scope, features, catalog } = directory;
  const { mission, stage, question, query, budget, expectedSchemaHead, limit = 6, ambiguous = false } = input;
  if (input.currentAuthorization || input.effect) refuse("ONLINE_REQUIRED");
  const allowed = [
    "mission",
    "stage",
    "question",
    "query",
    "budget",
    "limit",
    "ambiguous",
    "catalog",
    "application",
    "slicer",
    "expectedSchemaHead",
    ...(operation === "schema.search" ? ["cursor"] : ["resume", "ids"]),
  ];
  if (Object.keys(input).some((key) => !allowed.includes(key))) refuse("INVALID_CONTRACT");
  if (expectedSchemaHead !== scope.head) refuse("HEAD_MISMATCH");
  if (input.application !== scope.application || input.slicer !== scope.slicer || input.catalog !== catalog)
    refuse("FORBIDDEN");
  if (
    ![mission, stage, question].every((x) => typeof x === "string" && /^[\w.-]{1,80}$/.test(x)) ||
    typeof query !== "string" ||
    !query.trim() ||
    query.length > 4000 ||
    !Number.isInteger(budget) ||
    budget < 1 ||
    budget > scope.ceiling ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 20 ||
    typeof ambiguous !== "boolean"
  )
    refuse("INVALID_CONTRACT");
  const inputDigest = hash({ mission, stage, question, query, budget, limit, ambiguous, catalog });
  const base = {
    mission,
    stage,
    question,
    purpose: scope.purpose,
    head: scope.head,
    catalog,
    budget,
    inputDigest,
    strategy: "keyword@1",
  };
  if (operation === "schema.search") {
    const { rows } = rank(directory, query);
    const hits = rows.filter((r, i) => rows.findIndex((x) => x.feature === r.feature) === i);
    const start = input.cursor === undefined ? 0 : hits.findIndex((_, i) => hash([inputDigest, i]) === input.cursor);
    if (start < 0) refuse("FORBIDDEN");
    const items = hits.slice(start, start + limit).map(({ feature, id, reasons, handle }) => {
      const f = features.find((x) => x.id === feature);
      return { id: feature, matched: id, reasons, handle, summary: f.summary };
    });
    const next = start + items.length;
    const result = {
      ...base,
      items,
      omitted: hits.length - items.length,
      cursor: next < hits.length ? hash([inputDigest, next]) : null,
      next: !items.length || ambiguous ? "Clarify or choose an authorized feature explicitly" : "schema.slice",
    };
    if (size(result) > Math.min(1500, budget)) refuse("NARROW_SELECTION");
    return result;
  }
  if (
    operation !== "schema.slice" ||
    !Array.isArray(input.ids) ||
    !input.ids.length ||
    input.ids.length > 32 ||
    new Set(input.ids).size !== input.ids.length
  )
    refuse("INVALID_CONTRACT");
  if (input.resume !== undefined && input.resume !== inputDigest) refuse("SELECTION_CHANGED");
  if (ambiguous) refuse("AMBIGUOUS");
  const slices = [];
  const expanded = new Set();
  for (const id of input.ids) {
    const matches = features.filter(
      (f) => f.handle === id || f.id === id || f.objects.some((o) => o.id === id || o.fields.some((k) => k.id === id)),
    );
    if (!matches.length) refuse("SLICE_OUTSIDE");
    if (matches.length > 1) refuse("AMBIGUOUS");
    const f = matches[0];
    if (expanded.has(f.id)) continue;
    const ids = f.objects.flatMap((o) => [o.id, ...o.fields.map((k) => k.id)]);
    if (!f.required.every((i) => ids.includes(i)) || hash(f.slice.text) !== f.slice.sliceHash)
      refuse("COMPANION_MISSING");
    if (f.slice.schemaHead !== scope.head) refuse("HEAD_MISMATCH");
    if (size(f.slice.text) > f.slice.tokenCeiling) refuse("NARROW_SELECTION");
    expanded.add(f.id);
    for (const obj of f.objects) expanded.add(obj.id);
    slices.push(f.slice);
  }
  const tokens = slices.reduce((sum, s) => sum + size(s.text), 0);
  if (tokens > budget) refuse("NARROW_SELECTION");
  const result = {
    receipt: {
      ...base,
      chosen: input.ids,
      expanded: [...expanded],
      sliceDigest: hash(slices.map((s) => s.sliceHash)),
      tokens,
      excluded: ["unselected features", "examples", "instances"],
      next: "Inspect signatures. Reauthorize online before any effect.",
    },
    slices,
  };
  if (size(result) > budget) refuse("NARROW_SELECTION");
  return result;
}
