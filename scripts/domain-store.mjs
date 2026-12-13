// Offline evaluation adapter. The search implementation and embedding adapter are shared KS code.
import { deterministicUuid, sha256Digest } from "@aiengineer/knowledge-core";
import { SourceLocatorSchema } from "@aiengineer/knowledge-contracts";
import { retrieve } from "../packages/retrieval/src/search/retrieve.ts";
import { DeterministicFakeEmbeddingAdapter } from "../packages/retrieval/src/embeddings/fake.ts";
import { vectorDigest } from "../packages/retrieval/src/embeddings/vectors.ts";
import { ftsScore, tokenize } from "../packages/retrieval/src/search/lexical/index.ts";
export const digest = (value) => sha256Digest(typeof value === "string" ? value : JSON.stringify(value));
const pin = {
  model: "fixture-hash@1",
  provider: "deterministic-fake",
  space: "domain-passages@1",
  dimensions: 64,
  index: "memory-cosine@1",
  similarity: "cosine",
};
const adapter = new DeterministicFakeEmbeddingAdapter(pin.dimensions);
export const metrics = { calls: 0 };
async function embed(text) {
  metrics.calls++;
  const result = await adapter.embedOne({
    modelSlug: pin.model,
    expectedDimensions: pin.dimensions,
    vectorSpaceVersionId: pin.space,
    input: { text, projectionId: digest(text) },
    idempotencyKey: digest([pin, text]),
  });
  const { inputDigest, outputDigest, embedding } = result.item;
  if (
    result.observedProviderRoute !== pin.provider ||
    inputDigest !== digest(text) ||
    outputDigest !== vectorDigest(embedding)
  )
    throw Error("EMBEDDING_DRIFT");
  return {
    vector: embedding,
    receipt: { model: result.modelDigest, route: result.observedProviderRoute, inputDigest, outputDigest },
  };
}
const sourceId = (d) =>
  deterministicUuid("domain-capture@1", JSON.stringify([d.domain, d.tenant, d.id, digest(d.capture)]));
function locator(d) {
  const bytes = Buffer.from(d.capture),
    quote = Buffer.from(d.quote);
  const start = bytes.indexOf(quote);
  if (!quote.length || start < 0 || bytes.lastIndexOf(quote) !== start) throw Error("LOCATOR_INVALID");
  return SourceLocatorSchema.parse({
    representationId: sourceId(d),
    sectionPath: [d.title],
    startOffset: start,
    endOffset: start + quote.length,
    quoteDigest: digest(d.quote),
  });
}
const published = (d) => d.published === true && !d.revoked;
const eligible = (d, q) =>
  published(d) &&
  d.tenant === q.tenant &&
  d.domain === q.domain &&
  d.partition === q.partition &&
  d.effective <= q.at &&
  d.learned <= q.known;
