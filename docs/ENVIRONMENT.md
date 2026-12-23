# Environment and dependencies

Use [Supabase Storage](STORAGE.md) for the two application bucket maps, key formats, metadata checks and proof cases.

## Which release am I using?

| Evidence | What it can establish |
| --- | --- |
| Checkout | Git HEAD and status describe local source. Compare with `git ls-remote origin refs/heads/main` for publication. The local tracking ref can lag. |
| Declaration | `./dev status --offline` reads manifest paths and the vendor archive's `package/contract.version.json`. Check `pnpm-lock.yaml` separately. `consistent` concerns declarations only. |
| Installation | `contract.installed` compares `package.json` and `contract.version.json` at the links under apps/verification-executor, packages/knowledge-db and packages/persistence. `installed_matches_pin` compares versions only. A missing, invalid or mismatched record blocks qualification. [Persistence](../packages/persistence/src/database-release.ts) resolves its installed package and caches that range per process. |
| Staged executor | A staged copy has its own build and dependencies. In BellLabs, `../../../_local-launchers/research-ks.ps1` expects enforce and 0.15.0 for canonical 18998. Check a dated launch receipt and process identity separately. |
| Configured target | The BellLabs register associates that stage with aieng-local on 55822. Corpus 55722 is separate. A bare checkout selects no universal store. Recheck the register and intended role before a connection. |
| Observation | Record store identity, process, query, time, release, state and component result separately. A startup report is historical. Only a matching observation supports a live claim. Missing component data means unobserved. |

Plain `./dev status` probes loopback ports for TCP responses only. `--offline` skips these probes. Neither queries a database. `./dev db` opens live sessions. Leave it out of offline diagnosis.

## Other configuration

