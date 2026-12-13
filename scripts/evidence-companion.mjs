// E02 local companion schema. Nothing here extends the v1 candidate wire.
import { readFileSync } from "node:fs";
import { z } from "zod";
import {
  canonicalJson as json,
  digestBytes,
  digestCanonical as hash,
  refOf,
  IdSchema,
  DigestSchema,
} from "../packages/knowledge-operation-protocol/src/index.ts";
import { recordRef } from "../packages/research-core/src/digest.ts";
import { span } from "../packages/research-core/src/records/common.ts";
import {
  DiscoveredOccurrenceSchema,
  DISCOVERED_OCCURRENCE_SCHEMA_VERSION,
} from "../packages/research-core/src/records/occurrence.ts";
import { buildLedger, verifyFrozenBody, verifyOccurrence } from "../packages/research-core/src/report/ledger.ts";
import { assessCensus, isNegatedText } from "../packages/research-core/src/report/census.ts";
import { acceptClaimDecomposition } from "../packages/verification/src/report/decomposition.ts";
import { CLAIM_DECOMPOSITION_SCHEMA_VERSION } from "../packages/verification/src/versions.ts";
import { requireCheck as check, use, validateSelection } from "./evidence-selection.mjs";

const profiles = JSON.parse(readFileSync("profiles/ai-engineer/content-types.json"));
const UseSchema = z.strictObject({
  occurrence: refOf("occurrence"),
  support: refOf("support_set"),
  judgment: DigestSchema,
  requiredUse: z.literal(use),
  anchor: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("text"), line: z.int().positive() }),
    z.strictObject({ type: z.literal("structured"), pointer: z.string(), valueType: z.enum(["quantity", "text"]) }),
    z.strictObject({
      type: z.literal("collection"),
      row: IdSchema,
      order: z.int().nonnegative(),
      item: DigestSchema,
      pointer: z.string(),
    }),
    z.strictObject({
      type: z.literal("file"),
      file: DigestSchema,
      line: z.int().positive(),
      startByte: z.int(),
      endByte: z.int(),
    }),
  ]),
});
const Manifest = z.strictObject({
  version: z.literal("ks.offline-companion.v1"),
  tenant: IdSchema,
  application: IdSchema,
  run: IdSchema,
  unit: IdSchema,
  attempt: z.int().positive(),
  output: IdSchema,
  producer: IdSchema,
  servedRevision: IdSchema,
  form: z.enum(["text", "structured", "collection", "file"]),
  profile: IdSchema,
  contract: DigestSchema,
  body: refOf("artifact"),
  ledger: refOf("artifact"),
  selection: DigestSchema,
  knowledge: DigestSchema,
  schema: DigestSchema,
  fragments: z.array(refOf("fragment")).min(1),
  packets: z.array(DigestSchema),
  open: IdSchema,
  uses: z.array(UseSchema).min(1),
});
const artifact = (scope, id, digest) => ({ ...scope, kind: "artifact", version: "cp4.bytes.v1", id, digest });
const structured = (f) => ({ statement: f.assertion.proposition, value: f.assertion.value });
function anchor(form, f, i, body, text, range) {
  switch (form) {
    case "text":
      return { type: form, line: i + 1 };
    case "structured":
      return { type: form, pointer: `/${f.field}`, valueType: f.assertion.value.type };
    case "collection":
      return {
        type: form,
        row: f.field,
        order: i,
        item: hash({ id: f.field, finding: structured(f) }),
        pointer: `/${i}/finding`,
      };
    case "file":
      return {
        type: form,
        file: body.digest,
        line: i + 1,
        startByte: Buffer.byteLength(text.slice(0, range.start)),
        endByte: Buffer.byteLength(text.slice(0, range.end)),
      };
    default:
      throw Error("UNKNOWN_FORM");
  }
}
function binding(f, occurrence, selector) {
  return {
    occurrence: recordRef("occurrence", occurrence),
    support: recordRef("support_set", f.support),
    judgment: hash(f.judgment),
    requiredUse: use,
    anchor: selector,
  };
}
function contract(e, form) {
  const card =
    e.scope.binding === "ai-engineer" && form === "text"
      ? profiles.find((p) => p.key === "ai-engineer:evidence_report@1")
      : null;
  const profile = card ? card.contractProfiles.find((p) => p === "contract_profile:report@1") : `offline.${form}@1`;
  return {
    profile,
    contract: hash({
      card,
      profile,
      form,
      use,
      required: e.findings.map((f) => f.field),
      exceptions: [],
      facets: card ? { subject_entity: e.findings[0].assertion.subject } : null,
    }),
  };
}

