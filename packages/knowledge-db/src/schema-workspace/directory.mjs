import { hash, refuse } from "./selection.mjs";

// Authority, descriptions and projections come from the binding, never the search request.
export function directoryFor({ scope, descriptions, project, read, head, grant }) {
  if (
    !grant.read ||
    grant.tenant !== scope.tenant ||
    grant.application !== scope.application ||
    grant.binding !== scope.binding ||
    grant.profile !== scope.profile ||
    grant.profileHash !== scope.profileHash ||
    grant.release !== scope.release ||
    grant.purpose !== scope.purpose ||
    grant.head !== scope.head ||
    grant.task !== scope.task ||
    !grant.scopes.includes(scope.slicer) ||
    !["read", "preview"].includes(scope.purpose) ||
    (scope.purpose === "preview" && !grant.preview)
  )
    refuse("FORBIDDEN");
  if (head !== scope.head || descriptions.head !== head) refuse("HEAD_MISMATCH");
  const effective = { ...grant, preview: scope.purpose === "preview" };
  const features = [];
  for (const p of project(scope.slicer, effective).pages.filter((p) => p.keywords)) {
    const meta = descriptions.features.find((f) => f.id === p.id);
    if (!meta || meta.head !== head) refuse("STALE_DESCRIPTION");
    const handle = `${scope.slicer}/${p.id.slice(8)}`;
    const slice = read(effective, handle);
    const pages = project(handle, effective).pages;
    if (
      pages[0].id !== p.id ||
      pages[0].text !== p.text ||
      slice.schemaHead !== head ||
      hash(slice.text) !== slice.sliceHash
    )
      refuse("STALE_DESCRIPTION");
    const objects = pages.slice(1).map((o) => ({
      id: o.id,
      parent: p.id,
      kind: o.kind,
      title: o.title,
      purpose: meta.purposes[o.id] ?? o.summary,
      avoid: "Schema only. Never treat a type as a stored instance.",
      source: `${scope.binding}@${head}/${o.id}`,
      related: (o.targets ?? []).filter((t) => pages.some((x) => x.id === t)),
      fields: (o.fields ?? []).map((k) => ({
        id: `${o.id}#${k.name}`,
        parent: o.id,
        name: k.name,
        type: k.type,
        purpose: meta.fields?.[k.name] ?? `${k.name.replaceAll("_", " ")} of ${o.title}`,
      })),
    }));
    const ids = objects.flatMap((o) => [o.id, ...o.fields.map((k) => k.id)]);
    const required = [...new Set([...objects.map((o) => o.id), ...meta.required])];
    if (
      new Set(ids).size !== ids.length ||
      !required.every((id) => ids.includes(id)) ||
      objects.some((o) => !slice.text.includes(o.title)) ||
      !descriptions.areas.some((a) => a.id === meta.area)
    )
      refuse("COMPANION_MISSING");
    features.push({
      id: p.id,
      area: meta.area,
      title: p.title,
      summary: p.summary,
      avoid: meta.avoid,
      vocabulary: p.keywords,
      handle,
      required,
      objects,
      slice,
    });
  }
  const areas = descriptions.areas.filter((a) => features.some((f) => f.area === a.id));
  const data = { version: "directory@1", scope, areas, features };
  if (/\b(?:auth|access|mission_control\w*)\./i.test(JSON.stringify(data))) refuse("FORBIDDEN");
  return { ...data, catalog: hash(data) };
}
export function request(directory, task) {
  const { scope, catalog } = directory;
  const { mission, stage, question, query, budget, ambiguous = false } = task;
  return {
    application: scope.application,
    slicer: scope.slicer,
    expectedSchemaHead: task.head ?? scope.head,
    catalog,
    mission,
    stage,
    question,
    query,
    budget,
    ambiguous,
  };
}