export function reopen(docs, row, q) {
  const doc = docs.find((d) => d.id === row.sourceId);
  if (
    !doc ||
    !eligible(doc, q) ||
    digest(doc.capture) !== row.captureDigest ||
    doc.subject !== row.fields.subject ||
    doc.learned !== row.fields.learned ||
    doc.effective !== row.fields.effective
  )
    throw Error("RAW_PARTNER_UNAVAILABLE");
  const loc = row.locators[0];
  const passage = Buffer.from(doc.capture).subarray(loc.startOffset, loc.endOffset).toString();
  if (digest(loc) !== digest(locator(doc)) || digest(passage) !== loc.quoteDigest) throw Error("LOCATOR_INVALID");
  return passage;
}
export async function buildStore(docs, bindings) {
  const records = [],
    edges = [];
  if (new Set(docs.map((d) => d.id)).size !== docs.length || new Set(docs.map((d) => d.capture)).size !== docs.length)
    throw Error("DUPLICATE_SOURCE");
  for (const d of docs.filter(published)) {
    if (!bindings[d.domain]) throw Error("UNBOUND");
    const loc = locator(d);
    for (const [kind, text, method] of [
      ["raw", d.quote, "verbatim@1"],
      ["context", `${d.title}\n${d.quote}`, "prepend-heading@1"],
      ["authored", d.authored, "fixture-author@1"],
    ]) {
      const captureDigest = digest(d.capture);
      const lineage = {
        kind,
        method,
        captureDigest,
        location: loc,
        representation: digest(text),
        tenant: d.tenant,
        domain: d.domain,
        partition: d.partition,
      };
      const projectionId = digest(lineage);
      const approval = digest({ projectionId, pin, mode: "scripted-only", binding: bindings[d.domain] });
      const { vector, receipt } = await embed(text);
      records.push({
        id: `${d.id}/${kind}`,
        sourceId: d.id,
        tenantId: d.tenant,
        projectionId,
        projectionVersionId: method,
        kind,
        text,
        captureDigest,
        approval,
        receipt,
        vector,
        space: "source_native_sections",
        targetKind: d.type,
        targetSchemaVersion: bindings[d.domain].version,
        identifiers: [d.ref],
        fields: {
          domain: d.domain,
          partition: d.partition,
          subject: d.subject,
          learned: d.learned,
          effective: d.effective,
          visibility: "fixture",
        },
        locators: [loc],
        authority: "exploratory",
        assurance: "low",
        freshnessAt: d.learned,
        promoted: true,
        lifecycle: "active",
      });
    }
    for (const [kind, target] of d.links ?? []) {
      const partner = docs.find((x) => x.id === target);
      if (
        !partner ||
        !published(partner) ||
        partner.domain !== d.domain ||
        partner.partition !== d.partition ||
        partner.tenant !== d.tenant
      )
        throw Error("EDGE_OUTSIDE");
      edges.push({
        fromId: `${d.id}/raw`,
        toId: `${target}/raw`,
        kind,
        verified: true,
        rationale: "scripted adjacency only",
        provenance: [digest(d.capture), digest(partner.capture)],
        locatorDigest: loc.quoteDigest,
      });
    }
  }
  const ingestion = {
    version: "domain-ingestion@1",
    bindings,
    pin,
    approvalMode: "fixture only",
    edges,
    sourceSet: digest(docs),
    members: records.map(({ vector, ...member }) => member),
  };
  const index = { ...pin, ready: true, population: records.length, head: digest(ingestion) };
  return { records, edges, ingestion, index };
}
export function health(store) {
  if (!store.index.ready || store.index.population !== store.records.length || !store.records.length)
    return "INDEX_UNAVAILABLE";
  if (Object.keys(pin).some((k) => store.index[k] !== pin[k])) return "INCOMPATIBLE_SPACE";
  const raw = new Set(store.records.filter((r) => r.kind === "raw").map((r) => r.sourceId));
  if (
    store.records.some(
      (r) =>
        !raw.has(r.sourceId) ||
        !r.locators[0]?.quoteDigest ||
        !r.approval ||
        r.targetSchemaVersion !== store.ingestion.bindings[r.fields.domain]?.version,
    )
  )
    return "INDEX_DRIFT";
  if (
    store.records.some(
      (r) =>
        !r.receipt ||
        r.vector?.length !== pin.dimensions ||
        r.receipt.inputDigest !== digest(r.text) ||
        r.receipt.outputDigest !== vectorDigest(r.vector),
    )
  )
    return "INDEX_DRIFT";
  if (
    store.index.head !== digest(store.ingestion) ||
    digest(store.records.map(({ vector, ...row }) => row)) !== digest(store.ingestion.members)
  )
    return "INDEX_DRIFT";
  return null;
}
const policy = {
  admittedSpaces: ["source_native_sections"],
  allowedFilterFields: ["domain", "partition", "effective", "learned"],
  allowedVisibilities: ["fixture"],
  maxCandidateK: 64,
  maxFinalK: 10,
  maxGraphDepth: 1,
  maxGraphNodes: 32,
  rrfK: 10,
  maxPerSource: 1,
  contextRadius: 0,
  minimumCoverage: 0,
  minimumEvidenceScore: 0,
  minimumEvidenceTerms: 2,
};
const reranker = {
  version: "token-overlap@1",
  async rerank(query, records) {
    return records
      .map((r) => ({ recordId: r.id, score: ftsScore(r.text, tokenize(query)) }))
      .sort((a, b) => b.score - a.score || a.recordId.localeCompare(b.recordId));
  },
};
export const profiles = [
  ["named", []],
  ["exact", ["exact"]],
  ["text", ["fts"]],
  ["lexical", ["exact", "fts", "trigram"]],
  ["weighted", ["exact", "fts", "trigram"], { exact: 3, fts: 2 }],
  ["vector", ["semantic"]],
  ["hybrid", ["exact", "fts", "semantic"]],
  ["reranked", ["exact", "fts", "semantic", "rerank"], { rerank: 2 }],
  ["relationship", ["exact", "graph"]],
].map(([name, channels, weights = {}]) => ({ name, channels, weights }));
export const variants = [["raw"], ["raw", "context"], ["raw", "authored"], ["raw", "context", "authored"]];
export async function runQuery(store, docs, q, requested, kinds, allowFallback = false) {
  const problem = requested.channels.includes("semantic") ? health(store) : null;
  if (problem && !allowFallback) throw Error(problem);
  const profile = problem ? profiles.find((p) => p.name === "text") : requested;
  const use = (name) => profile.channels.includes(name);
  const scoped = store.records.filter(
    (r) =>
      kinds.includes(r.kind) &&
      r.tenantId === q.tenant &&
      r.fields.domain === q.domain &&
      r.fields.partition === q.partition &&
      r.fields.learned <= q.known &&
      r.fields.effective <= q.at,
  );
  const permitted = new Set(scoped.map((r) => r.id));
  const edges = store.edges.filter((e) => permitted.has(e.fromId) && permitted.has(e.toId));
  const stages = Object.fromEntries(
    ["exact", "fts", "trigram", "semantic", "graph", "rerank"].map((name) => [name, use(name)]),
  );
  const query = use("semantic") && scoped.length ? await embed(q.text) : null;
  const decision = {
    id: "source-lab@1",
    ...policy,
    allowedGraphEdges: [...new Set(edges.map((e) => e.kind))],
    channelWeights: profile.weights,
  };
  const settings = {
    question: q,
    requested: requested.name,
    actual: profile.name,
    problem,
    allowFallback,
    kinds,
    stages,
    policy: decision,
    index: store.index,
    reranker: use("rerank") ? reranker.version : null,
    queryReceipt: query?.receipt ?? null,
  };
  const runId = digest(settings);
  let members = [],
    abstain = null,
    rawPacket = null;
  if (profile.name === "named") {
    // Fixture history only. Never interpret caller SQL or claim an installed named reader.
    const allowed = store.ingestion.bindings[q.domain]?.historySubjects ?? [];
    if (!q.named || !allowed.includes(q.named)) return { unsupported: "NO_NAMED_CONTRACT", runId };
    members = scoped
      .filter(
        (r) =>
          r.kind === "raw" &&
          r.fields.subject === q.named &&
          r.targetKind === store.ingestion.bindings[q.domain].historyType,
      )
      .sort((a, b) => b.fields.effective.localeCompare(a.fields.effective))
      .slice(0, 10)
      .map((r, i) => ({
        recordId: r.id,
        finalRank: i + 1,
        contributions: [{ channel: "named", rank: i + 1, rawScore: null }],
      }));
    if (!members.length) abstain = "no scoped history";
  } else {
    const packet = await retrieve(q.text, {
      tenantId: q.tenant,
      records: scoped,
      policy: decision,
      stages,
      spaces: policy.admittedSpaces,
      graphEdges: edges,
      queryVector: query?.vector,
      reranker: use("rerank") ? reranker : undefined,
      now: q.known,
      retrievalRunId: deterministicUuid("domain-retrieval", runId),
      hardFilters: [
        { field: "domain", op: "eq", value: q.domain },
        { field: "partition", op: "eq", value: q.partition },
        { field: "effective", op: "lte", value: q.at },
        { field: "learned", op: "lte", value: q.known },
      ],
    });
    if (packet.degradedMode) throw Error("RERANK_FAILED");
    rawPacket = packet.digest;
    if (packet.abstention.recommended) abstain = packet.abstention.reason;
    else members = packet.members;
  }
  const ranked = members.map((m) => {
    const row = scoped.find((r) => r.id === m.recordId);
    if (!row) throw Error("SCOPE_LEAK");
    const passage = reopen(docs, row, q);
    return {
      source: row.sourceId,
      rank: m.finalRank,
      projection: row.id,
      quoteDigest: digest(passage),
      channels: m.contributions.map((c) => [
        c.channel,
        c.rank,
        c.rawScore,
        c.rrfContribution ?? null,
        c.graphPath ?? null,
      ]),
    };
  });
  const packet = { runId, ingestion: store.index.head, rawPacket, abstain, ranked };
  return { settings, packet, digest: digest(packet) };
}
