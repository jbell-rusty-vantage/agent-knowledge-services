# Platform API, MCP and ks

**What it does.** The platform surfaces expose one operation catalog (`packages/application/src/operations/catalog.ts`)
three ways: the HTTP API (`@aiengineer/knowledge-api`, `apps/api`), the platform MCP server
(`@aiengineer/knowledge-mcp`, `apps/mcp`, server name `ai-engineer-knowledge-services`) and the `ks` CLI
(`@aiengineer/knowledge-cli`, `apps/cli`). The API and MCP call `packages/application` in process; MCP has no API
client. Mutations come back as accepted operations, which the durable worker (`@aiengineer/knowledge-worker`,
`apps/worker`) executes; the worker has no routes or tools of its own. Concepts: [service
boundaries](../knowledge/service-boundaries.md#purpose), [durable execution](../knowledge/durable-execution-and-recovery.md#durable-execution-and-recovery).

**Code.** `apps/api/src/routes/{system,operationReads,operationMutations,retrieval,knowledge,verification}.ts`;
`apps/mcp/src/index.ts`, `src/tools/register.ts`, `src/tools/{system,knowledge,verify,operations}.ts`;
`apps/cli/src/ks-commands.ts` (`KS_COMMANDS`), `src/io.ts`; `apps/worker/src/`.

**Tests.** `apps/mcp/src/tests/catalog.test.ts`; `apps/api/src/tests/openapi-parity.test.ts`, `guide.test.ts`;
`apps/cli/src/tests/commands.test.ts`; `apps/worker/src/activity-registry.test.ts`. `apps/cli/src/tests/ks.test.ts`
and `remote-profile.test.ts` need the built `dist`; the worker's "process restart" suite skips unless
`RUN_LOCAL_PERSISTENCE_TESTS=1`.

**Reach it.**
- MCP tools (names come from the catalog): `knowledge_source_discover|resolve|fetch|vet`,
  `knowledge_store_create|add_documents|evaluate|status`, `knowledge_document_convert|compare`,
  `knowledge_chunk_preview|compare|build|strategies`, `knowledge_promotion_propose|status`, `knowledge_embed_run`, the
  `knowledge_retrieve_*` and `knowledge_eval_*` tools, `knowledge_operation_result`, `knowledge_guide`,
  `knowledge_describe`, and the platform `verify_*` tools.
- HTTP: `/health`, `/readiness`, `/v1/system`, `/v1/describe`, `/v1/guide[/*]`, `/v1/operations[...]`,
  `/v1/a2a/tasks|callbacks`, and the knowledge, retrieval and verification routes. Start with `corepack pnpm dev:api`
  (MCP: `corepack pnpm dev:mcp`, worker: `corepack pnpm dev:worker`); both servers read `PORT` (default 4100).
- `ks` profiles: utility (`guide`, `describe`, the attestation and benchmark-diff commands), remote (every other
  `knowledge ...` and `verify ...`; needs `KNOWLEDGE_API_URL`, `KNOWLEDGE_API_TOKEN`) and local (the `verify capture` and
  `verify artifact` commands; `KNOWLEDGE_LOCAL_*`).

**Prove it.** `./dev test mcp src/tests/catalog.test.ts` (the registered tools equal the catalog). Also
`./dev test api src/tests/openapi-parity.test.ts` and `./dev test cli src/tests/commands.test.ts`.

**Gotchas.**
- `createKnowledgeMcpServer` throws `MCP_TOOL_CATALOG_MISMATCH` when registered tools and the catalog differ.
- Decision and publication tools are deliberately not on MCP (`DECISION_AUTHORITY`, `PUBLICATION_AUTHORITY`).
- Invalid input is `INVALID_CONTRACT`; an absent capability is `CAPABILITY_NOT_ADMITTED`.
- `ks` exits 0 ok, 1 gate failed, 2 error; refusals are JSON with `UNKNOWN_COMMAND`, `USAGE` or `CLI_ERROR`.
- MCP and the worker refuse to start without the plane's runtime DSN (`KS_AIENG_DB_RUNTIME_DSN_REQUIRED`); the API runs
  without persistence outside production. A remote DSN also needs `KS_APPLICATION`
  ([ENVIRONMENT](../docs/ENVIRONMENT.md#plane-selection)); the AWS worker task sets it.

## Retained behavior before the K1 migration

Run `node --import tsx scripts/replay-operation-baseline.mjs` from KS after building workspace packages. Add `--mismatch` to change the first status in memory and require exit 1. The command only compares checked-in fixtures. Capture mode creates new files exclusively. No network or database is used.

Open [the matrix](../fixtures/operation-baseline/matrix.json) and [replies](../fixtures/operation-baseline/replies.jsonl). The first six calls ask each platform adapter for `operation:operation_status`, then `operation:missing`. HTTP authenticates a synthetic reader, MCP uses a linked SDK client and ks works offline. HTTP 404, MCP error and CLI exit 2 all mean the reference is absent. The remaining cases exercise transport admission and deterministic empty ports, not successful mutations. The private protocol has its own refusal shape. Only its error timestamp is excluded. The [report receipt](../fixtures/operation-baseline/candidate.json) uses the signed service driver with fixed public IDs, a pinned receipt clock and a disposable candidate store. Repeating the same effect with a fresh dispatch returns the first receipt. No signing material is saved. P03 must repeat with installed custody, native postconditions and release checks.

The platform, executor and Jev expose 102 catalog rows plus six private routes and seven Jev operations. Health, guide and describe overlap between hosts. Additional executor CLI aliases include knowledge ops, knowledge health, knowledge guide, receipt-get, health, media-types, captures, capture, capture-file, read, search, locate, fragment, register and artifact. The scoped catalog and invoke endpoints wrap the executor. Provisioning (grant-reviewer), process startup and the four offline ks utilities are outside ordinary operation dispatch. The seven retired commands verify-claims, verify-extraction, judge, policy, seal, check-report and status only refuse. The advertised recovery group and GET /runs/:runId have no dispatcher in this checkout. Keep them unserved. No public rename is authorized by the fixture.

## K1 catalog candidate

Run `node --import tsx scripts/check-operation-registry.mjs` after a workspace build. The full gate also checks the registry and retained replies. The [contract registry](../packages/contracts/src/operations/registry.ts) joins the written schemas, host bindings, caller kinds, required actions and optional capabilities. Follow `operation.status` to `operations.status` in the legacy projection, then `apps/api/src/routes/operationMutations.ts` and the operation service read. The candidate groups it under `knowledge_operation`. Current agents still call `knowledge_promotion_status`. The [change list](../fixtures/operation-baseline/changes.json) allows no changed reply.

The [1.0.0 manifest](../packages/contracts/versions/1.0.0.json) is an engineering candidate. Its document and each row are SHA-256 hashed over sorted canonical JSON. The generator joins observed Fastify registrations and OpenAPI variants, executor handlers, private dispatch methods and SDK listings. Run with `--write` only to regenerate a reviewed candidate. Legacy schemas may be open and an empty result schema makes no bounds guarantee. K01 has a separate digest over its index and schema contents. The candidate includes the checked catalog search handler, exercised offline. Wiring about, removing the old command and tool adapters, enforcing grants at all edges and measuring a single filtered listing belong to U32. Never route to a proposed binding solely from this file.

## Report projection and SDK job preview

Run `node scripts/checkpoint-0.mjs` from a built KS workspace with the sibling MC Python environment. Open the [walkthrough](checkpoint-0.html) and [database handoff](checkpoint-0.md). The seeded Markdown report requires subject_entity. A missing facet fails. Only the separate registration fixture grants named judges access. For KS alone run `node --import tsx scripts/check-report-projection.mjs` and `node --import tsx scripts/preview-sdk-jobs.mjs`. The full gate runs both. The joint command additionally compares the actual MC compiler, scoped authority and candidate dispatcher with the saved fixtures.
