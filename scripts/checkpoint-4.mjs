// Local review only. Each proof verifies its retained receipts before composing this view.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { size } from "../packages/knowledge-db/src/schema-workspace/selection.mjs";
import { digestCanonical as hash, digestBytes } from "../packages/knowledge-operation-protocol/src/canonical.ts";
import { buildStore, runQuery, profiles } from "./domain-store.mjs";
import { walk } from "./domain-walk.mjs";
import { labGrant, preview } from "./schema-lab.mjs";

process.chdir(fileURLToPath(new URL("../", import.meta.url)));
for (const name of ["check-evidence", "check-targeted-replay"])
  execFileSync(process.execPath, ["--import", "tsx", `scripts/${name}.mjs`], { stdio: "inherit", windowsHide: true });

const read = (name) => JSON.parse(readFileSync(`fixtures/${name}.json`));
const presets = read("checkpoint-0/jobs"),
  base = read("checkpoint-0/effective-jobs"),
  surface = read("checkpoint-1/review");
const { installed, proofs } = read("checkpoint-2/binding");
const { guidance } = read("checkpoint-3/comparison");
const { domains } = read("domain-evidence/companion.v1");
const { sources } = read("domain-retrieval/sources"),
  { cases } = read("domain-retrieval/cases");
const replay = read("domain-retrieval/targeted.v1");
const store = await buildStore(sources, replay.bindings);
const results = replay.packets
  .filter((p) => !p.unsupported)
  .map((p) => ({ ...p, packet: { ranked: p.ranked }, profile: p.channel, digest: p.packet }));
