# Retrieval and search

## Checkpoint 2

Open the [agent and engineer walkthrough](checkpoint-2.html). After `corepack pnpm build`, run
`node scripts/checkpoint-2.mjs` here. Add `--regression` for retained KS proofs and `--inventory` to check
the two sibling source revisions. The [replay](../scripts/check-binding.mjs) compares recorded digests by default.

1. [Shared records](../packages/host/src/component-postgres/index.ts) receive a bounded transaction port.
   The [neutral case](../scripts/neutral-binding.mjs) loads a weather binding while blocking named adapter imports.
   The named constructor keeps its K05 default. Other Biotech backend dependencies remain for their owner.
   The archived engineering and education v2 decoders consume a checked [data projection](../profiles/ai-engineer/qualifiers.json).
2. [Domain access](../packages/research-core/src/ports/domain.ts) checks the authenticated scope against the host's
   current port grant and installation. [The AI Engineer adapter](../packages/bindings/aiengineer-postgres/src/domain-ports.ts)
   supplies the named two-clock read, replay by digest, report projection, schema projection, native apply and rank.
   The adapter calls the existing native preview, apply and receipt reconstruction hooks. Only a fixture worker
   exercises apply. There is no producer approval. The disposable effect map tests one logical outcome on retry.
3. [Query embedding](../packages/application/src/knowledge/retrieval/canonical-retrieval-executor.ts) checks the returned
   model, space and vector. The adapter requires a compatible published target for the requested lens, both cutoffs
   and the entity. [PostgresCanonicalRepository.hybridSearch](../packages/persistence/src/postgres.ts) binds all 13
   parameters. Compare `rank.may4.embedding.output` with `rank.sql[0].decodedVectorDigest` in the
   [receipt](../fixtures/checkpoint-2/binding.json). A mismatched model stops before embedding, a changed receipt
   stops before SQL and a revoked original prevents passage recovery.
4. [Signed-in inventory](../fixtures/checkpoint-2/signed-search.json) covers separate product source.
   The signed-in call omits the optional vector and the SQL contract allows only corpus and evidence. No user
   receives a history RPC grant. The KS fixture permits only its single published corpus target.

All stores, native effects, publication metadata and scores here are synthetic. The SQL adapter runs against
an injected transaction. A recorded read checks a pinned re-query and refuses changed bytes. It cannot recover
an unserved revision. Durable encounters, independent judgments, placement, certified bindings, runtime routing
and paired releases are separate work. Keep the installed catalog and 0.12.0 archive intact.

**What it does.** `retrieve()` in `packages/retrieval` plans a policy-scoped search, runs lexical, semantic and graph
channels, fuses them, reranks (falling back to the fused order when reranking fails), checks coverage and abstains when
evidence is thin, and returns an immutable evidence packet. Embeddings go through the Vercel AI Gateway adapter, with a
deterministic fake for offline use; vector backends are in-memory exact and PostgreSQL. The platform's search calls the
application's canonical retrieval executor. Concept: [retrieval and
evidence](../knowledge/retrieval-and-evidence.md#retrieval-and-evidence).

**Code.** `packages/retrieval/src/{search,embeddings,vector-backends,projections}`;
`packages/application/src/knowledge/retrieval/canonical-retrieval-executor.ts`;
`packages/policy/src/retrieval-policy.ts`; `apps/api/src/routes/retrieval.ts`.

**Historical tests (removed, do not run).** `packages/retrieval/src/search/retrieve.test.ts` and
`src/search/{plan,lexical,semantic,rerank,graph,spaces}/*.test.ts`;
`src/vector-backends/backends/{in-memory-exact,postgres}.test.ts` (the PostgreSQL one uses mocks);
`packages/application/src/knowledge/retrieval/canonical-retrieval-executor.test.ts`.

**Reach it.**
- Platform MCP: `knowledge_retrieve_search`, `knowledge_retrieve_plan`, `knowledge_retrieve_run`,
  `knowledge_retrieve_explain`, `knowledge_retrieve_packet`, `knowledge_retrieve_citations`,
  `knowledge_retrieve_build_packet`.
- `ks knowledge retrieve plan|search|explain|run|packet|citations` (remote profile).
- HTTP: `POST /v1/retrieval-runs`, `POST /v1/retrieval-plans:validate`, `GET /v1/retrieval-runs/:id[/explanation]`,
  `GET /v1/evidence-packets/:id[/citations]`, and A2A `POST /v1/a2a/tasks`. Each binding is a row in
  `packages/application/src/operations/catalog.ts`.

**Proof boundary.** The former unit suite was removed. See the [offline replay](../AGENTS.md#run) for transport coverage only.

**Gotchas.**
- Inside the executor's bounded read intent (`knowledge db read-intent`), a `retrieval` operation is always
  `status: "skipped"`, reason `RETRIEVAL_UNAVAILABLE` (`packages/knowledge-db/src/db-read/read-executor.ts`), and the
  command still exits 0: skipped read operations count as success. Other skip reasons there: `REF_UNRESOLVED`,
  `ARTIFACTS_UNAVAILABLE`, `ARTIFACT_BYTES_UNAVAILABLE`.
- The gateway adapter throws `AI_GATEWAY_CREDENTIAL_MISSING` unless `AI_GATEWAY_API_KEY` or `VERCEL_OIDC_TOKEN` is set;
  `knowledge.retrieval_run` needs that embedding configuration.
- Citation replay needs Supabase Storage (the plane's URL and secret key).
- The documentation retrieval bench (`.agent-docs/retrieval-benchmark.mjs`) measures how well agents find the concept
  docs, not this feature; it runs in `./dev check`.
