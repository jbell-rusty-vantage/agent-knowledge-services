import { z } from "zod";
import {
  embedRankQuery,
  type ActiveRetrievalTarget,
  type CanonicalRetrievalRepository,
} from "@aiengineer/knowledge-application";
import { bindDomain, type AuthScope, type DomainAccess } from "@aiengineer/knowledge-research-core";
import {
  bindKnowledgeClock,
  digestOf,
  loadWorkspace,
  requireCatalog,
  resolveWorkspaceDir,
  schemaWorkspace,
  validateSchema,
  type SchemaGrant,
  type KnowledgeSqlClient,
} from "@aiengineer/knowledge-db";
import type { KnowledgeApplyPort } from "@aiengineer/knowledge-host/knowledge-operation";
import { projectReport } from "./report-projection.js";
import { postgresSchema, type NavigationProfile } from "./schema-projection.js";

type Report = Parameters<typeof projectReport>;
type ApplyRequest = {
  [K in "preview" | "apply" | "reconstruct"]: { method: K; request: Parameters<NonNullable<KnowledgeApplyPort[K]>>[1] };
}["preview" | "apply" | "reconstruct"];
type View = { entity: string; at: string; k: number };
type Passage = { digest: string; start: number; end: number; source: string };
type RankRequest = View & { question: string; space: string; lens: string; operationId: string };
type Publication = {
  target: ActiveRetrievalTarget;
  publicationId: string;
  lens: string;
  index: string;
  model: string;
  dimensions: number;
  providerRoute: string[];
};
type Dependencies = {
  access: (scope: AuthScope) => DomainAccess;
  schemaGrant: (scope: AuthScope) => SchemaGrant;
  apply: KnowledgeApplyPort;
  report: (scope: AuthScope) => [Report[0], Report[1]];
  // Executed under the caller's bounded, read-only transaction.
  read: <T>(scope: AuthScope, work: (sql: KnowledgeSqlClient, current: number) => Promise<T>) => Promise<T>;
  publication: (scope: AuthScope, space: string, lens: string) => Publication | undefined;
  embeddings: Parameters<typeof embedRankQuery>[0];
  rank: Pick<CanonicalRetrievalRepository, "hybridSearch">;
  locate: (scope: AuthScope, view: View, itemId: string) => Promise<Passage | undefined>;
};
const viewSchema = z.strictObject({ entity: z.uuid(), at: z.iso.datetime({ offset: true }), k: z.int().nonnegative() });
const rankSchema = viewSchema.extend({
  question: z.string().trim().min(1).max(4000),
  space: z.string().min(1).max(128),
  lens: z.string().min(1).max(64),
  operationId: z.uuid(),
});