// Emit positions while writing. Repeated paragraphs never use a quote search.
export function freeze(e, form, revision, { repeat = false, omit = -1, transform } = {}) {
  validateSelection(e, e.scope);
  const fields = structuredClone(e.findings);
  if (form === "structured") fields.sort((a, b) => (a.field < b.field ? -1 : 1));
  if (repeat && form === "text") fields.push(fields[0]);
  // Negative controls may submit a consistent but substantively wrong body and ledger.
  if (transform) transform(fields);
  const object = form === "structured",
    array = form === "collection";
  let text = object ? "{" : array ? "[" : "";
  const claims = fields.map((f, i) => {
    if (i) text += object || array ? "," : "\n";
    if (object) text += `${json(f.field)}:`;
    if (array) text += '{"finding":';
    const start = text.length;
    const quote = object || array ? json(structured(f)) : f.assertion.proposition;
    text += quote;
    const range = span(start, text.length);
    if (array) text += `,"id":${json(f.field)}}`;
    const original = e.findings.find((x) => x.field === f.field);
    return {
      occurrenceId: `${revision}/o${i}`,
      assertion: recordRef("assertion", original.assertion),
      span: range,
      blockPath: `findings/b${i}`,
      quoteDigest: digestBytes(quote),
      obligations: [f.question],
      attribution: e.captures.find((c) => c.fragment.id === f.links[0].ref.id).attribution.speaker,
    };
  });
  text += object ? "}" : array ? "]" : "";
  const body = artifact(e.scope, revision, digestBytes(text));
  const ledger = buildLedger({
    ...e.scope,
    id: `${revision}/ledger`,
    body,
    frozen: { text, bodyDigest: body.digest, claims: claims.filter((_, i) => i !== omit) },
  });
  const uses = ledger.entries.map((o) => {
    const i = claims.findIndex((c) => c.occurrenceId === o.id);
    return binding(fields[i], o, anchor(form, fields[i], i, body, text, o.span));
  });
  const manifest = Manifest.parse({
    version: "ks.offline-companion.v1",
    tenant: e.scope.tenant,
    application: e.scope.binding,
    run: "cp4",
    unit: "research/compose",
    attempt: 1,
    producer: "script",
    output: revision.split("/")[0],
    servedRevision: revision,
    form,
    ...contract(e, form),
    body,
    ledger: artifact(e.scope, ledger.id, hash(ledger)),
    selection: hash(e),
    knowledge: e.ingestion,
    schema: hash(e.pin),
    fragments: e.captures.map((c) => recordRef("fragment", c.fragment)),
    packets: [...new Set(e.encounters.map((x) => x.packet))],
    open: e.open.case,
    uses,
  });
  const envelope = { revision, body: body.digest, bundle: hash(manifest) };
  return { text, ledger, manifest, envelope, digest: hash(envelope) };
}

// Independent grammar for these forms only. No ledger, selection or producer inventory.
export function scan(text, body, form) {
  const cells = [];
  if (form === "structured" || form === "collection") {
    const parsed = JSON.parse(text);
    check(json(parsed) === text && Array.isArray(parsed) === (form === "collection"), "NON_CANONICAL");
    let cursor = 0;
    for (const [key, item] of Object.entries(parsed)) {
      const row = form === "collection";
      const value = row ? item.finding : item;
      const token = json(value);
      const start = text.indexOf(token, cursor);
      check(start >= cursor, "WRONG_ANCHOR");
      cursor = start + token.length;
      cells.push({ key: row ? item.id : key, value, item, range: span(start, cursor) });
    }
  } else {
    for (const m of text.matchAll(/[^\r\n]+/g))
      cells.push({ value: { statement: m[0] }, range: span(m.index, m.index + m[0].length) });
  }
  const units = [],
    segments = [],
    discovered = [];
  let cursor = 0;
  function segment(end, factual) {
    if (end === cursor) return;
    segments.push({
      segmentId: `s${segments.length}`,
      start: cursor,
      end,
      exactText: text.slice(cursor, end),
      atomic: factual,
      qualifiers: [],
      classification: factual ? "source_summary" : "citation_not_required",
      atomizationBasis: factual ? "semantic_proposition" : "non_claim",
    });
    cursor = end;
  }
  for (const [i, { range, value }] of cells.entries()) {
    const path = `findings/b${i}`;
    units.push({ path, kind: "paragraph", span: range, factual: true, excludedReason: null });
    segment(range.start, false);
    segment(range.end, true);
    discovered.push(
      DiscoveredOccurrenceSchema.parse({
        schemaVersion: DISCOVERED_OCCURRENCE_SCHEMA_VERSION,
        id: `scan/${i}`,
        body,
        span: range,
        blockPath: path,
        quoteDigest: digestBytes(text.slice(range.start, range.end)),
        candidateAssertion: value.statement,
        assertion: null,
        negated: isNegatedText(value.statement),
        interrogative: value.statement.endsWith("?"),
      }),
    );
  }
  segment(text.length, false);
  acceptClaimDecomposition(text, {
    schemaVersion: CLAIM_DECOMPOSITION_SCHEMA_VERSION,
    annotationVersion: "cp4.cells@1",
    offsetUnit: "utf16_code_unit",
    reportDigest: body.digest,
    segments,
  });
  return { cells, units, discovered };
}

