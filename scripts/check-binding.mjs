import { vectorDigest } from "../packages/retrieval/src/embeddings/vectors.ts";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { postgresDomainPorts } from "../packages/bindings/aiengineer-postgres/src/domain-ports.ts";
import { createIngestionApplyPort } from "../packages/bindings/aiengineer-postgres/src/ingestion-apply.ts";
import { PostgresCanonicalRepository } from "../packages/persistence/src/postgres.ts";
import { DeterministicFakeEmbeddingAdapter } from "../packages/retrieval/src/embeddings/fake.ts";
import {
  EngineeringQualifiersSchema,
  EducationQualifiersSchema,
} from "../packages/research-core/src/profiles/index.ts";
import { origin, qualifiers } from "../packages/research-core/src/test-support.ts";
import { schemaHash } from "../packages/knowledge-db/src/schema-workspace/slicer.ts";
import { digest, load, profile, reader } from "./schema-lab.mjs";
import "./neutral-binding.mjs";

const nav = load("fixtures/checkpoint-2/navigation.json");
const qualifiersData = load("profiles/ai-engineer/qualifiers.json");
const q = qualifiers();
assert.deepEqual(EngineeringQualifiersSchema.parse(q), q);
assert.ok(!EngineeringQualifiersSchema.safeParse({ ...q, repositoryCommit: "short" }).success);
assert.ok(!EngineeringQualifiersSchema.safeParse({ ...q, plan: "enterprise" }).success);
assert.ok(!EducationQualifiersSchema.safeParse(q).success);
assert.deepEqual(EducationQualifiersSchema.shape.exampleStatus.options, qualifiersData.education.example.exampleStatus);
const { inputs, transfer } = load("fixtures/checkpoint-0/mc-inputs.json");
const item = inputs[0];
const { application, release, schemaHead } = profile;
const binding = "aiengineer-postgres",
  tenant = "A";
const scope = { tenant, application, binding, origin: { ...origin(), tenantId: tenant }, grants: ["knowledge.read"] };
const producer = { ...scope, grants: ["knowledge.plan_preview"] };
const service = {
  ...scope,
  origin: { ...scope.origin, subject: "synthetic-effect-worker" },
  grants: ["knowledge.apply", "receipt.get"],
};
const ports = ["officialRead", "recordedRead", "schemaWorkspace", "reportProjection", "rank", "apply"];
const installed = { tenant, application, binding, release, schemaHead, ports };
let active = installed;
const selection = {
  tenant,
  application,
  binding,
  key: item.contentType,
  profile: item.profile.ref,
  facets: { subject_entity: "sdk" },
};
const reportScope = {
  tenant,
  application,
  binding,
  registryHash: load("packages/contracts/versions/1.0.0.json").registryHash,
  transferHash: transfer.hash,
  actions: ["knowledge.read"],
  allowed: [
    {
      key: item.contentType,
      profile: item.profile.ref,
      cardHash: digest(load("profiles/ai-engineer/content-types.json").find((c) => c.key === item.contentType)),
      profileHash: item.profile.hash,
      contractHash: item.contractHash,
    },
  ],
};
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const entity = nav.example.subject.entityId;
const target = {
  vectorSpace: "source_native_sections",
  vectorSpaceVersionId: uuid(11),
  dimensions: 1536,
  embeddingModel: "synthetic@1",
  projectionProcedureId: uuid(13),
  authority: "canonical",
};
const publication = {
  target,
  lens: "corpus",
  model: "synthetic@1",
  dimensions: 1536,
  publicationId: uuid(19),
  index: "fixture-cosine@1",
  providerRoute: ["deterministic-fake"],
};
let published = publication;
const source = load("fixtures/operation-baseline/sdk.json");
const clocks = new Map([
  ["2026-04-01", 1],
  ["2026-05-03", 2],
]);
const eligible = (t, id, at, k) =>
  source
    .filter(
      (n) =>
        t === n.tenant &&
        id === entity &&
        n.effective <= at.slice(0, 10) &&
        clocks.get(n.learned) <= k &&
        n.id !== "summary",
    )
    .sort((a, b) => b.effective.localeCompare(a.effective));
