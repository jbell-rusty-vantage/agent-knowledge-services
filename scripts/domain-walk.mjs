import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { directoryFor, request } from "../packages/knowledge-db/src/schema-workspace/directory.mjs";
import { select, hash, size } from "../packages/knowledge-db/src/schema-workspace/selection.mjs";
import { labGrant, preview, digest } from "./schema-lab.mjs";
import { fixture } from "./schema-directory.mjs";
import { reopen } from "./domain-store.mjs";

// A read-only projection of selected declarations. No assertion of installed graph support.
function graphDirectory(binding) {
  const sdl = readFileSync(
    "../../biotech/biotech-knowledge-services/schema/pinned/release/sdl/assembled.graphql",
    "utf8",
  ).replaceAll("\r\n", "\n");
  assert.equal(hash(sdl), binding.sdlLF);
  assert.equal(binding.releaseDigest, "sha256:126973f3f89d765e9acd125d978cd9d69fe5328fe8b957af60866fcab6d330e3");
  const head = binding.releaseDigest;
  const scope = {
    application: "biotech",
    tenant: "A",
    profile: "comparison@1",
    binding: "sdl-lab@1",
    release: binding.version,
    head,
    slicer: "research",
    purpose: "read",
    task: "compare@1",
    ceiling: 3000,
  };
  const declarations = [
    [
      "label",
      "Label and compound",
      ["label", "composition", "compound", "ingredient"],
      "Preserve pack, serving, ingredient identity and amount basis.",
      {
        LabelVersion: ["uid", "labelVersionCode", "contentDigest", "servingSizeValue", "servingSizeUnit", "components"],
        ComponentLineProperties: ["amount", "unitCode", "amountReferent", "massBasis", "amountBasis"],
        IngredientMaterial: ["uid", "materialKind", "formDescriptor", "substances"],
        ChemicalSubstance: ["uid", "name", "substanceClass"],
      },
    ],
    [
      "trial",
      "Trial and intervention",
      ["trial", "arm", "intervention", "outcome"],
      "Separate the administered material, comparator, endpoint and subgroup.",
      {
        Study: ["uid", "studyKind", "arms", "outcomes"],
        StudyArm: ["uid", "armKey", "components"],
        InterventionComponent: [
          "materialTextVerbatim",
          "quantity",
          "unitCode",
          "massBasis",
          "quantityBasis",
          "dosageForm",
          "administers",
        ],
        StudyResult: ["analysisPopulation", "subgroupLabel", "comparatorArmKey", "outcome"],
      },
    ],
  ];
  const bundles = declarations.map(([id, title, keywords, summary, types]) => {
    const card = { id: `feature:${id}`, title, keywords, summary, text: `${summary} Read only.` };
    const pages = Object.entries(types).map(([name, keys]) => {
      const start = sdl.indexOf(`type ${name} `);
      assert.ok(start >= 0);
      const lines = sdl.slice(start, sdl.indexOf("\n}", start)).split("\n");
      const fields = keys.map((key) => {
        const line = lines.find((line) => line.startsWith(`  ${key}: `));
        assert.ok(line, `${name}.${key}`);
        return { name: key, type: line.trim().split(" ")[1] };
      });
      const kind = name === "ComponentLineProperties" ? "relationship_type" : "node_type";
      return {
        id: `${kind}:${name}`,
        kind,
        title: name,
        summary,
        fields,
        text: `${name}(${fields.map((f) => `${f.name}: ${f.type}`).join(", ")})`,
      };
    });
    return { id, card, pages: [card, ...pages] };
  });
  const resolve = (name) => bundles.find((b) => name === `research/${b.id}`).pages;
  return directoryFor({
    scope,
    head,
    grant: { ...scope, read: true, scopes: ["research"] },
    descriptions: {
      head,
      areas: [{ id: "comparison", description: "Product edition and study" }],
      features: bundles.map((b) => ({
        id: b.card.id,
        head,
        area: "comparison",
        purposes: {},
        required: [],
        avoid: "No clinical inference or product recommendation.",
      })),
    },
    project: (name) => ({ pages: name === "research" ? bundles.map((b) => b.card) : resolve(name) }),
    read: (_, name) => {
      const text = resolve(name)
        .map((p) => p.text)
        .join("\n");
      return { text, sliceHash: hash(text), schemaHead: head, tokenCeiling: 1000 };
    },
  });
}
function explicit(directory, q, choices, retry) {
  let input = request(directory, {
    mission: q.domain,
    stage: "compare",
    question: q.question,
    query: q.text,
    budget: 2400,
  });
  let search = select(directory, "schema.search", input);
  const initial = search;
  if (!search.items.length && retry) {
    input = { ...input, query: retry };
    search = select(directory, "schema.search", input);
  }
  for (const id of choices) assert.ok(search.items.some((i) => i.id === id));
  const expanded = select(directory, "schema.slice", { ...input, ids: choices, resume: search.inputDigest });
  assert.ok(size(search) + size(expanded) <= input.budget);
  return { initialQuery: q.text, initialMatches: initial.items.length, selectedQuery: input.query, search, expanded };
}
export function walk(store, sources, cases, results, bindings) {
  const get = (id) => cases.find((c) => c.id === id);
  const read = (id, profile, ref) => {
    const result = results.find((r) => r.profile === profile && r.id === id && r.kinds.length === 1);
    const hit = result.packet.ranked.find((r) => r.source === ref);
    if (!hit) throw Error("PASSAGE_MISSING");
    const row = store.records.find((r) => r.id === hit.projection);
    return {
      ref,
      question: get(id).question,
      packet: result.digest,
      loc: row.locators[0],
      capture: row.captureDigest,
      quote: reopen(sources, row, get(id)),
    };
  };
  const ai = explicit(fixture("producer"), get("quota-after"), ["feature:dated-fact"], "API rate limit history");
  const history = read("quota-after", "named", "quota-may");
  const limit = Number(/to (\d+) requests per minute per project/.exec(history.quote)[1]);
  const key = history.loc;
  const proposal = {
    proposalId: "orbital-may",
    subjectRef: "orbital-standard",
    kind: "fact.assert_state",
    streamKind: "offering_limit",
    scopeKey: "requests_per_minute|",
    amount: limit,
    unit: "rpm",
    payload: { limit_name: "requests_per_minute" },
    worldInterval: { from: "2026-05-01T00:00:00Z" },
    temporalBasis: "explicit",
    belief: "disputed",
    evidence: [
      {
        runId: "domain-lab",
        claimId: "quota-may",
        locatorRef: digest({
          source: history.ref,
          digest: history.capture,
          start: key.startOffset,
          end: key.endOffset,
        }),
      },
    ],
  };
  const entity = { entity_id: "00000000-0000-4000-8000-000000000121", kind: "model_offering" };
  const source = sources.find((d) => d.id === history.ref);
  const plan = preview(
    labGrant,
    ai.expanded.slices[0],
    [entity],
    proposal,
    {
      id: history.ref,
      text: source.capture,
      span: { start: key.startOffset, end: key.endOffset, quoteDigest: key.quoteDigest },
    },
    [
      { at: "2026-05-02", k: 1, rpm: 60 },
      { at: "2026-05-02", k: 2, rpm: 120 },
    ],
  );
  assert.equal(plan.writes, 0);
  assert.throws(
    () =>
      preview(
        labGrant,
        ai.expanded.slices[0],
        [entity],
        proposal,
        {
          id: history.ref,
          text: source.capture,
          span: { start: key.startOffset + 1, end: key.endOffset, quoteDigest: key.quoteDigest },
        },
        [],
      ),
    /LOCATOR_REQUIRED/,
  );
  const schedule = (shares, clientRetries) => {
    if (clientRetries !== 0) throw Error("NESTED_RETRY");
    if (shares.reduce((a, b) => a + b, 0) > plan.proposal.amount) throw Error("SHARED_QUOTA_EXCEEDED");
    return shares;
  };
  const retry = read("lookup-workflow", "relationship", "sdk-retry");
  assert.match(retry.quote, /max_retries=0/);
  const runbook = read("lookup-workflow", "relationship", "runbook");
  assert.match(runbook.quote, /receipt before dispatching/);
  assert.throws(() => schedule([120, 120], 0), /SHARED_QUOTA_EXCEEDED/);
  assert.throws(() => schedule([60, 60], 2), /NESTED_RETRY/);
  const bio = explicit(graphDirectory(bindings.biotech), get("label-trial"), ["feature:label", "feature:trial"]);
  const label = read("label-trial", "text", "label-v2"),
    intervention = read("label-trial", "text", "intervention");
  const seller = read("label-trial", "text", "listing");
  const parse = (r, pattern) => {
    const m = pattern.exec(r.quote);
    if (!m) throw Error("UNRESOLVED_COMPOSITION");
    return { amount: Number(m[1]), unit: "mg", material: m[2], form: m[3] };
  };
  const product = parse(label, /Magnesium (\d+) mg per serving from magnesium (\w+)\. .*elemental magnesium/);
  product.form = /Serving size 2 (capsules)/.exec(label.quote)[1];
  const studied = parse(intervention, /supplied (\d+) mg elemental magnesium as magnesium (\w+) in a (\w+)/);
  assert.equal(product.amount, studied.amount);
  const compare = (a, b) => {
    if (a.material !== b.material || a.form !== b.form || a.amount !== b.amount || a.unit !== b.unit)
      throw Error("FORMULATION_MISMATCH");
    return "composition check only";
  };
  assert.throws(() => compare(product, studied), /FORMULATION_MISMATCH/);
  const gap = results.find((r) => r.id === "trial-gap" && r.profile === "text" && r.kinds.length === 1);
  const supported = gap.packet.ranked.some((hit) => {
    const quote = reopen(
      sources,
      store.records.find((r) => r.id === hit.projection),
      get("trial-gap"),
    );
    return /pediatric/i.test(quote) && /fracture/i.test(quote);
  });
  assert.equal(supported, false);
  return {
    scope: "Scripted checks only. No clinical conclusion or admission.",
    ai: {
      ...ai,
      plan,
      history,
      retry,
      runbook,
      model: read("model-pin", "text", "sdk-pin"),
      shares: schedule([60, 60], 0),
      refusals: ["SHARED_QUOTA_EXCEEDED", "NESTED_RETRY"],
    },
    bio: {
      ...bio,
      label,
      intervention,
      seller,
      material: read("substance", "relationship", "material"),
      compound: read("substance", "relationship", "compound"),
      product,
      studied,
      refusal: "FORMULATION_MISMATCH",
      pediatricGap: { packet: gap.digest, candidates: gap.packet.ranked.length, disposition: "withhold" },
    },
  };
}