[Configuration readers](REFERENCE.md#configuration-readers) lists names and source paths without values. The [server and judge schemas](../packages/host/src/config/index.ts) supply defaults for host, port, log level and judge settings. The judge tool catalog must stay empty.

- **Clients.** Check `KNOWLEDGE_API_URL`, `KNOWLEDGE_TENANT_ID` and `KNOWLEDGE_API_TOKEN` for [remote CLI](../apps/cli/src/catalog.ts) calls. [MCP mounts](../apps/mcp/src/server/http.ts) use `KS_GATEWAY_EXECUTOR_ORIGIN` and `KS_GATEWAY_JEV_ORIGIN`. Mount configuration cannot confer grants.
- **Signed operations.** [Authentication](../packages/host/src/knowledge-operation/auth.ts) needs `KS_KNOWLEDGE_ISSUER`, `KS_KNOWLEDGE_AUDIENCE` and exactly one of `KS_KNOWLEDGE_JWKS_FILE` or `KS_KNOWLEDGE_JWKS_URL`. [Composition](../packages/host/src/knowledge-operation/config.ts) requires `KS_KNOWLEDGE_BINDINGS_JSON` with authentication and rejects duplicate application/binding pairs. Seal key file and ID travel together. Keep route file and digest paired. Missing composition can yield `CAPABILITY_UNAVAILABLE`. Static tokens never authorize the signed protocol.
- **Workers and providers.** [Worker](../apps/worker/src/index.ts) and [host](../packages/host/src/server/worker.ts) own execution, model, acquisition, parsing and storage settings. Supply only the settings for explicitly selected capabilities. Keep provider keys, ownership grants and signing material out of offline fixtures. The [Jev config](../apps/jev/src/config.ts) is separate.
- **Scope.** The [restart fixture](../apps/worker/src/process-restart-fixture.ts) directly reads a runtime DSN for its local-only test repository. Do not copy that exception into runtime code.

For disposable Claude Code and Codex tasks, use the [cloud runbook](CLOUD.md). The [database registry](../config/env.registry.yaml) lists names read by [the database config module](../packages/host/src/config/database.ts). The workstation owner keeps values in the local secret store. Never copy a private `.env`, commit a credential or include it in a diagnostic.

## Plane selection

Names are `KS_{AIENG,BIOTECH}_DB_<ROLE>`. The plane is the application of the binding or operation, or of the process (`KS_APPLICATION`): `ai-engineer` -> `AIENG`, `biotech` -> `BIOTECH`.

**Local by default (SPEC-03 K3, 2026-11-18).** A process that names no application (`KS_APPLICATION` unset, which is how the API, MCP, worker, knowledge executor and CLI start unless their host sets it) uses `AIENG` restricted to loopback: every URL/DSN it reads must point at `localhost`, `127.x.x.x`, `::1` or a Unix socket, and a remote value is refused at load with `KS_DB_REMOTE_REQUIRES_APPLICATION: <name> points at a remote host ...`. It never reaches the remote silently. Set `KS_APPLICATION=ai-engineer` (or `biotech`) only in a process meant to reach that remote plane: the AWS worker task sets it ([infra/aws](../infra/aws/README.md)), and a Mission Control-generated executor environment that carries remote DSNs must set it too. A binding that names its `databaseUrlEnv` (`KS_AIENG_DB_COMPONENT_DSN` / `KS_BIOTECH_DB_COMPONENT_DSN`) names its application explicitly and so may reach that plane. Only the other plane's `COMPONENT_DSN` is read by a binding whose application is `biotech`. There are no aliases and no fallback to earlier names (`POSTGRES_URL`, `KNOWLEDGE_DB_URL`, `SUPABASE_*`, `KS_AI_ENGINEER_COMPONENT_DSN` and the rest are not read).

Runtime callers use `packages/host/src/config/database.ts`. It exports `loadKsDatabaseConfig(env, application?)` and `resolveComponentDsn(env, variable, application?)` through `@aiengineer/knowledge-host/config`. The application defaults to `KS_APPLICATION`. At load it validates shape and, when `KS_<PLANE>_DB_PROJECT_REF` is set, refuses (`KS_DB_PROJECT_REF_MISMATCH`) unless the ref appears in the host or user of every present URL/DSN. It logs one `ks.database.selected` line with only plane, ref and host(s) (silent when `NODE_ENV=test`). With no ref set (a disposable loopback database) the check is skipped.

## Names

Each role exists for both planes (`KS_AIENG_DB_*`, `KS_BIOTECH_DB_*`); `KS_APPLICATION` is one per process.

| Role | Secret | Read by | What breaks if unset |
| --- | --- | --- | --- |
| `KS_APPLICATION` (process-wide, not per plane) | no | the config module | the process is loopback-only; remote values are refused `KS_DB_REMOTE_REQUIRES_APPLICATION` |
| `PROJECT_REF` | no | startup check in the config module | nothing; the ref-consistency check is skipped |
| `URL` | no | worker artifact stores (`packages/host/src/server/worker.ts`), citation replay and verification read runtimes (`packages/host/src/server/knowledge.ts`, `packages/host/src/verification/api/*-runtime.ts`), knowledge executor storage (`apps/verification-executor/src/knowledge/context.ts`) | worker refuses `<name>_REQUIRED`; citation replay and verification reads stay disabled/refuse their `*_STORAGE_REQUIRED`; executor with `KNOWLEDGE_ARTIFACT_STORAGE=supabase` refuses `REMOTE_ARTIFACT_STORAGE_CONFIGURATION_REQUIRED` |
| `SECRET_KEY` | yes | same sites as `URL` | same as `URL` |
| `RUNTIME_DSN` | yes | API (`server/api.ts`), MCP (`server/mcp.ts`), worker, knowledge executor (`context.ts`) | MCP and worker refuse `<name>_REQUIRED`; API refuses in production and runs without persistence otherwise; the executor serves capture/artifact tools only |
| `ADMIN_DSN` | yes | [Sprint V](../scripts/experiments/sprint-v/run.ts) through the disposable admin helper, and the installer when explicitly selected by `--admin-dsn-env` | The installer refuses a missing selected setting. Sprint V has its own disposable fallback. The cloud host rejects this input. |
| `COMPONENT_DSN` | yes | binding factories through `bindingConnectionString` (`packages/host/src/knowledge-operation/backends.ts`) and `knowledge-verify grant-reviewer` | a binding that names it refuses `KNOWLEDGE_BINDING_DATABASE_REQUIRED`; `grant-reviewer` refuses `DATABASE_URL_MISSING` |
| `AIENG_DB_RELEASE_CHECK` (AIENG plane only, no `KS_` prefix: the contract's name) | no | the config module (`releaseCheck` on the resolved plane object); applied by `packages/host/src/config/database-release.ts` | nothing: the mode is `enforce`. See [release check](#release-check) |

A binding in `KS_KNOWLEDGE_BINDINGS_JSON` sets `databaseUrlEnv` to `KS_AIENG_DB_COMPONENT_DSN` or `KS_BIOTECH_DB_COMPONENT_DSN` (no other value validates). `grant-reviewer --database-url-env` takes the same two names.

<a id="release-check"></a>
## Release check

Every process that opens the AI Engineer database asks it for its release (`api.database_release()`) before it starts and refuses a release it was not built for (VER-S1; rule, processes and reporting: [database release check](../features/database-release-check.md#database-release-check)). `AIENG_DB_RELEASE_CHECK` sets the mode: `enforce` (default) refuses, `warn` starts and logs the verdict, `off` does not ask. Any other word, an empty value included, fails the load with `AIENG_DB_RELEASE_CHECK must be enforce, warn or off`. The range is the version of the installed `@aiengineer/database-contract`; it is not a variable. Check other consumers independently. This setting does not configure Mission Control. A process on the `BIOTECH` plane never reads it. A database without the `api` schema does not hold the AI Engineer contract (a disposable database with only the verification component, as in Mission Control drills): the verdict is `not_applicable` and the process starts in every mode, so such a target needs no setting.

## Isolated AI Engineer development

Use the [shared cloud procedure](CLOUD.md) from the four checkouts. The launcher creates task-local configuration for the API, durable worker, executor and signed workflow. It passes no hosted credentials or provider keys. The private disposable database has separate runtime, component and lab journal logins. Only the runtime login can ask `api.database_release()`. The paired release check requires the same explicit loopback port and database before using that login. Every component transaction also checks its own installation and migration digest.

## Cloud deployment

Set exactly these names in the host environment (for AWS, the secret JSON keys in `infra/aws`: `DatabaseSecretArn` -> `KS_AIENG_DB_RUNTIME_DSN`; `WorkerRuntimeSecretArn` -> `KS_AIENG_DB_URL`, `KS_AIENG_DB_SECRET_KEY`). Remove the earlier names from the host; they are ignored. The AWS template does not set `AIENG_DB_RELEASE_CHECK`, so a deployed process enforces the [release check](#release-check). Mission Control's generated executor env must emit `KS_AIENG_DB_COMPONENT_DSN` / `KS_BIOTECH_DB_COMPONENT_DSN` and matching `databaseUrlEnv` values.

## Test-only variables

Use [offline replay](../AGENTS.md#run) without any database inputs. The [disposable admin helper](../packages/knowledge-db-contract/src/disposable-admin.ts) belongs to isolated provisioning. It rejects remote hosts. Retired integration harness settings are outside this gate.