const adapter = new DeterministicFakeEmbeddingAdapter();
let head = 2,
  changed = false,
  revoked = false,
  embeddingCalls = 0,
  sqlCalls = 0,
  wrongReceipt = false;
const effects = new Map();
const plan = nav.example;
const exactUse = { effectKey: "sdk-preview", boundEffectDigest: plan.previewDigest, originatingOrigin: scope.origin };
const request = {
  intent: { context: { tenantId: tenant }, exactUse, proposals: [plan.proposal] },
  envelope: { dispatchId: "lab", effect: exactUse },
};
const native = createIngestionApplyPort({
  preview: async (intent) => {
    assert.deepEqual(intent.proposals, [plan.proposal]);
    return { previewDigest: plan.previewDigest, writes: 0 };
  },
  apply: async (intent) => {
    assert.equal(intent.exactUse.boundEffectDigest, plan.previewDigest);
    assert.deepEqual(intent.proposals, [plan.proposal]);
    if (!effects.has(exactUse.effectKey))
      effects.set(exactUse.effectKey, {
        outcome: "applied",
        receiptId: uuid(51),
        head: { before: 1, after: 2 },
        duplicateOf: null,
      });
    return effects.get(exactUse.effectKey);
  },
  committedExactUseReceipt: async ({ tenantId, effectKey, receiptId }) => {
    assert.equal(tenantId, tenant);
    const stored = effects.get(effectKey);
    if (!stored || receiptId !== stored.receiptId) throw Error("EXACT_REVISION_UNAVAILABLE");
    return stored;
  },
});
let expectedVector;
const sqlTrace = [];
const repository = {
  // Run the real persistence method. The transaction boundary below is a deterministic SQL double.
  hybridSearch: PostgresCanonicalRepository.prototype.hybridSearch,
  async transaction(t, work) {
    assert.equal(t, tenant);
    return work({
      async query(sql, params) {
        sqlCalls++;
        assert.match(sql, /api\.hybrid_knowledge_search_history_1536/);
        assert.equal(params.length, 13);
        const [space, question, vector, filters, limit, candidateLimit, rrfK, k, entities, at, from, to, pub] = params;
        assert.equal(space, target.vectorSpaceVersionId);
        assert.equal(pub, publication.publicationId);
        assert.equal(JSON.parse(vector).length, 1536);
        assert.equal(vectorDigest(JSON.parse(vector)), expectedVector);
        assert.deepEqual(entities, [entity]);
        assert.equal(from, null);
        assert.equal(to, null);
        const rows = eligible(t, entities[0], at, k).map((n, i) => ({
          vector_item_id: n.id,
          search_projection_id: uuid(17 + i),
          search_text: n.text,
          fused_score: 1 / (61 + i),
          channel_scores: { ann: { rank: i + 1, score: 1 / (i + 1) } },
        }));
        sqlTrace.push({
          sql,
          tenant: t,
          space,
          question,
          vectorHash: schemaHash(vector),
          decodedVectorDigest: vectorDigest(JSON.parse(vector)),
          filters,
          limit,
          candidateLimit,
          rrfK,
          k,
          entities,
          at,
          pub,
          rows: rows.map((r) => r.vector_item_id),
        });
        return { rows };
      },
    });
  },
};
const named = [];
const api = postgresDomainPorts(profile, {
  access: () => active,
  schemaGrant: () => reader,
  report: () => [reportScope, [item]],
  apply: native,
  async read(s, work) {
    return work(
      {
        async query(sql, params) {
          sqlCalls++;
          assert.match(sql, /api\.entity_at/);
          const [id, at, k] = params;
          const n = eligible(s.tenant, id, at, k)[0];
          named.push({ sql, params });
          return {
            rows: n
              ? [
                  {
                    segment_id: n.id,
                    stream_kind: "offering_limit",
                    amount: changed ? 99 : Number(n.text.match(/(\d+) requests/)[1]),
                    unit: "rpm",
                    k_from: clocks.get(n.learned),
                  },
                ]
              : [],
          };
        },
      },
      head,
    );
  },
  publication: (_s, space, lens) => (space === target.vectorSpace && lens === "corpus" ? published : undefined),
  embeddings: {
    embedOne: async (args) => {
      embeddingCalls++;
      const receipt = await adapter.embedOne(args);
      expectedVector = receipt.item.outputDigest;
      return wrongReceipt ? { ...receipt, modelSlug: "other" } : receipt;
    },
  },
  rank: repository,
  locate: async (s, v, id) => {
    const note = eligible(s.tenant, v.entity, v.at, v.k).find((n) => n.id === id);
    if (!note || revoked) return;
    const locator = nav.research.evidence.find((e) => e.locator.source === id).locator;
    const bytes = Buffer.from(note.text).subarray(locator.start, locator.end);
    assert.equal(schemaHash(bytes), locator.digest);
    return locator;
  },
});
const may2 = { entity, at: "2026-05-02T00:00:00Z", k: 1 };
const may4 = { entity, at: "2026-05-04T00:00:00Z", k: 2 };
const rank = {
  ...may4,
  operationId: uuid(70),
  question: "How often can I call the SDK?",
  space: target.vectorSpace,
  lens: "corpus",
};
const first = await api(scope, "officialRead", may2);
assert.equal(first.record.rows[0].amount, 20);
assert.ok(!JSON.stringify(first.record.rows).includes("release"));
head = 3;
const calls = {
  officialRead: may4,
  recordedRead: { view: may2, digest: first.digest },
  schemaWorkspace: { op: "schema.slice", args: { application, slicer: "research/dated-fact" } },
  reportProjection: selection,
  rank,
  apply: { method: "preview", request },
};
const outcomes = {},
  proofs = [];
