// E02 preview. Use the exact U37 packets, not the evaluator's answer keys.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { canonicalJson, digestCanonical, digestBytes } from "../packages/knowledge-operation-protocol/src/canonical.ts";
import { recordRef } from "../packages/research-core/src/digest.ts";
import { EvidenceFragmentSchema, FRAGMENT_SCHEMA_VERSION } from "../packages/research-core/src/records/fragment.ts";
import {
  AssertionVersionSchema,
  ASSERTION_SCHEMA_VERSION,
  qualifiersDigest,
} from "../packages/research-core/src/records/assertion.ts";
import { SupportSetSchema, SUPPORT_SET_SCHEMA_VERSION } from "../packages/research-core/src/records/support.ts";
import {
  AssertionOccurrenceSchema,
  OCCURRENCE_SCHEMA_VERSION,
} from "../packages/research-core/src/records/occurrence.ts";
import { span } from "../packages/research-core/src/records/common.ts";
import { verifyFrozenBody, verifyOccurrence } from "../packages/research-core/src/report/ledger.ts";
import { buildStore, runQuery, profiles, reopen } from "./domain-store.mjs";
const root = "fixtures/domain-retrieval/";
const load = (name) => JSON.parse(readFileSync(`${root}${name}.json`));
const { sources } = load("sources"),
  { cases } = load("cases"),
  comparison = load("comparison");
