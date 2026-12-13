// Synthetic research journal. Operate only on pinned raw packets, never evaluator labels.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  canonicalJson,
  digestBytes,
  digestCanonical as hash,
} from "../packages/knowledge-operation-protocol/src/canonical.ts";
import { recordRef } from "../packages/research-core/src/digest.ts";
import { AssertionVersionSchema, qualifiersDigest } from "../packages/research-core/src/records/assertion.ts";
import { SupportSetSchema } from "../packages/research-core/src/records/support.ts";
import { EvidenceFragmentSchema } from "../packages/research-core/src/records/fragment.ts";
import { buildStore, profiles, reopen, runQuery } from "./domain-store.mjs";

const read = (name) => JSON.parse(readFileSync(`fixtures/${name}.json`));
export const { sources } = read("domain-retrieval/sources"),
  { cases } = read("domain-retrieval/cases");
const baseline = read("domain-retrieval/comparison");
const store = await buildStore(sources, baseline.bindings);
assert.equal(store.index.head, baseline.index.head);
const prior = read("domain-evidence/preview");
export const use = "restricted comparison only";
export const requireCheck = (ok, reason) => {
  if (!ok) throw Error(reason);
};
const question = (id) => cases.find((c) => c.id === id);
const raw = (id) => store.records.find((r) => r.id === `${id}/raw`);
const recipes = {
  "ai-engineer": [
    [
      "projectQuota",
      "quota-before",
      "named",
      ["quota-apr"],
      "On May 2 the known Standard project quota was 60 requests per minute.",
      60,
      "rpm",
    ],
    ["projectQuota", "quota-after", "named", ["quota-may"], null, 120, "rpm"],
    ["modelSnapshot", "model-pin", "text", ["sdk-pin"]],
    ["retryOwner", "orchestrate", "text", ["sdk-retry"]],
    [
      "handoff",
      "orchestrate",
      "text",
      ["runbook"],
      "The coordinator checkpoints the call ID. The worker checks the receipt before dispatching again.",
    ],
    [
      "allocation",
      "fanout",
      "text",
      ["fanout", "quota-may"],
      "Two workers at 60 rpm each fit the shared project quota.",
    ],
  ],
  biotech: [
    [
      "declared",
      "old-label",
      "named",
      ["label-v1"],
      "Revision 1 declares 80 mg magnesium from citrate per two capsules.",
      80,
      "mg",
    ],
    ["declared", "new-label", "named", ["label-v2"], null, 100, "mg"],
    ["material", "substance", "relationship", ["material", "compound"]],
    [
      "basis",
      "salt",
      "text",
      ["label-v2", "material"],
      "Elemental magnesium and whole chelate mass have different bases.",
    ],
    ["studied", "label-trial", "text", ["study", "active", "intervention", "citrate"], null, 100, "mg"],
    ["comparator", "arm", "relationship", ["placebo"]],
    [
      "endpoint",
      "outcome",
      "text",
      ["endpoint", "result"],
      "The trial reports a between-arm estimate for the study preparation. The prespecified measure was questionnaire change at week eight.",
    ],
    [
      "comparison",
      "label-trial",
      "text",
      ["label-v2", "intervention"],
      "The capsule and trial sachet differ in material and delivery form.",
    ],
  ],
};
const challenges = {
  projectQuota: [
    "quota-dispute",
    "blog",
    "A community reading gives each agent its own pool. The dated project notice explicitly says parallel agents share it.",
  ],
  comparison: [
    "label-trial",
    "listing",
    "The merchant selling the bottle claims equivalence. The panel and schedule A specify different salts and forms.",
  ],
};
const edges = [
  ["label-v2", "DECLARES_COMPONENT", "material"],
  ["material", "REALIZES_SUBSTANCE", "compound"],
  ["study", "HAS_ARM", "active"],
  ["study", "HAS_ARM", "placebo"],
  ["active", "HAS_COMPONENT", "intervention"],
  ["intervention", "ADMINISTERS", "citrate"],
  ["result", "RESULT_FOR_ARM", "active"],
];
export async function investigate(domain) {
  const seed = prior.find((p) => p.evidence.scope.binding === domain).evidence;
  const { scope, ingestion, pin } = seed;
  assert.deepEqual(pin, baseline.bindings[domain]);
  assert.equal(ingestion, store.index.head);
  const journal = {
    version: "domain.selection.v2",
    scope,
    ingestion,
    pin,
    encounters: [],
    captures: [],
    findings: [],
    edges: [],
    open: seed.gap,
  };
  async function encounter(id, channel, selected) {
    const q = question(id);
    requireCheck(q.domain === domain && q.tenant === scope.tenant, "FORBIDDEN");
    const result = await runQuery(
      store,
      sources,
      q,
      profiles.find((p) => p.name === channel),
      ["raw"],
    );
    const frozen = baseline.runs.find((r) => r.id[2] === id && r.id[3] === channel && r.id[4] === "raw");
    assert.equal(result.digest, frozen.packet);
    const rejected = result.packet.ranked.filter((h) => !selected.includes(h.source)).map((h) => h.source);
    const event = {
      case: id,
      question: q.question,
      at: q.at,
      known: q.known,
      channel,
      packet: result.digest,
      selected,
      rejected,
      reason: selected.length
        ? "Other hits outside this premise or superseded edition"
        : "No passage meets the requested population and outcome or negotiated scope",
      budget: { searches: 1, opens: 10 },
      stop: result.packet.abstain ?? (selected.length ? "located" : "unsupported"),
    };
    const receipt = hash(event);
    if (!journal.encounters.some((e) => e.receipt === receipt)) journal.encounters.push({ ...event, receipt });
    return selected.map((source) => {
      const hit = result.packet.ranked.find((h) => h.source === source);
      requireCheck(hit, "MISSING_PASSAGE");
      const doc = sources.find((d) => d.id === source),
        row = raw(source),
        loc = row.locators[0];
      const quote = reopen(sources, row, q);
      const capture = { ...seed.fragments[0].capture, id: `capture/${source}`, digest: row.captureDigest };
      const fragment = EvidenceFragmentSchema.parse({
        ...seed.fragments[0],
        id: source,
        sourceVersion: source,
        capture,
        representation: { ...capture, id: `plain/${source}` },
        selector: {
          ...seed.fragments[0].selector,
          value: canonicalJson({ basis: "utf8", start: loc.startOffset, end: loc.endOffset }),
        },
        selectedDigest: digestBytes(quote),
        selectedSize: Buffer.byteLength(quote),
        context: { header: doc.title, footnotes: [], surroundingDigest: capture.digest },
        originFamily: doc.subject,
      });
      assert.equal(fragment.selectedDigest, hit.quoteDigest);
      if (!journal.captures.some((c) => c.fragment.id === source))
        journal.captures.push({
          fragment,
          effective: doc.effective,
          learned: doc.learned,
          attribution: { speaker: doc.title, relationship: doc.type, basis: doc.ref },
          acquisition: hash(["fixture", capture]),
          route: hash(["verbatim@1", row.projectionId]),
        });
      return { ref: recordRef("fragment", fragment), receipt, rank: hit.rank };
    });
  }
  async function record([field, id, channel, selected, summary, amount, unit], edition) {
    const q = question(id),
      source = sources.find((d) => d.id === selected[0]);
    const required = await encounter(id, channel, selected);
    const challenge = edition === 2 && challenges[field];
    const contrary = challenge ? await encounter(challenge[0], "text", [challenge[1]]) : [];
    const template = seed.findings.find((f) => f.field === field) ?? seed.findings[0];
    const proposition = summary ?? template.assertion.proposition;
    const depends =
      field === "allocation" ? ["projectQuota"] : field === "comparison" ? ["declared", "studied", "material"] : [];
    const premises = depends.map((key) =>
      recordRef("assertion", journal.findings.find((f) => f.field === key).assertion),
    );
    const assertion = AssertionVersionSchema.parse({
      ...template.assertion,
      id: `${field}/cp4-${edition}`,
      logicalId: field,
      subject: source.ref,
      proposition,
      kind: premises.length ? "derivation" : "source_report",
      premises,
      value: unit ? { type: "quantity", amount: String(amount), unit } : { type: "text", value: proposition },
      qualifiers: {
        ...template.assertion.qualifiers,
        entity: source.ref,
        unit: unit ?? null,
        negation: /\bwithout\b/.test(proposition),
        time: { from: `${source.effective}T00:00:00Z`, to: null, asOf: `${q.known}T00:00:00Z` },
      },
      producer: {
        ...template.assertion.producer,
        invocationId: `cp4/${id}/${field}`,
        authenticatedAt: `${q.known}T00:00:00Z`,
      },
    });
    const support = SupportSetSchema.parse({
      ...template.support,
      id: `support/${assertion.id}`,
      assertion: recordRef("assertion", assertion),
      qualifiersDigest: qualifiersDigest(assertion.qualifiers),
      required: [{ premise: field, evidence: required.map((x) => x.ref), derivedFrom: premises }],
      contrary: contrary.map((x) => x.ref),
    });
    const judgment = {
      author: "fixture-auditor",
      role: "scripted review",
      basis: challenge ? challenge[2] : `Reopened ${selected.join(", ")} for ${q.question}`,
      assumptions: "Use the edition visible under both clocks",
      uncertainty: "Synthetic sources only. No independent quality review.",
      use,
      disposition: "provisional",
      support: recordRef("support_set", support),
    };
    journal.findings.push({
      field,
      case: id,
      question: q.question,
      assertion,
      support,
      links: [...required, ...contrary],
      judgment,
    });
  }
  const [first, ...rest] = recipes[domain];
  await record(first, 1);
  const earlier = structuredClone(journal);
  // Serialize the interruption. Reauthorize and reopen before importing scoped records.
  const saved = JSON.parse(JSON.stringify(earlier));
  validateSelection(saved, scope);
  Object.assign(journal, saved, { findings: [], supersedes: hash(earlier) });
  await encounter(first[1], first[2], first[3]);
  assert.equal(journal.captures.length, 1);
  assert.equal(journal.encounters.length, 1);
  for (const row of rest) await record(row, 2);
  if (domain === "biotech") journal.edges = structuredClone(edges);
  for (const channel of ["text", "exact"]) await encounter(seed.gap.case, channel, []);
  validateSelection(journal, scope);
  return { earlier, current: journal };
}

