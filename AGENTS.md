# Knowledge Services

## What it is and the plan in force

Turn digital sources into evidence that an independent reader can find, check and reuse. KS owns operations and admission. Mission Control runs agents. Domains supply profiles and store bindings.

Check completed Design issues and pushed source before using the sprint index for sequencing. U30 is the entry point.
[KS sprint entry](../../belllabs-design/platform/sprints/units/U30.md) · [Unit index](../../belllabs-design/platform/sprints/UNITS.md) · [Pins](../../belllabs-design/platform/sprints/PINS.md) · [Output evidence](../../belllabs-design/platform/sprints/OUTPUTS.md). Make the path from source to assertion, placement and independent readback easy to explain. Use the [shared goals](../../belllabs-design/platform/sprints/README.md) to resolve reversible gaps. Reserve real deep missions for F01–02.

## Run

Start here with Python 3.12+, Node, pinned pnpm and built workspace dependencies. PowerShell uses `./dev.ps1` for `./dev`. A bare clone lacks dependencies.

| Task | Command or boundary |
|---|---|
| Up | No dev up verb. Infrastructure needs an isolated task stack. Shared startup is excluded. |
| Run | Service launch is blocked without isolated bindings. See package.json scripts dev:api, dev:worker and dev:mcp. |
| Check | `./dev check` covers formatting, lint, boundaries, docs, retrieval and provenance. No dev test verb. |
| Offline replay | `node --import tsx scripts/replay-operation-baseline.mjs` compares retained replies, matrix and candidate. Append `--mismatch` to expect failure on line 1. Never refresh on mismatch. |
| Status | `./dev status` reports checkout pins and release policy. It cannot attest to a running database. |

## Database and stack

The plane comes from host configuration. In BellLabs see `../../_local-launchers/DATABASES.md` and `../../_local-launchers/research-ks.ps1`. The canonical staged executor on 18998 targets aieng-local (55822), with expected release 0.15.0. The research corpus uses 55722. Check live identity separately.
Compare vendor and lockfile declarations with the installed @aiengineer/database-contract package.json under each node_modules in packages/knowledge-db, packages/persistence and apps/verification-executor. Follow package links. A staged build can differ from this checkout.

## Find

Use features/ for behavior and proof, knowledge/ for concepts, docs/agents/ for source locations and skills/ for consumer procedures.
For capture identity, admission time and historical visibility start with [retrieval and evidence](knowledge/retrieval-and-evidence.md) and the [support resolver](packages/persistence/src/retrieval-evidence.ts).

## Read

[Features and proofs](features/README.md) · [code map](docs/agents/CODE-MAP.md) · [operating rules](docs/OPERATING.md) · [BellLabs implementation spec](../../belllabs-design/platform/knowledge-services/SPEC.md).

## Neighbours

From the BellLabs root, aiengineer/agent-engineer-db-contract owns aggregate releases and migrations. platform/agentic-mission-control dispatches work and issues signed requests.

## Rules

Use [private GitHub Issues](https://github.com/jbell-rusty-vantage/belllabs-design/issues) for internal work. All skills use the [configured tracker](docs/agents/issue-tracker.md) and [triage labels](docs/agents/triage-labels.md). Preserve this configuration during setup. Never infer the tracker from the implementation remote.

- Keep tenant isolation, provenance and immutable captures. Deterministic failures stand. Use published interfaces across repositories. Preserve dirty work on main.
- Default to loopback. Proofs use disposable stores only. Never write Aura 4773dc72 or expose or edit .env. Only packages/host/src/config/database.ts reads database variables. The AI Engineer contract owns its release and migrations. Remote changes require John's go.

## History

Checkpoint 2–4 fixtures and walkthroughs are [archived](fixtures/ARCHIVED-CHECKPOINTS.md). Package cleanup handoffs and earlier domain walkthroughs are historical.

<!-- BEGIN GENERATED: agent-docs -->
## Repository guide (generated)

Knowledge preparation, retrieval, evidence, evaluation, publication, and verification; API, MCP, CLI, durable workers, and parser boundaries.

Rules, OKF concept routes, code map, task routes and validation: [docs/agents/REPOSITORY-GUIDE.md](docs/agents/REPOSITORY-GUIDE.md#repository-guide). Concepts: `node .agent-docs/cli.mjs search --repo . --query "your terms"`; code map: `docs/agents/CODE-MAP.md`.

Edit `.agent-docs/config.json` to change the guide; `node .agent-docs/cli.mjs build --repo .` regenerates it and `check` reports drift.
<!-- END GENERATED: agent-docs -->