export function inspect(e, r, scope, docs, attachment) {
  const { text, ledger, manifest: m, envelope } = r;
  check(scope.tenant === m.tenant && scope.binding === m.application, "FORBIDDEN");
  validateSelection(e, scope, docs);
  check(verifyFrozenBody(text, m.body.digest).ok, "BODY_CHANGED");
  if (m.form === "file") check(attachment && digestBytes(attachment) === m.body.digest, "FILE_UNAVAILABLE");
  check(hash(e) === m.selection && hash(e.pin) === m.schema && e.ingestion === m.knowledge, "STALE_SELECTION");
  check(hash(contract(e, m.form)) === hash({ profile: m.profile, contract: m.contract }), "WRONG_CONTRACT");
  check(
    m.body.id === envelope.revision &&
      m.servedRevision === envelope.revision &&
      envelope.body === m.body.digest &&
      hash(ledger.body) === hash(m.body),
    "WRONG_REVISION",
  );
  const { cells, units, discovered } = scan(text, m.body, m.form);
  const census = assessCensus({
    frozen: { text, bodyDigest: m.body.digest, units },
    producer: ledger.entries,
    assertions: e.findings.map((f) => f.assertion),
    discovered,
    explanations: [],
    unitExplanations: [],
    producerInventory: m.ledger,
    auditorInventory: artifact(scope, "scan", hash(discovered)),
    recall: { label: "unmeasured", reason: "Fixture grammar only" },
  });
  check(census.ok, "WRONG_ANCHOR");
  if (census.holds.length) throw Object.assign(Error("CENSUS_HOLD"), { census });
  check(m.uses.length === cells.length, "MISSING_USE");
  const covered = new Set();
  for (const [i, cell] of cells.entries()) {
    const o = ledger.entries[i];
    check(
      verifyOccurrence({ text, bodyDigest: m.body.digest }, o).ok &&
        hash(o.body) === hash(m.body) &&
        hash(o.span) === hash(cell.range) &&
        o.blockPath === units[i].path,
      "WRONG_ANCHOR",
    );
    const f = e.findings.find((x) => x.assertion.id === o.assertion.id);
    check(
      f &&
        hash(recordRef("assertion", f.assertion)) === hash(o.assertion) &&
        hash(o.obligations) === hash([f.question]),
      "WRONG_ASSERTION",
    );
    check(cell.value.statement === f.assertion.proposition, "WRONG_STATEMENT");
    if (cell.key !== undefined) check(cell.key === f.field && hash(cell.value) === hash(structured(f)), "WRONG_FIELD");
    if (m.form === "collection")
      check(e.findings[i]?.field === cell.key && hash(cell.item) === m.uses[i].anchor.item, "ROW_CHANGED");
    const expected = binding(f, o, anchor(m.form, f, i, m.body, text, cell.range));
    check(hash(expected) === hash(m.uses[i]), "WRONG_USE");
    covered.add(f.field);
  }
  check(covered.size === e.findings.length, "MISSING_FINDING");
  check(
    hash(m.fragments) === hash(e.captures.map((c) => recordRef("fragment", c.fragment))) &&
      hash(m.packets) === hash([...new Set(e.encounters.map((x) => x.packet))]) &&
      m.open === e.open.case,
    "STALE_REFERENCES",
  );
  Manifest.parse(m);
  check(hash(ledger) === m.ledger.digest && hash(m) === envelope.bundle && hash(envelope) === r.digest, "STALE_BUNDLE");
  return {
    status: "restricted",
    census: census.outcome.reconciliation,
    assessment: hash(census),
    revision: envelope.revision,
  };
}