export function validateSelection(e, scope, docs = sources) {
  requireCheck(hash(e.scope) === hash(scope), "FORBIDDEN");
  requireCheck(e.ingestion === store.index.head && hash(e.pin) === hash(baseline.bindings[scope.binding]), "PIN_DRIFT");
  const visited = new Set(),
    active = new Set();
  function visit(f) {
    const { assertion: a, support: s, judgment: j } = f;
    requireCheck(!active.has(a.id), "CIRCULAR_PREMISE");
    if (visited.has(a.id)) return;
    active.add(a.id);
    AssertionVersionSchema.parse(a);
    SupportSetSchema.parse(s);
    const refs = s.required.flatMap((p) => p.derivedFrom);
    for (const ref of refs) {
      const parent = e.findings.find((g) => g.assertion.id === ref.id);
      requireCheck(parent, "UNRESOLVED_PREMISE");
      visit(parent);
      requireCheck(hash(ref) === hash(recordRef("assertion", parent.assertion)), "WRONG_PREMISE");
    }
    requireCheck(
      hash(refs) === hash(a.premises) &&
        hash(s.assertion) === hash(recordRef("assertion", a)) &&
        s.qualifiersDigest === qualifiersDigest(a.qualifiers),
      "WRONG_ASSERTION",
    );
    if (e.supersedes && challenges[f.field])
      requireCheck(
        s.contrary.some((r) => r.id === challenges[f.field][1]),
        "BROKEN_SUPPORT",
      );
    requireCheck(
      j?.author === "fixture-auditor" &&
        j.basis &&
        j.use === use &&
        j.disposition === "provisional" &&
        j.uncertainty &&
        hash(j.support) === hash(recordRef("support_set", s)),
      "MISSING_JUDGMENT",
    );
    requireCheck(
      a.binding === scope.binding &&
        a.tenant === scope.tenant &&
        s.binding === scope.binding &&
        s.tenant === scope.tenant,
      "FORBIDDEN",
    );
    requireCheck(
      hash(f.links.map((x) => x.ref)) === hash([...s.required.flatMap((p) => p.evidence), ...s.contrary]),
      "BROKEN_SUPPORT",
    );
    for (const link of f.links) {
      const event = e.encounters.find((x) => x.receipt === link.receipt);
      const c = e.captures.find((x) => x.fragment.id === link.ref.id);
      requireCheck(
        c && event?.selected.includes(link.ref.id) && hash(recordRef("fragment", c.fragment)) === hash(link.ref),
        "BROKEN_FRAGMENT",
      );
      const q = question(event.case);
      requireCheck(
        q.question === f.question && q.tenant === scope.tenant && q.domain === scope.binding,
        "WRONG_QUESTION",
      );
      const quote = reopen(docs, raw(link.ref.id), q);
      const { start, end, basis } = JSON.parse(c.fragment.selector.value);
      const loc = raw(link.ref.id).locators[0];
      requireCheck(
        basis === "utf8" &&
          start === loc.startOffset &&
          end === loc.endOffset &&
          c.fragment.selectedDigest === digestBytes(quote) &&
          c.fragment.capture.digest === raw(link.ref.id).captureDigest,
        "BAD_SELECTOR",
      );
    }
    active.delete(a.id);
    visited.add(a.id);
  }
  for (const f of e.findings) visit(f);
  requireCheck(visited.size === e.findings.length && visited.size, "DUPLICATE_OR_EMPTY");
  for (const event of e.encounters) {
    const { receipt, ...record } = event;
    requireCheck(receipt === hash(record), "STALE_ENCOUNTER");
    const q = question(event.case);
    const frozen = baseline.runs.find((r) => r.id[2] === q.id && r.id[3] === event.channel && r.id[4] === "raw");
    requireCheck(
      q.tenant === scope.tenant &&
        q.domain === scope.binding &&
        q.question === event.question &&
        q.at === event.at &&
        q.known === event.known &&
        frozen?.packet === event.packet,
      "STALE_PACKET",
    );
    for (const id of event.selected) reopen(docs, raw(id), question(event.case));
  }
  if (e.supersedes && scope.binding === "biotech") requireCheck(hash(e.edges) === hash(edges), "BROKEN_EDGE");
  for (const [from, kind, to] of e.edges)
    requireCheck(
      docs.find((d) => d.id === from)?.links?.some(([k, t]) => k === kind && t === to),
      "BROKEN_EDGE",
    );
}
