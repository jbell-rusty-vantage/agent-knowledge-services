import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { schemaCandidate } from "../apps/mcp/src/tests/schema-candidate.ts";
import { connectInProcess } from "../apps/mcp/src/tests/in-process-client.ts";
import { ObligationSchema } from "../packages/research-core/src/records/task.ts";
import { schemaHash, schemaWorkspace } from "../packages/knowledge-db/src/schema-workspace/slicer.ts";
import {
  candidate,
  cli,
  digest,
  lab,
  labGrant,
  load,
  preview,
  profile,
  reader,
  schema,
  tokens,
} from "./schema-lab.mjs";
const folder = "fixtures/checkpoint-2/";
const record = (path, data) => {
  const bytes = typeof data === "string" ? data : `${JSON.stringify(data, null, 2)}\n`;
  if (process.argv.includes("--write")) {
    mkdirSync(path.slice(0, path.lastIndexOf("/")), { recursive: true });
    writeFileSync(path, bytes);
  }
  assert.equal(schemaHash(readFileSync(path, "utf8").replaceAll("\r\n", "\n")), schemaHash(bytes), `${path} drift`);
};
const catalog = candidate();
record("packages/contracts/versions/1.1.0.json", catalog);
const notes = load("fixtures/operation-baseline/sdk.json");
const [prior, release, summary] = notes;
const { application, schemaHead } = profile;
const fail = (fn, code) => assert.throws(fn, (e) => e.code === code || e.message === code);
const all = { ...labGrant, scopes: schema.names };
const matrix = schema.names.map((slicer) => {
  const slice = lab(() => all)("schema.slice", { application, slicer });
  const { pages, slicer: s } = schema.project(slicer, all);
  assert.ok(slice.tokens <= slice.tokenCeiling);
  assert.equal(tokens(slice.text), slice.tokens);
  assert.doesNotMatch(slice.text, /\b(?:auth|mission_control\w*|access)\.|undefined/);
  return {
    slicer,
    kind: s.kind,
    tokens: slice.tokens,
    ceiling: s.tokenCeiling,
    hash: slice.sliceHash,
    definition: slice.slicerHash,
    stubs: slice.stubs.length,
    features: pages.filter((p) => p.keywords).map((p) => JSON.parse(p.text)),
    writeList: s.writeList,
    namedReads: pages.filter((p) => p.kind === "query").map((p) => p.title),
  };
});
assert.equal(matrix.filter((m) => m.kind === "scope").length, 9);
assert.equal(matrix.length, 15);
const failures = [];
function refuses(fn, code, reason) {
  fail(fn, code);
  failures.push({ reason, code });
}
async function walk(role, grant) {
  const prompt = grant.preview ? release.text : "What was known about the SDK rate limit on May 2?";
  let current = grant;
  let head = schemaHead;
  const dispatch = lab(
    () => current,
    () => head,
  );
  const connection = await connectInProcess(schemaCandidate(() => current.read, dispatch));
  const { client } = connection;
  const slicer = grant.scopes[0];
  const lookup = async (operation, input) => {
    const receipt = await client.callTool({ name: "knowledge_inspect", arguments: { operation, input } });
    const text = receipt.content[0].text;
    if (receipt.isError) throw Error(text);
    return JSON.parse(text);
  };
  try {
    const initial = {
      prompt,
      application,
      slicer,
      instructions: "Identify where this belongs and how to verify it. No self-approval.",
      tools: (await client.listTools()).tools,
    };
    assert.ok(tokens(initial) <= 1500);
    const first = await lookup("schema.search", { application, slicer, query: prompt });
    assert.deepEqual(first, cli(dispatch, ["schema", "search", prompt], slicer));
    assert.equal(first.items[0].id, "feature:dated-fact");
    const route = first.items[0].summary.split("Next schema.slice ")[1];
    const input = { application, slicer: route, expectedSchemaHead: first.schemaHead };
    const second = await lookup("schema.slice", input);
    assert.deepEqual(second, cli(dispatch, ["schema", "slice", route], slicer));
    assert.match(second.text, /entity.at\(entity_id:uuid, at:timestamptz, k\?:bigint\)/);
    assert.equal(second.text.includes("temporal.assert_state"), grant.preview);
    assert.equal(second.text.includes("fact.assert_state"), grant.preview);
    assert.equal(second.sliceHash, schemaHash(second.text));
    const card = dispatch("schema.get", { application, slicer, id: first.items[0].id });
    assert.ok(tokens(card.text) <= 800);
    assert.equal(card.text, second.text.split("\n")[2]);
    const index = schema
      .project(slicer, grant)
      .pages.filter((p) => p.keywords)
      .map((p) => ({ id: p.id, title: p.title, summary: p.summary }));
    assert.ok(tokens(index) <= 1500);
    record(`${folder + role}/index.json`, index);
    const fileRoute = load(`${folder + role}/index.json`)
      .find((p) => p.title.toLowerCase().includes("limit"))
      .summary.split("Next schema.slice ")[1];
    assert.equal(fileRoute, route);
    // The static workspace must have a real destination for every advertised child.
    for (const item of index) {
      const child = item.summary.split("Next schema.slice ")[1];
      assert.match(child, /^[a-z-]+\/[a-z-]+$/);
      const page = dispatch("schema.slice", { ...input, slicer: child });
      if (child === fileRoute) assert.deepEqual(page, second);
      record(`${folder + role}/${child}.md`, page.text);
      assert.equal(schemaHash(readFileSync(`${folder + role}/${child}.md`)), page.sliceHash);
      let captured;
      const files = schemaWorkspace({
        ...schema,
        grant: () => current,
        head: () => head,
        put: (bytes, authority) => {
          assert.equal(authority, grant);
          captured = bytes;
          return schemaHash(bytes).slice(7);
        },
      });
      const ref = files("schema.slice", { ...input, slicer: child, format: "files" });
      assert.equal(ref.text, undefined);
      assert.equal(ref.artifact.hash, page.sliceHash);
      assert.equal(ref.artifact.bytes, captured.length);
      assert.equal(captured.toString("utf8"), page.text);
    }
    const budget = {
      initial: tokens(initial),
      fileIndex: tokens(index),
      search: tokens(first),
      card: tokens(card.text),
      slice: second.tokens,
      reply: tokens(second),
    };
    assert.ok(budget.search <= 800);
    head = "changed";
    await assert.rejects(lookup("schema.slice", input), /HEAD_MISMATCH/);
    for (const [id, args] of [
      ["schema.search", { query: prompt }],
      ["schema.get", { id: card.id }],
    ])
      fail(() => dispatch(id, { application, slicer, ...args }), "HEAD_MISMATCH");
    head = schemaHead;
    current = { ...grant, read: false };
    assert.deepEqual((await client.listTools()).tools, []);
    await assert.rejects(lookup("schema.slice", input), /FORBIDDEN/);
    return { initial, first, second, budget, refusals: ["HEAD_MISMATCH", "FORBIDDEN after revocation"] };
  } finally {
    await connection.close();
  }
}
const producer = await walk("producer", labGrant);
const independent = await walk("reader", reader);
const read = lab(() => reader);
const route = { application, slicer: "research" };
refuses(() => read("schema.slice", { ...route, slicer: "unmapped" }), "SLICER_UNKNOWN", "unknown scope");
refuses(() => read("schema.slice", { ...route, slicer: "ingestion" }), "FORBIDDEN", "reader escalates");
refuses(() => read("schema.get", { ...route, id: "rel:auth.users" }), "SLICE_OUTSIDE", "foreign owner");
refuses(() => read("schema.get", { ...route, id: "rel:learning.learner" }), "SLICE_OUTSIDE", "unlisted object");
refuses(
  () => read("schema.get", { ...route, id: "fn:temporal.assert_state" }),
  "SLICE_OUTSIDE",
  "unauthorized function",
);
refuses(() => read("schema.slice", { ...route, expectedSchemaHead: "old" }), "HEAD_MISMATCH", "stale caller");
refuses(() => read("schema.slice", { ...route, preview: true }), "INVALID_CONTRACT", "grant injection");
refuses(() => read("schema.slice", { ...route, format: "files" }), "CAPABILITY_NOT_ADMITTED", "no custody");
const narrow = schemaWorkspace({
  grant: () => reader,
  head: () => schemaHead,
  project: (name, g) => {
    const data = schema.project(name, g);
    data.slicer.tokenCeiling = 1000;
    return data;
  },
});
refuses(() => narrow("schema.slice", route), "SLICE_OVER_CEILING", "no truncation");
refuses(() => narrow("schema.slice", { ...route, expectedSchemaHead: "old" }), "HEAD_MISMATCH", "head first");
const { write } = JSON.parse(producer.second.text.split("\n")[2]);
const resolve = {
  name: "entity.resolve",
  params: { text: "SDK" },
  fixtureRows: [{ entity_id: "00000000-0000-4000-8000-000000000042", kind: "compute_offering", display_name: "SDK" }],
};
const locator = (n) => ({ source: n.id, digest: schemaHash(n.text), start: 0, end: Buffer.byteLength(n.text) });
const proposal = {
  proposalId: "limit-v2",
  subjectRef: "sdk",
  kind: write.intent,
  streamKind: write.stream,
  scopeKey: "requests_per_minute|",
  amount: 40,
  unit: "rpm",
  payload: { limit_name: "requests_per_minute" },
  worldInterval: { from: "2026-05-01T00:00:00Z" },
  temporalBasis: "explicit",
  belief: "disputed",
  evidence: [{ runId: "lab", claimId: "sdk-limit-v2", locatorRef: digest(locator(release)) }],
};
const expectations = [
  { at: "2026-05-02", k: 1, rpm: 20 },
  { at: "2026-05-02", k: 2, rpm: 40 },
  { at: "2026-05-04", k: 2, rpm: 40 },
];
const plan = (g = labGrant, p = proposal, rows = resolve.fixtureRows) =>
  preview(g, producer.second, rows, p, release, expectations);
