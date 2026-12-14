// Offline schema navigation only. No source records, answer labels or credentialed operations.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fixture } from "./schema-directory.mjs";
import { inventory } from "./domain-inventory.mjs";
import { strategies, trial } from "./selection-trials.mjs";
import { directoryFor } from "../packages/knowledge-db/src/schema-workspace/directory.mjs";
import { hash, size } from "../packages/knowledge-db/src/schema-workspace/selection.mjs";

// The inventory checks names in the pinned SDL. This small vocabulary is a read-only
// test projection. No type, relationship name or selection is evidence of a stored fact.
function graph(binding) {
  const head = binding.releaseDigest;
  const scope = {
    tenant: "A",
    application: "biotech",
    task: "reader@1",
    profile: "graph-name-inventory@1",
    binding: "graph-name-inventory@1",
    release: binding.version,
    head,
    slicer: "research",
    purpose: "read",
    ceiling: 2400,
  };
  const groups = [
    [
      "package",
      "retail",
      "Product variant package label listing",
      ["Product", "ProductVariant", "Package", "LabelVersion", "MerchantListing"],
      ["HAS_VARIANT", "HAS_PACKAGE", "HAS_LABEL_VERSION"],
    ],
    [
      "material",
      "retail",
      "Ingredient material substance compound",
      ["IngredientMaterial", "ChemicalSubstance"],
      ["DECLARES_COMPONENT", "REALIZES_SUBSTANCE"],
    ],
    [
      "assignment",
      "trial",
      "Study trial arm intervention assignment",
      ["Study", "StudyArm", "InterventionComponent"],
      ["HAS_ARM", "HAS_COMPONENT", "ADMINISTERS"],
    ],
    ["result", "trial", "Study result outcome endpoint", ["OutcomeDefinition", "StudyResult"], ["RESULT_FOR_ARM"]],
  ];
  const features = [];
  const sections = new Map();
  for (const [id, area, title, nodes, edges] of groups) {
    const pages = [{ id: `feature:${id}`, title, summary: title, text: title, keywords: title.split(" ") }];
    const add = (name, relation) => {
      assert.ok((relation ? binding.relations : binding.types).includes(name));
      const kind = relation ? "relationship_type" : "node_type";
      pages.push({ id: `${kind}:${name}`, kind, title: name, summary: name, text: name });
    };
    for (const name of nodes) add(name, false);
    for (const name of edges) add(name, true);
    sections.set(`research/${id}`, pages);
    features.push({
      id: pages[0].id,
      head,
      area,
      avoid: "Names only",
      purposes: {},
      required: pages.slice(1).map((p) => p.id),
    });
  }
  return directoryFor({
    scope,
    head,
    grant: { ...scope, scopes: ["research"], read: true },
    project: (handle) => ({
      pages: handle === "research" ? [...sections.values()].map((p) => p[0]) : sections.get(handle),
    }),
    read: (_, handle) => {
      const text = sections
        .get(handle)
        .map((p) => p.text)
        .join("\n");
      return { text, schemaHead: head, sliceHash: hash(text), tokenCeiling: 2400 };
    },
    descriptions: {
      head,
      features,
      areas: [
        { id: "retail", description: "Retail products" },
        { id: "trial", description: "Trial evidence" },
      ],
    },
  });
}

const { bindings } = inventory();
const directories = { "ai-engineer": fixture("reader"), biotech: graph(bindings.biotech) };
assert.equal(directories["ai-engineer"].scope.head, bindings["ai-engineer"].head);
const { cases } = JSON.parse(readFileSync("fixtures/domain-retrieval/cases.json"));
assert.equal(cases.length, 28);

async function exercise() {
  const rows = [];
  for (const q of cases) {
    const directory = directories[q.domain];
    for (const strategy of strategies) {
      if (directory.scope.tenant !== q.tenant) {
        rows.push({ id: q.id, strategy, stop: "FORBIDDEN", lookups: 0, expanded: [] });
        continue;
      }
      const task = {
        id: q.id,
        mission: q.domain,
        stage: "inspect",
        question: q.question,
        role: "reader",
        condition: "normal",
        query: q.text,
        budget: 2400,
        head: directory.scope.head,
      };
      const { trace, slices } = await trial(task, strategy, directory);
      for (const s of slices) {
        assert.equal(hash(s.text), s.sliceHash);
        assert.equal(s.schemaHead, task.head);
      }
      assert.equal(slices.length, trace.expanded.length);
      assert.ok(trace.stop || trace.receipt);
      rows.push({ ...trace, questionHash: hash(q), estimatedSliceTokens: size(slices) });
    }
  }
  return rows;
}

const rows = await exercise();
assert.deepEqual(await exercise(), rows);
const slices = {};
const inventories = {};
for (const [name, dir] of Object.entries(directories)) {
  inventories[name] = { catalog: dir.catalog, head: dir.scope.head, features: dir.features.map((f) => f.id) };
  for (const f of dir.features) slices[f.slice.sliceHash] = f.slice.text;
}
process.stdout.write(
  `${JSON.stringify({
    version: "domain-selection@1",
    mode: "offline fixture with lexical doubles",
    repeat: 2,
    digest: hash(rows),
    inventories,
    slices,
    rows,
  })}\n`,
);