const routes = walk(store, sources, cases, results, replay.bindings);
assert.deepEqual(routes, read("domain-retrieval/walkthrough"));
assert.equal(installed.release, replay.bindings["ai-engineer"].version);
assert.equal(installed.schemaHead, replay.bindings["ai-engineer"].head);
assert.deepEqual(surface.presets.inherited, base.provenance);
assert.deepEqual(presets.harness, base.overrides.harness);
const stop = (test, reason) => {
  if (!test) throw Error(reason);
};
const labTools = surface.presets;
const catalog = JSON.parse(readFileSync("packages/contracts/versions/1.0.0.json"));
assert.equal(catalog.registryHash, base.registryHash);
const available = new Map(
  [labTools.ingestion, labTools.named, labTools.review].flatMap((p) => p.initial.tools).map((t) => [t.operation, t]),
);
// Resolve names from the newer surface only inside the principal's original scoped grant.
const grants = Object.fromEntries(
  base.previews.map(({ initial }) => [initial.role, initial.tools.map((t) => available.get(t.id)).filter(Boolean)]),
);
const personal = catalog.document.filter((t) => t.class === "person_only");
assert.ok(personal.some((t) => t.id === "assert.review_decision"));
const exclusions = {
  ingestion: { "ingest.apply": "Proposal scope only", approval: "John or an authorized person must decide" },
  retrieval: {
    "retrieve.replay": "No installed citation custody",
    "retrieve.run": "No configured gateway. Ranking runs in a local double.",
    "ingest.plan": "Fresh reader has no producer access",
  },
  review: {
    "ingest.plan": "Separate producer",
    admission: "KS decision outside this rehearsal",
    approval: "Person only",
  },
};
const fixed = presets.harness;
const disabled = { ...fixed, tools: false };
function resolve(job, via, domain, route, harness, head) {
  const key = via.chat?.preset ?? via.stage?.profile;
  stop(key === job.role, "UNKNOWN_JOB");
  const src = labTools[key === "retrieval" ? "named" : key];
  const bio = domain === "biotech";
  const excluded = { ...exclusions[key], ...Object.fromEntries(personal.map((t) => [t.id, "Person only"])) };
  const tools = grants[key].filter((t) => {
    const reason = !harness.tools
      ? "Harness cannot call tools"
      : bio && t.operation === "ingest.plan"
        ? "Read-only SDL projection"
        : null;
    if (reason) excluded[t.operation] = reason;
    return !reason;
  });
  const retired = head !== route.search.head;
  const required = job.required.filter((id) => !(bio && id === "ingest.plan"));
  const missing = required.filter((id) => !tools.some((t) => t.operation === id));
  if (retired || missing.length)
    return {
      status: "refused",
      reason: retired ? "STALE_GUIDANCE" : "MISSING_TOOL",
      active: [],
      tools: [],
      missing,
      excluded,
    };
  const guidance =
    key === "ingestion"
      ? route.search.items.map((i) => i.handle).join(" + ")
      : key === "retrieval"
        ? "Scoped history → ranked passages → original bytes → abstain on gaps"
        : "Check each use, contrary passage and uncovered finding. Hold for a person.";
  const initial = {
    role: key,
    domain,
    standing: src.initial.standing,
    skill: src.initial.skill,
    tools,
    deny: src.initial.deny,
    outputs: job.outputs,
    route: guidance,
  };
  assert.ok(tools.every((t) => t.action === "knowledge.read"));
  if (key === "retrieval") {
    assert.ok(tools.every((t) => ["retrieve.query", "inspect.read", "retrieve.evidence_units"].includes(t.operation)));
    assert.doesNotMatch(JSON.stringify(initial), /120 rpm|100 mg|quota-may|label-v2/);
  }
  const profile = {
    ...initial,
    active: [initial.skill, head],
    excluded,
    method: src.onDemand[0].excerpt,
    methodDigest: src.onDemand[0].methodDigest ?? digestBytes(src.onDemand[0].excerpt),
    harness,
    registry: base.registryHash,
    domainPin: hash(replay.bindings[domain]),
    profileRefs: base.provenance.map((p) => p.ref),
  };
  return { ...profile, status: "preview", initialTokens: size(initial), digest: hash(profile) };
}
function checkAction(view, operation) {
  stop(view.status === "preview" && view.tools.some((t) => t.operation === operation), "ACTION_DENIED");
}
function compose(job, domain, route, parts) {
  const chat = { chat: { preset: job.role } },
    stage = { stage: { profile: job.role } };
  const compile = (entry, harness = fixed, head = route.search.head) =>
    resolve(job, entry, domain, route, harness, head);
  const a = compile(chat),
    b = compile(stage);
  assert.deepEqual(a, b);
  assert.equal(a.status, "preview");
  const removed = compile(chat, disabled),
    retired = compile(stage, fixed, "changed");
  assert.equal(removed.reason, "MISSING_TOOL");
  assert.equal(retired.reason, "STALE_GUIDANCE");
  assert.deepEqual(retired.active, []);
  assert.throws(() => checkAction(a, "approval"), /ACTION_DENIED/);
  for (const t of personal) assert.throws(() => checkAction(a, t.id), /ACTION_DENIED/);
  assert.throws(() => checkAction(a, "ingest.apply"), /ACTION_DENIED/);
  assert.throws(() => checkAction(removed, a.tools[0].operation), /ACTION_DENIED/);
  checkAction(a, a.tools[0].operation);
  if (job.role !== "ingestion") assert.throws(() => checkAction(a, "ingest.plan"), /ACTION_DENIED/);
  const costs = Object.entries({ method: a.method, ...parts }).map(([lookup, value], index) => ({
    step: index + 1,
    lookup,
    tokens: size(value),
  }));
  return { chat: a.digest, stage: b.digest, settings: a, costs, removed, retired };
}
async function rehearse(d) {
  const { domain, current: e, earlier } = d;
  const ai = domain === "ai-engineer",
    route = ai ? routes.ai : routes.bio;
  const before = ai ? "quota-before" : "old-label",
    after = ai ? "quota-after" : "new-label";
  const earlierPacket = replay.packets.find((p) => p.id === before && p.channel === "named");
  const packet = replay.packets.find((p) => p.id === after && p.channel === "named");
  assert.equal(earlierPacket.ranked.length, 1);
  assert.equal(packet.ranked.length, 2);
  assert.equal(packet.at, earlierPacket.at);
  const lead = packet.ranked[0].source;
  const passage = replay.passages[lead];
  const source = sources.find((s) => s.id === lead);
  const example = ai
    ? guidance.trials[2].initial.sample
    : { subjectRef: "sample-only", amount: 7, unit: "mg", form: "capsules" };
  const observed = Number(
    (ai ? /to (\d+) requests per minute per project/ : /Magnesium (\d+) mg per serving/).exec(passage.quote)[1],
  );
  function propose(amount) {
    stop(amount === observed, "UNSUPPORTED_AMOUNT");
    if (ai) {
      const { plan } = route;
      // Parsed plans add defaults such as dependsOn outside the submission slice.
      const { write } = JSON.parse(route.expanded.slices[0].text.split("\n")[2]);
      const proposal = Object.fromEntries(write.fields.map((key) => [key, plan.proposal[key]]));
      proposal.amount = amount;
      return preview(
        labGrant,
        route.expanded.slices[0],
        [{ entity_id: plan.subject.entityId, kind: plan.subject.kind }],
        proposal,
        {
          id: lead,
          text: source.capture,
          span: { start: plan.locator.start, end: plan.locator.end, quoteDigest: passage.locator.quoteDigest },
        },
        plan.expectations,
      );
    }
    const projection = {
      target: "LabelVersion → IngredientMaterial → ChemicalSubstance",
      product: { ...route.product, amount },
      trial: route.studied,
      expected: ["label-edition", "compound-identity", "trial-equivalence"],
      locator: passage.locator,
      slice: route.expanded.receipt.sliceDigest,
    };
    return { ...projection, status: "read-only comparison", previewDigest: hash(projection), writes: 0 };
  }
  assert.throws(() => propose(example.amount), /UNSUPPORTED_AMOUNT/);
  const plan = propose(observed);
  if (ai) assert.deepEqual(plan, route.plan);
  assert.equal(plan.writes, 0);
  assert.equal(String(observed), e.findings[0].assertion.value.amount);
  if (!ai) {
    const report = sources.find((d) => d.id === "result");
    assert.match(replay.passages.result.quote, /study preparation only.*no retail product subgroup/i);
    const requireArm = (target) =>
      stop(
        report.links.some(([kind, id]) => kind === "RESULT_FOR_ARM" && id === target),
        "RETAIL_EFFICACY_WITHHELD",
      );
    requireArm("active");
    assert.throws(() => requireArm(lead), /RETAIL_EFFICACY_WITHHELD/);
  }
  const cards = route.search.items;
  const tests = [];
  for (const enabled of [true, false]) {
    const active = enabled ? cards : [];
    const chosen = route.expanded.receipt.chosen;
    const allowed = chosen.every((id) => active.some((c) => c.id === id));
    const other = cases.find((q) => q.id === (ai ? "cross-tenant" : "cross-tenant-bio"));
    const negative = await runQuery(
      store,
      sources,
      other,
      profiles.find((p) => p.name === "text"),
      ["raw"],
    );
    assert.equal(negative.packet.ranked.length, 0);
    tests.push({
      guidance: enabled,
      route: allowed ? chosen.join(" + ") : "abstain",
      otherTenantHits: negative.packet.ranked.length,
      packet: negative.digest,
    });
  }
  assert.notEqual(tests[0].route, tests[1].route);
  const challenge = e.findings.find((f) => f.support.contrary.length);
  const contrary = challenge.support.contrary[0].id;
  const gap = replay.gaps.find((g) => g.id === e.open.case);
  const miss = replay.packets.find((p) => p.id === gap.id && p.channel === "text");
  const support = challenge.links.map((l) => replay.passages[l.ref.id]);
  const costs = {
    ingestion: { "route card": cards, "authorized slice": route.expanded.slices, "optional example": example },
    retrieval: {
      "scoped question": cases.find((q) => q.id === after),
      "ranked packet": packet,
      "exact passage": passage,
      "gap search": miss,
    },
    review: {
      "assertion and premises": challenge.assertion,
      "original passages": support,
      "auditor census": d.held.census,
      "corrected uses": d.text.manifest.uses,
    },
  };
  const jobs = presets.jobs.map((job) => compose(job, domain, route, costs[job.role]));
  if (!ai) assert.throws(() => checkAction(jobs[0].settings, "ingest.plan"), /ACTION_DENIED/);
  for (const id of ["retrieve.query", "retrieve.evidence_units", "inspect.read"]) checkAction(jobs[1].settings, id);
  const revisions = [d.first, d.text, d.structured].map((r) => {
    const field = e.findings[0].field;
    const entry = r.ledger.entries.find((o) => o.assertion.id.startsWith(`${field}/`));
    const use = r.manifest.uses.find((u) => u.occurrence.id === entry.id);
    const opened = replay.uses.find((u) => u.bundle === r.envelope.bundle && u.occurrence === entry.id);
    assert.ok(opened);
    return {
      revision: r.envelope.revision,
      body: r.text,
      hash: r.envelope.body,
      bundle: r.envelope.bundle,
      selection: r.manifest.selection,
      span: entry.span,
      anchor: use.anchor,
      assertion: entry.assertion.id,
      support: use.support.digest,
      opened: opened.hits,
    };
  });
  const checklist = [
    ["Integrity", `${e.captures.length} distinct captures, exact byte selectors`],
    ["Support", e.findings.map((f) => f.field).join(", ")],
    ["Attribution", source.title],
    ["Authority", "Provisional fixture. John retains approval. KS admission pending."],
    ["Coverage", `${d.checks[0].census.matched} matched after correction`],
    ["Challenge", challenge.judgment.basis],
  ];
  const investigation = e.encounters.map((event) => ({
    case: event.case,
    question: event.question,
    accept: event.selected.length
      ? "Exact visible passage and resolved premises"
      : "Direct evidence for requested scope",
    overturn: "Newer applicable primary record or loss of access",
    budget: event.budget,
    dependencies: e.findings.filter((f) => f.case === event.case).flatMap((f) => f.assertion.premises.map((p) => p.id)),
    receipt: event.receipt,
    stop: event.stop,
  }));
  return {
    domain,
    pin: e.pin,
    jobs,
    tests,
    plan,
    example,
    copied: "UNSUPPORTED_AMOUNT",
    cards,
    selection: route.expanded.receipt,
    slices: route.expanded.slices,
    question: cases.find((q) => q.id === after),
    packet,
    earlierPacket,
    lead,
    contrary,
    judgment: challenge.judgment,
    gap,
    miss,
    checklist,
    comparisons: replay.comparisons.filter((c) => (c.id === "substance" ? !ai : ai)),
    held: d.held,
    revisions,
    investigation,
    before: earlier.findings[0].assertion,
    after: e.findings[0].assertion,
    priorUses: d.reviewUses,
    receipts: {
      interrupt: hash(earlier),
      resume: e.supersedes,
      route: route.search.inputDigest,
      preview: plan.previewDigest,
      reader: packet.packet,
      assessment: d.checks[0].assessment,
    },
    failed: ai ? routes.ai.refusals : [route.refusal, "NO_PEDIATRIC_EVIDENCE", "RETAIL_EFFICACY_WITHHELD"],
    result: ai
      ? { shares: route.shares, pin: route.model.quote, retry: route.retry.quote, recovery: route.runbook.quote }
      : { label: route.product, intervention: route.studied, substance: route.compound.quote },
    findings: e.findings.map((f) => ({
      question: f.question,
      statement: f.assertion.proposition,
      links: f.links.map((l) => l.ref.id),
      assessment: f.judgment.basis,
    })),
  };
}
const studies = await Promise.all(domains.map(rehearse));
const used = new Set(
  studies.flatMap((s) => [
    s.contrary,
    ...s.findings.flatMap((f) => f.links),
    ...s.packet.ranked.map((h) => h.source),
    ...s.comparisons.flatMap((c) => c.targets),
  ]),
);
const passages = Object.fromEntries(
  [...used].map((id) => {
    const doc = sources.find((s) => s.id === id);
    assert.equal(digestBytes(doc.capture), replay.passages[id].capture);
    return [
      id,
      { ...replay.passages[id], bytes: doc.capture, title: doc.title, learned: doc.learned, effective: doc.effective },
    ];
  }),
);
const data = {
  version: "checkpoint-4@1",
  studies,
  passages,
  refs: base.provenance,
  inherited: base.inherited,
  overrides: {
    ...base.overrides,
    standing: "One scoped question and explicit selection",
    toolSelection:
      "Checkpoint 0 job grants intersected with checkpoint 1 read tools. Local doubles for preview and ranking.",
  },
  aiProof: { installed, proofs },
  timing: guidance.trials.map(({ initial, ...trial }) => trial),
};
const file = "fixtures/checkpoint-4/review.js";
const content = `window.ksReview = ${JSON.stringify(data, null, 2)};\n`;
if (process.argv.includes("--record")) writeFileSync(file, content);
assert.equal(digestBytes(readFileSync(file, "utf8").replaceAll("\r\n", "\n")), digestBytes(content));
console.log(
  "Checkpoint 4 • both domains, six matching chat/stage profiles, six capability refusals. No writes.",
  digestBytes(content),
);