const example = plan();
assert.deepEqual(plan(), example);
assert.equal(example.writes, 0);
refuses(() => plan(reader), "FORBIDDEN", "no preview");
refuses(() => plan(labGrant, { ...proposal, evidence: [] }), "LOCATOR_REQUIRED", "missing span");
refuses(() => plan(labGrant, { ...proposal, tenant_id: "B" }), "FIELD_OUTSIDE", "tenant field");
refuses(() => plan(labGrant, proposal, []), "ENTITY_UNRESOLVED", "no identity");
refuses(
  () => plan(labGrant, proposal, [{ ...resolve.fixtureRows[0], kind: "library" }]),
  "ENTITY_UNRESOLVED",
  "library is not an offering",
);
const noPreview = { ...labGrant, preview: false };
const after = lab(() => noPreview)("schema.slice", { application, slicer: producer.second.slicer });
assert.doesNotMatch(after.text, /assert_state/);
const diff = {
  preset: load("fixtures/checkpoint-0/effective-jobs.json").version,
  before: labGrant,
  after: noPreview,
  removed: [write.intent, write.fn, ...write.fields],
  retained: JSON.parse(after.text.split("\n")[2]).reads,
  hashes: [producer.second.sliceHash, after.sliceHash],
  tokens: [producer.second.tokens, after.tokens],
};
const research = {
  obligation: ObligationSchema.parse({
    id: "sdk-limit",
    description: "What changed, and what could a reader know on May 2 and May 4?",
    weight: 10000,
    required: true,
  }),
  scope: { tenant: "A", application },
  accept:
    "Unique offering, dated primary passage, valid time and known sequence. Revisit on correction or a contrary primary note.",
  evidence: [prior, release, summary].map((n) => ({
    locator: locator(n),
    text: n.text,
    effective: n.effective,
    learned: n.learned,
    role: n === summary ? "contrary" : "primary",
  })),
  proposal: {
    author: "producer",
    basis: "Prefer the dated original over a secondary summary. Preserve both.",
    disposition: "awaiting independent assessment",
  },
  gap: {
    question: "sdk-enterprise",
    parent: "sdk-limit",
    missing: "Explicit applicability to enterprise accounts",
    where: "Proposed scoped question / encounter ledger (U34), linked to this task obligation",
    action: "Withhold enterprise claim. A missing plan is not a negative finding.",
    status: "open, no durable write",
  },
  pending: ["U34 encounter and resume", "E02 evidence bundle", "U36 assessment tooling", "U38 independent reuse"],
};
const report = {
  candidate: catalog.registryHash,
  profile: schema.profileHash,
  producer,
  independent,
  diff,
  resolve,
  example,
  research,
  failures,
  matrix,
};
record(`${folder}navigation.json`, report);
console.log(
  "Two MCP reads, CLI and files. 9 scopes + 6 lenses.",
  producer.budget,
  independent.budget,
  failures.length,
  "negative checks. Preview",
  example.previewDigest,
);
