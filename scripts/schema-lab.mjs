import { readFileSync } from "node:fs";
import { schemaOffers } from "@aiengineer/knowledge-contracts";
import { postgresSchema } from "../packages/bindings/aiengineer-postgres/src/schema-projection.ts";
import { schemaWorkspace, schemaHash } from "../packages/knowledge-db/src/schema-workspace/slicer.ts";
import { canonicalJson } from "../packages/knowledge-db/src/db-read/canonical.ts";
import { ProposalSchema, SubjectSchema } from "../packages/knowledge-db/src/ingestion/intent.ts";
export const load = (path) => JSON.parse(readFileSync(path, "utf8"));
export const profile = load("profiles/ai-engineer/profile.json");
export const schema = postgresSchema(profile);
export const digest = (obj) => schemaHash(canonicalJson(obj));
export const tokens = (value) =>
  Math.ceil(Buffer.byteLength(typeof value === "string" ? value : JSON.stringify(value)) / 4);
export const labGrant = { application: profile.application, read: true, scopes: ["ingestion"], preview: true };
export const reader = { ...labGrant, scopes: ["research"], preview: false };
export function lab(grant, head = () => profile.schemaHead) {
  return schemaWorkspace({ ...schema, head, grant });
}
export function candidate() {
  const base = load("packages/contracts/versions/1.0.0.json");
  const removed = ["schema.materialize"];
  const document = [
    ...base.document.filter((row) => !removed.includes(row.id) && !schemaOffers.some((o) => o.id === row.id)),
    ...schemaOffers,
  ].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  if (new Set(document.map((r) => r.id)).size !== base.document.length) throw Error("catalog drift");
  return {
    version: "1.1.0",
    status: "offline candidate delta",
    base: base.registryHash,
    removed,
    registryHash: digest(document),
    entryHashes: Object.fromEntries(schemaOffers.map((o) => [o.id, digest(o)])),
    upsert: schemaOffers,
  };
}
export function cli(dispatch, [group, command, value, ...rest], scope) {
  const op = `${group}.${command}`;
  const row = schemaOffers.find((r) => r.id === op);
  if (!row || !value || rest.length) throw Error("INVALID_CONTRACT");
  const positional = row.bindings[0].cli[0].split("<")[1].replace(">", "");
  return dispatch(op, { application: profile.application, slicer: scope, [positional]: value });
}
// Preview a proposal only. Identity rows and expected history are independent lab inputs.
export function preview(grant, slice, rows, proposal, source, expectations) {
  const actual = lab(() => grant)("schema.slice", {
    application: profile.application,
    slicer: slice.slicer,
    expectedSchemaHead: slice.schemaHead,
  });
  if (!grant.preview || actual.sliceHash !== slice.sliceHash) throw Error("FORBIDDEN");
  const { write } = JSON.parse(actual.text.split("\n")[2]);
  if (!write || proposal.kind !== write.intent || Object.keys(proposal).some((k) => !write.fields.includes(k)))
    throw Error("FIELD_OUTSIDE");
  const p = ProposalSchema.parse(proposal);
  if (rows.length !== 1 || !write.subjectKinds.includes(rows[0].kind)) throw Error("ENTITY_UNRESOLVED");
  const subject = SubjectSchema.parse({
    ref: p.subjectRef,
    mode: "resolved",
    entityId: rows[0].entity_id,
    kind: rows[0].kind,
  });
  if (
    p.streamKind !== write.stream ||
    p.unit !== write.unit ||
    p.amount === undefined ||
    p.payload[write.payloadKey] !== write.limitName ||
    p.scopeKey !== `${write.limitName}|` ||
    Object.keys(p.payload).length !== 1
  )
    throw Error("INVALID_LIMIT");
  const bytes = Buffer.from(source.text);
  const { start, end } = source.span ?? { start: 0, end: bytes.length };
  const selected = bytes.subarray(start, end);
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start < 0 ||
    end > bytes.length ||
    end <= start ||
    (source.span &&
      (schemaHash(selected) !== source.span.quoteDigest ||
        bytes.indexOf(selected) !== start ||
        bytes.lastIndexOf(selected) !== start))
  )
    throw Error("LOCATOR_REQUIRED");
  const locator = { source: source.id, digest: schemaHash(source.text), start, end };
  if (p.evidence.length !== 1 || p.evidence[0].role !== "primary" || p.evidence[0].locatorRef !== digest(locator))
    throw Error("LOCATOR_REQUIRED");
  const plan = { slice: actual.sliceHash, subject, proposal: p, locator, expectations };
  return { ...plan, previewDigest: digest(plan), status: "proposal only", writes: 0 };
}
if (import.meta.main) {
  const [role, ...args] = process.argv.slice(2);
  const grant = role === "producer" ? labGrant : reader;
  console.log(
    JSON.stringify(
      cli(
        lab(() => grant),
        args,
        grant.scopes[0],
      ),
      null,
      2,
    ),
  );
}
