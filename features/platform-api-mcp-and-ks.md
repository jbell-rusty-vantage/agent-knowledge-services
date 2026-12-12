# Platform API, MCP and ks

The [K1 registry](../packages/contracts/src/operations/registry.ts) identifies operations across HTTP, MCP, the ks CLI and the navigable workspace. The platform runs operations through the application service. Its worker handles durable work. The public MCP gateway can also reach configured private executor and Jev HTTP origins. [Service boundaries](../knowledge/service-boundaries.md#purpose) · [Durable execution](../knowledge/durable-execution-and-recovery.md#durable-execution-and-recovery)

## Checkpoint 1 · U32

Open the [walkthrough](checkpoint-1.html) or inspect the [recorded calls](../fixtures/checkpoint-1/review.json) and [retrieval skill](../skills/knowledge-retrieval-and-evidence/SKILL.md). Run from a built workspace. The replay checks the HTML and JSON for drift. Use `--render` only to refresh reviewed evidence.

```sh
node --import tsx scripts/checkpoint-1.mjs
ks about --profile local --query status
ks describe operation:operation.status --profile local
ks guide workspace/operation/operation.status --profile local
```

1. On a configured host use `GET /v1/about?topic=catalog&query=status` or `knowledge_about`. Follow `operation.status` to its required UUID field with `knowledge_describe`. The workspace leaf returns the same contract. Use `ks operation status --operation-id <uuid>`, then follow `operation.result`. The [client](../packages/client/src/catalog.ts) verifies a child catalog against the pinned digest before resolving child guidance.
2. The [fixture](../scripts/checkpoint-1.mjs) compares an actual in-memory receipt across HTTP, MCP and CLI. Workspace pages and offline guidance only describe operations. Only an authorized operator can cancel in this example. Control stays off agent MCP. A reader gets FORBIDDEN on candidate ranking and PERSON_ONLY on a representation decision. A human with separate authority can discover the decision. Protocol and authority-only operations stay out of the tool list.
3. Supply the tenant and bearer for the selected host. The [gateway](../apps/mcp/src/tools/gateway.ts) derives the available set at request time. Configure trusted server origins only through `KS_GATEWAY_EXECUTOR_ORIGIN` and `KS_GATEWAY_JEV_ORIGIN`. Mounted hosts must share the identity mapping and bind their installation tenant. The [loopback proof](../scripts/check-gateway.mjs) exercises real HTTP with temporary credentials, a synthetic head and empty jobs. Child MCP is closed in that configuration. Legacy private adapters remain for baseline replay.
4. The old promotion status name obscured general operation polling. Source discovery also conflated ranking supplied candidates with seeking new sources. Compare `discover.rank` and `discover.search` in the [generated guidance](../packages/contracts/src/operations/surface.ts). The old skill assumed semantic access. A named history grant now leads only to history. A separate retrieval grant admits a plan and submission with no content mutation. The deterministic adapter and single-candidate binding test admission and receipt lineage. No provider, installed index, quality gain, sealed MC preset or paired deployment is qualified here.

**Code.** `apps/api/src/routes/{system,operationReads,operationMutations,retrieval,knowledge,verification}.ts`;
`apps/mcp/src/index.ts`, `src/tools/register.ts`, `src/tools/{system,knowledge,verify,operations}.ts`;
`apps/cli/src/ks-commands.ts` (`KS_COMMANDS`), `src/io.ts`; `apps/worker/src/`.

**Reach it.**
- MCP exposes `knowledge_about`, `knowledge_describe`, `knowledge_guide` and up to ten task groups. Read the live branch list before choosing an operation.
- HTTP: `/health`, `/readiness`, `/v1/system`, `/v1/describe`, `/v1/guide[/*]`, `/v1/operations[...]`,
  `/v1/a2a/tasks|callbacks`, and the knowledge, retrieval and verification routes. Start with `corepack pnpm dev:api`
  (MCP: `corepack pnpm dev:mcp`, worker: `corepack pnpm dev:worker`); both servers read `PORT` (default 4100).
- `ks` profiles: utility (`guide`, `describe`, the attestation and benchmark-diff commands), remote (every other
  `knowledge ...` and `verify ...`; needs `KNOWLEDGE_API_URL`, `KNOWLEDGE_API_TOKEN`) and local (the `verify capture` and
  `verify artifact` commands; `KNOWLEDGE_LOCAL_*`).

**Prove it.** Run `./dev check`, `./dev trace check` and `./dev check --full`. The full check includes the replay above.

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

The [1.0.0 manifest](../packages/contracts/versions/1.0.0.json) is an engineering candidate. Its document and each row are SHA-256 hashed over sorted canonical JSON. The generator joins observed Fastify registrations and OpenAPI variants, executor handlers, private dispatch methods and SDK listings. Run with `--write` only to regenerate a reviewed candidate. Legacy schemas may be open and an empty result schema makes no bounds guarantee. K01 has a separate digest over its index and schema contents. The candidate includes the checked catalog search handler, exercised offline. See the scoped U32 proof above for the mounted catalog and measured tool listings. Never route to a proposed binding solely from this file.

## Report projection and SDK job preview

Run `node scripts/checkpoint-0.mjs` from a built KS workspace with the sibling MC Python environment. Open the [walkthrough](checkpoint-0.html) and [database handoff](checkpoint-0.md). The seeded Markdown report requires subject_entity. A missing facet fails. Only the separate registration fixture grants named judges access. For KS alone run `node --import tsx scripts/check-report-projection.mjs` and `node --import tsx scripts/preview-sdk-jobs.mjs`. The full gate runs both. The joint command additionally compares the actual MC compiler, scoped authority and candidate dispatcher with the saved fixtures.

## U37 · Early retrieval comparison

From a built KS workspace run `node --import tsx scripts/retrieval-groundwork.mjs`. It checks the [ledger inventory](../fixtures/retrieval-groundwork/ledger.json) when the sibling Design checkout is present. The proposed 141 cases need reconciliation. There are 196 rows, 105 distinct question texts, 40 distinct question numbers and 111 distinct level-number pairs. No prior questions or answers were imported.

The [questions](../fixtures/retrieval-groundwork/cases.json) use separate source families for screening, held-out and negative checks. The SDK family stays together, including a cross-tenant challenge. The contradictory summary is quarantined. The [judgments](../fixtures/retrieval-groundwork/judgments.json) are read only after retrieval. These hand-written fixtures exercise answer separation. Independent human relevance judgments and a fresh agent run remain open.

Inspect [the recorded runs](../fixtures/retrieval-groundwork/early.json). Match the packet's ingestion digest to a configuration and the settings digest to the concrete question and route. Compare the May 4 case across variants. Raw alone ranks the release first. Adding a heading moves it to second. All runs reopen the exact raw span, deduplicate by source and refuse missing, stale, revoked or foreign partners. The simulated index rejects a different model at the same width. Only explicit fallback uses lexical scoring when unavailable. The synthetic adapter and tiny corpus support reproducibility checks only. The driver simulates admission and ranking offline. U35 receipts, store health, real ranking, reranking, timing, cost and agent quality evaluation remain open. Use `--freeze` only for an intentional fixture revision.