const denied = async (fn, reason) =>
  assert.rejects(
    async () => fn(),
    (e) => e.message === reason || e.code === reason,
  );
for (const port of ports) {
  const input = calls[port];
  const caller = port === "apply" ? producer : scope;
  const result = await api(caller, port, input);
  outcomes[port] = result;
  assert.deepEqual(await api(caller, port, input), result);
  const before = [embeddingCalls, sqlCalls, effects.size];
  await denied(() => api({ ...scope, application: "other" }, port, input), "SCOPE_DENIED");
  await denied(() => api({ ...scope, tenant: "B" }, port, input), "SCOPE_DENIED");
  await denied(() => api({ ...scope, binding: "other" }, port, input), "SCOPE_DENIED");
  active = { ...installed, schemaHead: "changed" };
  await denied(() => api(caller, port, input), "HEAD_MISMATCH");
  active = { ...installed, release: "unpaired" };
  await denied(() => api(caller, port, input), "RELEASE_MISMATCH");
  active = { ...installed, ports: ports.filter((p) => p !== port) };
  await denied(() => api(caller, port, input), "PORT_UNAVAILABLE");
  active = installed;
  assert.deepEqual([embeddingCalls, sqlCalls, effects.size], before);
  const evidence = {
    port,
    version: "lab@1",
    inputDigest: digest(input),
    resultDigest: digest(result),
    replay: "identical",
    negative: ["application", "tenant", "binding", "schemaHead", "release", "revoked port"],
  };
  proofs.push({ ...evidence, proofDigest: digest(evidence) });
}
assert.equal(outcomes.officialRead.record.rows[0].amount, 40);
assert.deepEqual(outcomes.recordedRead, first);
assert.equal(outcomes.reportProjection.digest, load("fixtures/checkpoint-0/report.json").digest);
assert.equal(outcomes.schemaWorkspace.sliceHash, nav.independent.second.sliceHash);
assert.equal(effects.size, 0);
await denied(() => api(scope, "apply", calls.apply), "SCOPE_DENIED");
await denied(() => api(producer, "apply", { method: "apply", request }), "SCOPE_DENIED");
assert.equal(effects.size, 0);
const committed = await api(service, "apply", { method: "apply", request });
assert.deepEqual(await api(service, "apply", { method: "apply", request }), committed);
const lookup = await api(service, "apply", {
  method: "reconstruct",
  request: { envelope: request.envelope, commit: { nativeRef: { receiptId: committed.nativeReceiptRef.id } } },
});
assert.deepEqual(lookup, committed);
assert.equal(effects.size, 1);
changed = true;
await denied(() => api(scope, "recordedRead", calls.recordedRead), "EXACT_REVISION_UNAVAILABLE");
changed = false;
const historical = await api(scope, "rank", { ...rank, ...may2, operationId: uuid(71) });
assert.deepEqual(
  historical.candidates.map((x) => x.locator.source),
  ["prior"],
);
const beforeChange = await api(scope, "rank", { ...rank, at: "2026-04-30T00:00:00Z", operationId: uuid(72) });
assert.deepEqual(
  beforeChange.candidates.map((x) => x.locator.source),
  ["prior"],
);
assert.deepEqual(
  outcomes.rank.candidates.map((x) => x.locator.source),
  ["release", "prior"],
);
assert.equal((await api(scope, "officialRead", { ...may2, k: 2 })).record.rows[0].amount, 40);
const before = embeddingCalls;
for (const lens of ["private", "ours", "evidence"])
  await denied(() => api(scope, "rank", { ...rank, lens }), "PUBLICATION_DENIED");