// Candidate composition only. Authentication, native effect decisions, custody and publication stay with their owners.
export function postgresDomainPorts(profile: NavigationProfile, deps: Dependencies) {
  const projection = postgresSchema(profile);
  const binding = "aiengineer-postgres";
  if (profile.application !== "ai-engineer" || profile.binding !== `${binding}@2.0.0`) throw Error("BINDING_MISMATCH");
  const pin = { application: profile.application, binding, schemaHead: profile.schemaHead, release: profile.release };
  const workspace = loadWorkspace(resolveWorkspaceDir({ env: {} }));
  const query = requireCatalog(workspace).entries.find((q) => q.name === "entity.at");
  if (!query || workspace.migrationHead !== pin.schemaHead) throw Error("HEAD_MISMATCH");
  const entry = query;
  const workspaceFor = (scope: AuthScope) =>
    schemaWorkspace({ ...projection, grant: () => deps.schemaGrant(scope), head: () => deps.access(scope).schemaHead });
  function authorizedView(view: View, scope: AuthScope) {
    if (!deps.schemaGrant(scope).scopes.includes("research")) throw Error("SCOPE_DENIED");
    workspaceFor(scope)("schema.get", { application: pin.application, slicer: "research", id: entry.id });
    return viewSchema.parse(view);
  }
  async function officialRead(input: View, scope: AuthScope) {
    const view = authorizedView(input, scope);
    return deps.read(scope, async (sql, current) => {
      if (!Number.isSafeInteger(current) || view.k > current) throw Error("KNOWLEDGE_HEAD_UNAVAILABLE");
      const params = bindKnowledgeClock(entry, { entity_id: view.entity, at: view.at }, view.k, current);
      if (validateSchema(entry.params, params).length) throw Error("PARAMS_INVALID");
      const { rows } = await sql.query(
        `select * from (${entry.sql}) as facts order by segment_id limit 101`,
        entry.paramOrder.map((key) => params[key]),
      );
      if (rows.length > 100) throw Error("READ_OVER_CEILING");
      const record = { pin, tenant: scope.tenant, profileHash: projection.profileHash, view, query: entry.name, rows };
      return { record, digest: digestOf(record) };
    });
  }
  async function recordedRead(input: { view: View; digest: string }, scope: AuthScope) {
    // Reproduce through the current authority at the pinned clocks. Never fall forward to the moving head.
    const replay = await officialRead(input.view, scope);
    if (replay.digest !== input.digest) throw Error("EXACT_REVISION_UNAVAILABLE");
    return replay;
  }
  async function rank(input: RankRequest, scope: AuthScope) {
    const { space, lens, question, operationId, ...raw } = rankSchema.parse(input);
    const view = authorizedView(raw, scope);
    const published = deps.publication(scope, space, lens);
    if (!published?.publicationId || published.lens !== lens || published.target.vectorSpace !== space)
      throw Error("PUBLICATION_DENIED");
    const publicationDigest = digestOf(published);
    const { target, publicationId, index, model, dimensions, providerRoute } = published;
    if (
      !index ||
      !model ||
      model !== target.embeddingModel ||
      dimensions !== target.dimensions ||
      !providerRoute.length
    )
      throw Error("INDEX_MISMATCH");
    await deps.read(scope, async (_sql, current) => {
      if (!Number.isSafeInteger(current) || view.k > current) throw Error("KNOWLEDGE_HEAD_UNAVAILABLE");
    });
    const receipt = await embedRankQuery(
      deps.embeddings,
      target,
      providerRoute,
      { operationId, idempotencyKey: operationId },
      question,
    );
    function recheck() {
      const active = deps.access(scope);
      if (
        active.tenant !== scope.tenant ||
        active.application !== scope.application ||
        active.binding !== binding ||
        active.release !== pin.release ||
        active.schemaHead !== pin.schemaHead ||
        !active.ports.includes("rank")
      )
        throw Error("SCOPE_DENIED");
      const latest = deps.publication(scope, space, lens);
      if (!latest || digestOf(latest) !== publicationDigest) throw Error("PUBLICATION_DENIED");
    }
    recheck();
    const hits = await deps.rank.hybridSearch({
      tenantId: scope.tenant,
      vectorSpaceVersionId: target.vectorSpaceVersionId,
      queryText: question,
      queryEmbedding: receipt.item.embedding,
      publicationId,
      knowledgeSeq: view.k,
      worldScope: { kind: "at", at: view.at },
      entityIds: [view.entity],
      resultLimit: 10,
      candidateLimit: 10,
    });
    const candidates = [];
    for (const hit of hits) {
      const locator = await deps.locate(scope, view, hit.vectorItemId);
      if (!locator) throw Error("EVIDENCE_UNAVAILABLE");
      candidates.push({ id: hit.vectorItemId, score: hit.fusedScore, channels: hit.channelScores, locator });
    }
    recheck();
    return {
      space,
      publicationId,
      lens,
      index,
      model,
      dimensions,
      view,
      question,
      embedding: {
        space: receipt.vectorSpaceVersionId,
        provider: receipt.observedProviderRoute,
        model: receipt.modelDigest,
        input: receipt.item.inputDigest,
        output: receipt.item.outputDigest,
      },
      candidates,
    };
  }
  return bindDomain(
    pin,
    deps.access,
    {
      apply(input: ApplyRequest, scope: AuthScope) {
        const action = { preview: "knowledge.plan_preview", apply: "knowledge.apply", reconstruct: "receipt.get" }[
          input.method
        ];
        if (!action || !scope.grants.includes(action)) throw Error("SCOPE_DENIED");
        const native = deps.apply;
        if (input.method === "preview" && native.preview) return native.preview(scope, input.request);
        if (input.method === "reconstruct" && native.reconstruct) return native.reconstruct(scope, input.request);
        if (input.method === "apply") return native.apply(scope, input.request);
        throw Error("PORT_UNAVAILABLE");
      },
      officialRead,
      recordedRead,
      rank,
      reportProjection(selection: Report[2], scope: AuthScope) {
        const [authority, catalog] = deps.report(scope);
        if (
          authority.tenant !== scope.tenant ||
          authority.application !== scope.application ||
          authority.binding !== scope.binding
        )
          throw Error("SCOPE_DENIED");
        return projectReport(authority, catalog, selection);
      },
      schemaWorkspace(
        input: { op: Parameters<ReturnType<typeof schemaWorkspace>>[0]; args: unknown },
        scope: AuthScope,
      ) {
        return workspaceFor(scope)(input.op, input.args);
      },
    },
    (scope, port) => {
      if (port !== "apply") return scope.grants.includes("knowledge.read");
      return (
        (scope.grants.includes("knowledge.apply") && typeof deps.apply.apply === "function") ||
        (scope.grants.includes("knowledge.plan_preview") && typeof deps.apply.preview === "function") ||
        (scope.grants.includes("receipt.get") && typeof deps.apply.reconstruct === "function")
      );
    },
  );
}