const store = await buildStore(sources, comparison.bindings);
assert.equal(store.index.head, comparison.index.head);
const artifact = (scope, id, text) => ({
  ...scope,
  id,
  kind: "artifact",
  version: "domain.bytes.v1",
  digest: digestBytes(text),
});
const jobs = [
  {
    domain: "ai-engineer",
    gap: "gap",
    fields: [
      [
        "projectQuota",
        "quota-dispute",
        "quota-may",
        "The Orbital R1 Standard project shares 120 requests per minute across agents.",
        "blog",
      ],
      ["modelSnapshot", "model-pin", "sdk-pin", "Loom 3.2 pins orbital-r1-2026-04-17 for R1."],
      ["retryOwner", "orchestrate", "sdk-retry", "When the workflow owns backoff, the SDK setting is max_retries=0."],
      ["handoff", "orchestrate", "runbook", "The worker checks the tool receipt before another dispatch."],
    ],
  },
  {
    domain: "biotech",
    gap: "trial-gap",
    fields: [
      [
        "declared",
        "label-trial",
        "label-v2",
        "Glen Mineral revision 2 lists 100 mg elemental magnesium from bisglycinate per two capsules.",
      ],
      [
        "studied",
        "label-trial",
        "intervention",
        "The LANTERN-8 intervention supplied 100 mg elemental magnesium as citrate in a sachet.",
        "listing",
      ],
      ["material", "substance", "material", "Revision 2 uses unbuffered magnesium bisglycinate."],
      ["comparator", "arm", "placebo", "The comparator arm used a matching placebo sachet without magnesium."],
    ],
  },
];
async function selection(job) {
  const scope = { tenant: "A", binding: job.domain };
  const fragments = new Map(),
    findings = [];
  for (const [field, id, ref, statement, contrary] of job.fields) {
    const q = cases.find((c) => c.id === id);
    assert.equal(q.domain, scope.binding);
    const channel = ["substance", "arm"].includes(id) ? "relationship" : "text";
    const run = await runQuery(
      store,
      sources,
      q,
      profiles.find((p) => p.name === channel),
      ["raw"],
    );
    const retained = comparison.runs.find((r) => r.id[2] === id && r.id[3] === channel && r.id[4] === "raw");
    assert.equal(run.digest, retained.packet);
    function bind(source) {
      const hit = run.packet.ranked.find((h) => h.source === source);
      if (!hit) throw Error("MISSING_PASSAGE");
      const row = store.records.find((r) => r.id === hit.projection);
      const raw = sources.find((d) => d.id === source);
      const passage = reopen(sources, row, q);
      const capture = artifact(scope, `capture/${source}`, raw.capture);
      const f = EvidenceFragmentSchema.parse({
        ...scope,
        id: source,
        schemaVersion: FRAGMENT_SCHEMA_VERSION,
        sourceVersion: source,
        capture,
        representation: { ...capture, id: `plain/${source}` },
        selector: {
          kind: "text_position",
          value: canonicalJson({ basis: "utf8", start: row.locators[0].startOffset, end: row.locators[0].endOffset }),
          resolverVersion: "offset.v1",
          normalizationVersion: "verbatim.v1",
        },
        selectedDigest: digestBytes(passage),
        selectedSize: Buffer.byteLength(passage),
        context: { header: raw.title, footnotes: [], surroundingDigest: capture.digest },
        parserLineage: ["plain.v1"],
        captureCompleteness: "complete",
        access: { rights: "restricted", limits: ["synthetic lab only"] },
        originFamily: raw.subject,
      });
      assert.equal(f.selectedDigest, hit.quoteDigest);
      fragments.set(source, f);
      return recordRef("fragment", f);
    }
    const d = sources.find((s) => s.id === ref);
    const qualifiers = {
      entity: d.ref,
      population: null,
      time: { from: null, to: null, asOf: "2026-05-04T00:00:00Z" },
      unit: null,
      jurisdiction: null,
      baseline: null,
      negation: false,
      modality: "asserted",
      comparison: null,
      ...(job.domain === "ai-engineer"
        ? {
            profile: "engineering.v2",
            runtime: null,
            softwareVersion: ref.startsWith("sdk-") ? "3.2" : null,
            configuration: null,
            benchmarkEnvironment: null,
            denominator: null,
            repositoryCommit: null,
          }
        : {
            profile: "scientific.v2",
            claimClass: "source_report",
            studyDesign: null,
            species: null,
            intervention: null,
            comparator: null,
            endpoint: null,
            sampleSize: null,
            effectMeasure: null,
            followUp: null,
            causalClaim: "none",
            appraisalDomain: null,
            appraisalJudgment: null,
          }),
    };
    const assertion = AssertionVersionSchema.parse({
      ...scope,
      id: `${field}/v1`,
      schemaVersion: ASSERTION_SCHEMA_VERSION,
      logicalId: field,
      proposition: statement,
      kind: "source_report",
      value: { type: "text", value: statement },
      subject: d.ref,
      object: null,
      qualifiers,
      riskReasons: [],
      premises: [],
      producer: {
        kind: "standalone",
        installationId: "offline",
        applicationId: job.domain,
        tenantId: scope.tenant,
        issuer: "fixture",
        subject: "script",
        mission: null,
        recoveryAuthorityRef: null,
        invocationId: `preview/${field}`,
        authenticatedAt: "2026-05-04T00:00:00Z",
      },
    });
    const support = SupportSetSchema.parse({
      ...scope,
      id: `support/${field}`,
      schemaVersion: SUPPORT_SET_SCHEMA_VERSION,
      assertion: recordRef("assertion", assertion),
      qualifiersDigest: qualifiersDigest(assertion.qualifiers),
      provenance: "declared_citation",
      required: [{ premise: field, evidence: [bind(ref)], derivedFrom: [] }],
      contrary: contrary ? [bind(contrary)] : [],
    });
    findings.push({
      field,
      assertion,
      support,
      packet: run.digest,
      question: q.question,
      judgment: {
        author: "fixture-reader",
        role: "scripted coverage check",
        basis: "passage reopened",
        use: "restricted preview only",
        assessment: "pending independent review",
      },
    });
  }
  const gap = cases.find((c) => c.id === job.gap);
  return {
    version: "domain.selection.v1",
    scope,
    ingestion: store.index.head,
    pin: comparison.bindings[job.domain],
    fragments: [...fragments.values()],
    findings,
    gap: { case: gap.id, question: gap.question, text: gap.text, disposition: "withhold" },
  };
}
function render(e, form, revision) {
  if (e.findings.some((f) => !f.judgment?.basis || !f.judgment?.author)) throw Error("MISSING_JUDGMENT");
  const pairs = e.findings.map((f) => [f.field, f.assertion.proposition]);
  const text =
    form === "text" ? pairs.map(([key, v]) => `${key} — ${v}`).join("\n") : canonicalJson(Object.fromEntries(pairs));
  if (Buffer.byteLength(text) > 32768 || pairs.length < 1 || pairs.length > 128) throw Error("BOUNDS");
  const body = artifact(e.scope, revision, text);
  const entries = e.findings.map((f) => {
    const value = f.assertion.proposition;
    const token = form === "text" ? value : JSON.stringify(value);
    const start = text.indexOf(token);
    if (start < 0 || text.lastIndexOf(token) !== start) throw Error("AMBIGUOUS");
    const occurrence = AssertionOccurrenceSchema.parse({
      ...e.scope,
      schemaVersion: OCCURRENCE_SCHEMA_VERSION,
      id: `${revision}/${f.field}`,
      body,
      assertion: recordRef("assertion", f.assertion),
      span: span(start, start + token.length),
      blockPath: `findings/${f.field}`,
      quoteDigest: digestBytes(token),
      obligations: [f.question],
      attribution: f.assertion.subject,
      discoveredBy: "producer_ledger",
    });
    return {
      occurrence,
      pointer: form === "structured" ? `/${f.field}` : null,
      support: recordRef("support_set", f.support),
    };
  });
  const envelope = { revision, form, selection: digestCanonical(e), ledger: digestCanonical(entries), body };
  return { text, entries, envelope, digest: digestCanonical(envelope) };
}
function inspect(e, r, scope, docs) {
  if (scope.tenant !== e.scope.tenant || scope.binding !== e.scope.binding) throw Error("FORBIDDEN");
  if (!verifyFrozenBody(r.text, r.envelope.body.digest).ok) throw Error("BODY_CHANGED");
  if (digestCanonical(e) !== r.envelope.selection || digestCanonical(r.envelope) !== r.digest)
    throw Error("STALE_BUNDLE");
  for (const fragment of e.fragments) {
    const doc = docs.find((d) => d.id === fragment.sourceVersion);
    if (
      !doc ||
      doc.revoked ||
      !doc.published ||
      doc.tenant !== scope.tenant ||
      doc.domain !== scope.binding ||
      digestBytes(doc.capture) !== fragment.capture.digest
    )
      throw Error("SOURCE_UNAVAILABLE");
    const { start, end } = JSON.parse(fragment.selector.value);
    if (digestBytes(Buffer.from(doc.capture).subarray(start, end)) !== fragment.selectedDigest)
      throw Error("SOURCE_CHANGED");
  }
  for (const entry of r.entries)
    if (!verifyOccurrence({ text: r.text, bodyDigest: r.envelope.body.digest }, entry.occurrence).ok)
      throw Error("WRONG_ANCHOR");
  const expected = render(e, r.envelope.form, r.envelope.revision);
  if (
    r.text !== expected.text ||
    digestCanonical(r.entries) !== expected.envelope.ledger ||
    r.digest !== expected.digest
  )
    throw Error("COVERAGE_MISMATCH");
  return "restricted";
}
const examples = [];
for (const job of jobs) {
  const evidence = await selection(job);
  const text = render(evidence, "text", "answer/1"),
    structured = render(evidence, "structured", "comparison/2");
  assert.equal(text.envelope.selection, structured.envelope.selection);
  assert.notEqual(text.digest, structured.digest);
  const verify = (r, scope = evidence.scope, docs = sources) => inspect(evidence, r, scope, docs);
  for (const r of [text, structured]) {
    assert.equal(verify(r), "restricted");
    assert.throws(() => verify({ ...r, text: `${r.text}!` }), /BODY_CHANGED/);
    assert.throws(() => verify(r, { ...evidence.scope, tenant: "B" }), /FORBIDDEN/);
    assert.throws(() => verify({ ...r, entries: r.entries.slice(1) }), /COVERAGE_MISMATCH/);
    assert.throws(
      () =>
        verify(
          r,
          evidence.scope,
          sources.filter((d) => d.id !== evidence.fragments[0].id),
        ),
      /SOURCE_UNAVAILABLE/,
    );
  }
  assert.throws(() => verify({ ...structured, entries: text.entries }), /WRONG_ANCHOR/);
  const withoutJudgment = structuredClone(evidence);
  delete withoutJudgment.findings[0].judgment;
  assert.throws(() => render(withoutJudgment, "text", "answer/2"), /MISSING_JUDGMENT/);
  assert.throws(() => inspect(withoutJudgment, text, evidence.scope, sources), /STALE_BUNDLE/);
  examples.push({ evidence, text, structured, status: "unadmitted" });
}
const path = "fixtures/domain-evidence/preview.json";
if (process.argv.includes("--record")) writeFileSync(path, `${JSON.stringify(examples, null, 2)}\n`);
assert.deepEqual(JSON.parse(readFileSync(path)), examples);
console.log(
  "Two scoped selections. Four revision-bound outputs. Copied anchors, changed bytes, missing uses and cross-tenant reads refused.",
);