await denied(() => api(scope, "rank", { ...rank, space: "other" }), "PUBLICATION_DENIED");
await denied(() => api(scope, "rank", { ...rank, k: 4 }), "KNOWLEDGE_HEAD_UNAVAILABLE");
for (const change of [{ model: "same-width-wrong-model" }, { dimensions: 768 }, { index: "" }, { publicationId: "" }]) {
  published = { ...publication, ...change };
  await denied(() => api(scope, "rank", rank), change.publicationId === "" ? "PUBLICATION_DENIED" : "INDEX_MISMATCH");
}
assert.equal(embeddingCalls, before);
published = publication;
wrongReceipt = true;
const count = sqlCalls;
await denied(() => api(scope, "rank", rank), "RETRIEVAL_EMBEDDING_MISMATCH");
assert.equal(sqlCalls, count);
wrongReceipt = false;
revoked = true;
await denied(() => api(scope, "rank", rank), "EVIDENCE_UNAVAILABLE");
const report = {
  fixture: "synthetic only, transaction and native effect doubles",
  installed,
  qualifiers: digest(qualifiersData),
  proofs,
  official: outcomes.officialRead,
  recorded: outcomes.recordedRead,
  changedReplay: "EXACT_REVISION_UNAVAILABLE",
  named: named.slice(0, 2),
  schema: outcomes.schemaWorkspace.sliceHash,
  projection: outcomes.reportProjection.digest,
  apply: {
    preview: outcomes.apply,
    actor: service.origin.subject,
    producerApply: "SCOPE_DENIED",
    committed,
    lookup,
    effects: effects.size,
  },
  rank: {
    may2: historical,
    may4: outcomes.rank,
    earlierWorld: beforeChange,
    sql: [sqlTrace[0], sqlTrace[2], sqlTrace[3]],
    ineligibleEmbeddingCalls: 0,
    wrongReceipt: "RETRIEVAL_EMBEDDING_MISMATCH",
    revoked: "EVIDENCE_UNAVAILABLE",
  },
};
const file = "fixtures/checkpoint-2/binding.json",
  bytes = `${JSON.stringify(report, null, 2)}\n`;
if (process.argv.includes("--write")) writeFileSync(file, bytes);
assert.equal(schemaHash(readFileSync(file, "utf8").replaceAll("\r\n", "\n")), schemaHash(bytes), "binding drift");
console.log(
  "Six ports replayed. 36 route refusals. May 2 → 20, May 4 → 40. One synthetic effect. Query adapter → history SQL double.",
  digest(report),
);
