# Knowledge Services feature map

Start with [the request and evidence path](../docs/CODE-MAP.md), [state and recovery rules](../docs/VOCABULARY.md) or the [operation index](../docs/REFERENCE.md#operations). Look up a K1 ID there to find host, wire route, CLI spelling and retained call count. The [version manifest](../packages/contracts/versions/1.0.0.json) adds exact principals, required action, capabilities, schemas and public MCP group. A registered operation can still refuse the caller.

## Current proof from a built checkout

- `./dev replay` compares 137 retained transport replies, the matrix and candidate. Then it checks independent readback, citation bytes, release refusals and the K01 budget error. `./dev replay --mismatch` must fail on line 1. Keep the original evidence.
- `node --import tsx scripts/check-operation-registry.mjs` checks the registry against handlers, contract and baseline. `node --import tsx scripts/checkpoint-1.mjs` tests catalog parity with disposable loopback listeners. `corepack pnpm examples:verification` tests captured bytes, deterministic verification and a recorded judge offline.
- [Repository gate and prerequisites](../AGENTS.md#run). All examples here leave installed database behavior and real mission qualification open.

## Find an operation

| K1 verb and entry count | Where to follow the request | Proof boundary |
| --- | --- | --- |
| `system` (5), `operation` (22) | [API, MCP and CLI](platform-api-mcp-and-ks.md), [signed executor](../apps/verification-executor/src/knowledge-operation/http.ts) | Registry and parity checks. The retained protocol caller has no configured service. |
| `discover` (7), `inspect` (12), `convert` (3) | [Source identity](capture-and-registration.md), [capture registration](../packages/knowledge-db/src/capture/register.ts) | Local CLI example. Remote acquisition and DB grants need separate proof. |
| `verify` (15), `assert` (4) | [Verification and admission](verification-and-admission.md), [parser admission](../packages/application/src/verification/admission/verification-admission.ts) | Deterministic examples and candidate replay. Registration grants no publication rights. |
| `schema` (4), `ingest` (9) | [Executor](executor-and-knowledge-cli.md), [statement admission](../packages/knowledge-db/src/ingestion/admission.ts) | See the separate path journal in the code map. The replay has no database. |
| `retrieve` (15), `evaluate` (6) | [Search](retrieval-and-search.md), [evaluation](evaluation.md), [support](../packages/persistence/src/retrieval-evidence.ts) | Simulated storage and readback exercise digest and rank limits. |
| `transform` (14) | [Jev](jev.md), [preparation](../packages/preparation/src/index.ts) | Tool registration and fixture jobs. No remote model. |

## Historical walkthroughs and feature notes

> **Archived:** the Checkpoint 2, 3 and 4 replays and the profile-dependent schema checks are bound to release 0.12.0. They are kept as records, not gates. See [fixtures/ARCHIVED-CHECKPOINTS.md](../fixtures/ARCHIVED-CHECKPOINTS.md).

| Feature | What a user gets | Proof |
| --- | --- | --- |
| [Add a domain](add-domain.md) | Try a neutral profile, change its grants and compare six ports on AI Engineer and Biotech | `node --import tsx scripts/check-binding.mjs` |
| [Checkpoint 4 walkthrough](checkpoint-4.html) · [Guide](checkpoint-4.md) | Compare three jobs, change a capability and reopen evidence across corrected revisions | `node --import tsx scripts/checkpoint-4.mjs` |
| [Checkpoint 4 groundwork](domain-retrieval.html#outputs) | Reopen two scoped evidence selections across four output revisions | `node --import tsx scripts/domain-evidence.mjs` |
| [Domain retrieval walkthrough](domain-retrieval.html) · [Test guide](domain-retrieval.md) | Trace frontier API, SDK and workflow evidence or compare a supplement label to a trial arm | `node --import tsx scripts/check-domain-retrieval.mjs` |
| [Checkpoint 3 walkthrough](checkpoint-3.html) · [Lab guide](checkpoint-3.md) | Compare scoped selection, route losses, guarded decision calls and early examples | `node scripts/checkpoint-3.mjs` |
| [Scoped directory](checkpoint-3.md) | Search by mission or question, expand pinned IDs on MCP and in a copied workspace | `node --import tsx scripts/check-directory.mjs` |
| [Schema navigation](executor-and-knowledge-cli.md#dated-release-note--k1-110-candidate) | Find a dated fact and inspect its scoped signature | `node --import tsx scripts/check-schema.mjs` |
| [Checkpoint 2](checkpoint-2.html) · [Binding and rank](retrieval-and-search.md#checkpoint-2) | Read as of two clocks, check a receipt and trace a question to history SQL | `node scripts/checkpoint-2.mjs` |
| [Capture and registration](capture-and-registration.md#capture-and-registration) | Fetch or upload a source, keep it as an immutable capture, make it quotable | Removed suite · no standalone gate |
| [Verification and admission](verification-and-admission.md#verification-and-admission) | Deterministic and semantic verification, policy admission, the governed claim chain | Removed suite · no standalone gate |
| [Retrieval and search](retrieval-and-search.md#retrieval-and-search) | Policy-scoped hybrid search that returns evidence packets | Removed suite · no standalone gate |
| [Verification executor and the `knowledge` CLI](executor-and-knowledge-cli.md#verification-executor-and-the-knowledge-cli) | The schema workspace, bounded reads, ingestion and the chain over CLI, MCP and HTTP | Removed suite · no standalone gate |
| [Platform API, MCP and `ks`](platform-api-mcp-and-ks.md#platform-api-mcp-and-ks) | The platform's catalogued operations over HTTP, MCP and the `ks` CLI, run by the durable worker | [Offline replay](../AGENTS.md#run) |
| [Evaluation](evaluation.md#evaluation) | Retrieval evaluation datasets, verification benchmarks, the consumer-surface scorecard | Removed suite · no standalone gate |
| [Jev decisions](jev.md#jev-decisions) | Closed-choice decision jobs on a local queue with bounded workers | Removed suite · no standalone gate |
| [Database release check](database-release-check.md#database-release-check) | A configured AIENG host checks the installed range at startup in enforce mode | Offline verdict cases in `./dev replay` |

How the features fit together is explained in the concept docs ([knowledge index](../knowledge/index.md#find-the-relevant-concept)). Database
variables and the local-by-default rule are in [ENVIRONMENT](../docs/ENVIRONMENT.md#plane-selection).
