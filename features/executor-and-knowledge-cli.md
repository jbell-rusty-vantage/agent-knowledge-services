# Verification executor and the knowledge CLI

## Dated release note · K1 1.1.0 candidate

After a workspace build run `node --import tsx scripts/check-schema.mjs`. Start with the
[producer index](../fixtures/checkpoint-2/producer/index.json) or try the offline CLI
`node --import tsx scripts/schema-lab.mjs producer schema search "Effective May 1, the SDK limit increases"`.
Follow the returned selector with `node --import tsx scripts/schema-lab.mjs producer schema slice ingestion/dated-fact`.
Change producer to reader on the second command for FORBIDDEN. Use research/dated-fact for its read-only view.

The [candidate delta](../packages/contracts/versions/1.1.0.json) replaces materialize and reshapes search and get.
It retains manifest. The [contract](../packages/contracts/src/operations/schema.ts), [scope projection](../packages/bindings/aiengineer-postgres/src/schema-projection.ts)
and [head and size checks](../packages/knowledge-db/src/schema-workspace/slicer.ts) produce the
[scoped receipts](../fixtures/checkpoint-2/navigation.json). Only profiled functions and named queries are exposed.
The SDK accepts an offering identity in this lab. An ambiguous entity or missing locator stops the proposal.
Token estimates round UTF-8 bytes divided by four up. Ceilings are lab settings.

These are linked MCP, CLI adapter and file fixtures. The installed 1.0.0 routes, HTTP deployment, legacy materializer,
database, production guidance and other owners’ generators are unchanged. Retire legacy wiring only after consumer
parity and release coordination. Files here are static synthetic evidence. Recheck grants on every serving request.

**What it does.** `@aiengineer/knowledge-verification-executor` (`apps/verification-executor`) is the process Mission
Control and agents call for the AI Engineer knowledge database: the schema workspace, bounded reads, deterministic
ingestion, the governed chain, source discovery and scoped checkpoints, plus the capture tools. It ships two binaries,
`knowledge` (`dist/knowledge.js`) and `knowledge-verify` (`dist/index.js`), and serves the same operations over MCP and
HTTP. Concepts: [schema, reads and ingestion](../knowledge/schema-read-and-ingestion.md#use-this-playbook),
[execution profiles](../knowledge/execution-profiles-and-transports.md#choose-an-execution-profile).

**Code.** `apps/verification-executor/src/knowledge/cli.ts` (`runKnowledgeCli`, the help text),
`src/knowledge/operations.ts` (the operation registry), `src/knowledge/context.ts` (configuration), `src/mcp.ts`,
`src/tool-catalog.ts`, `src/http.ts`, `src/knowledge-operation/http.ts`; the database surfaces in
`packages/knowledge-db`.

**Historical tests (removed, do not run).** `apps/verification-executor/src/knowledge/cli.test.ts`, `src/tool-list.test.ts`, `src/serve.test.ts`,
`src/scoped-host.test.ts`. Former limitation: `report-source-foundation.integration.test.ts` fails, never skips, without a
loopback `KS_AIENG_DB_ADMIN_DSN`, so the package's whole `test` script fails on a machine without the disposable
database.

**Reach it.**
- `knowledge guide [topic]`, `serve [--port 4310] [--host 127.0.0.1]`, `health`, `ops [--schemas]`, and the registry
  groups: `schema search|get|manifest|materialize`, `db head|read-intent|sql|explain`, `ingest plan|apply|receipt`,
  `artifact get`, `chain write`, `evidence units`, `source discover|import|attempt|reconcile|select|prepare-captured`,
  `checkpoint harness|commit|head|read|restore|tombstone`.
- Local mode (default) needs `KS_AIENG_DB_RUNTIME_DSN`; remote mode forwards to `KNOWLEDGE_EXECUTOR_URL` (or
  `--remote <url>`, with `--token` / `KNOWLEDGE_EXECUTOR_TOKEN`).
- `knowledge-verify serve`, `mcp-stdio`, `health`, the capture commands and `grant-reviewer`.
- HTTP: `GET /health`, `/mcp`, `POST /scoped/invoke`, `POST /scoped/catalog`, `/artifacts`, `/captures`,
  `GET /media-types`, `GET /knowledge/operations`, `POST /knowledge/:operation`, `/knowledge-operation/v2/*`.
- MCP server `knowledge-verification-executor`: always `knowledge_guide`, `knowledge_describe` and the ten `verify_*`
  capture tools; the knowledge operations only when a database is configured; the `knowledge_operation_*` tools only
  when K01 is configured.

**Proof boundary.** The former unit suite was removed. See the [offline replay](../AGENTS.md#run) for transport coverage only. From a built checkout, `node apps/verification-executor/dist/knowledge.js ops` lists every operation with its CLI shape and MCP tool name.

**Gotchas.**
- Exit codes: 0 success (skipped read operations included), 1 domain or gate outcome, 2 infrastructure or usage.
- The help text still lists `report`, `content` and `recovery` groups that the registry does not have: each answers
  `unknown command` (checked 2026-11-18); `source prepare-captured` exists but is missing from the help text.
- Without a database, `/knowledge/*` returns 503 `KNOWLEDGE_UNAVAILABLE` and the executor serves capture and artifact
  tools only.
- Since 2026-11-18 a remote runtime DSN is refused unless `KS_APPLICATION` names the plane
  (`KS_DB_REMOTE_REQUIRES_APPLICATION`, [ENVIRONMENT](../docs/ENVIRONMENT.md#plane-selection)); a Mission
  Control-generated executor environment that carries remote DSNs must set it.
- Bearer auth (`--token`) protects everything except `/health` and the K01 routes.
- `corepack pnpm --filter @aiengineer/knowledge-verification-executor examples` runs the offline skill example against
  `dist/index.js`, so build first.
