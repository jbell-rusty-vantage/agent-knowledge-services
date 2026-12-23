# Next session: make the eve agent fully dynamic, then prove it on the biotech fixture

> **Vercel update (2026-12-16).** Both Vantage projects were deleted. Treat hosted URLs and deployment instructions below as historical. See the [current deployment guidance](README.md).

Rewritten 2026-11-24 at John's direction. **The first priority is a contract-driven agent.** One eve deployment, reused for any task, takes every capability as input: instructions, top-level skills, MCP servers, and subagents, with each subagent's own instructions, skills, MCP servers and model. Go deep and work at the level of Mission Control. Read the eve docs, source and community, prototype, and prove it.

**Second:** test the new contract by finishing the biotech fixture. That means round-3 ingestion of the verified evidence, the schema-gap proposal, and the retrieval experiments. Drive it only through contract input, with nothing hand-coded for biotech.

Start from the [README](README.md#how-a-mission-runs), the [coordinator plan](COORDINATOR.md#status-and-decisions) and the [results](results/README.md).

## Overnight handoff

The dynamic contract was deployed on Vantage. Sonnet 5.5 and GPT 6.2 Sol exercised scoped skills, MCP, hidden roles and an active session revision on the funded loopback host. The older baseline below describes the starting state of this session.

On the Biotech graph, the next owner decision is the exact round-three batch. The planner accepted all 573 quoted occurrences and 83 typed proposals. The pre-approval retrieval benchmark has 216 independently scored answers. W2 passed a tagged disposable replay, with differences from W1 assertion identities. After batch approval and effect verification, rerun the same retrieval controls. The live paired write comparison still needs approved isolation and cleanup. Gateway spend reconciled at USD 7.9311014. [Experiment](results/r3-forms-experiment/report.md#outcome) · [Approval draft](reviews/batch-r3-1/README.md#decision)

## Contents

- [Where things stand](#where-things-stand)
- [Rules](#rules)
- [Part A: the dynamic agent contract](#part-a-the-dynamic-agent-contract)
- [Part B: prove it on the biotech fixture](#part-b-prove-it-on-the-biotech-fixture)
- [Finish](#finish)

## Where things stand

Commits: KS `3f9c99f`, `0bb6ba4` and BKS `179f50c`, `a5198f9`, all unpushed.

**Former deployments (historical)**

| | Value |
| --- | --- |
| Agent | `https://belllabs-eve-research.vercel.app` (eve 1.3.0, Vercel project `belllabs-eve-research`, team Vantage) |
| Agent credentials | `BellLabs/.secrets/eve-research.env` |
| CLI | `node scripts/mission.mjs start\|watch\|say\|pull` |
| BKS executor | `https://bks-executor.vercel.app`, release v2.3.0; env reproducible with BKS `scripts/vercel-executor-env.mjs --push` |
| Executor tokens | `.secrets/bks-executor.env`: reader, planner, writer, and `eve-cypher` (admin, direct Cypher) |
| Graph | Aura `8032ec07`: 558 nodes, 1,458 relationships after batch `r2-batch-1` |

**What is dynamic today.** The mission spec (`agent/lib/mission-schema.ts`, sent to `POST /missions`) supplies:

- the brief: objective, criteria, entities, questions, instructions, outputs;
- skills: a library name, inline content or a URL;
- MCP servers: a URL with `${ENV}` secrets drawn from an allowlist;
- the model, effort, budget and compaction point;
- roles.

**What is static today:**

- **Roles.** They are personas of one declared `specialist` subagent. That subagent is a static `defineAgent` with only a dynamic model, so its description is fixed, it cannot be hidden, and it has the same tools and sandbox for every role.
- **MCP servers.** They are mission-wide, and every role gets all of them.
- **Tools.** TypeScript files.
- **Sandbox images.** Fixed per declared agent. The spec's `sandbox` field is ignored; it was never wired.
- **Spec caching.** The spec is memoized per session, so a running session never sees an updated spec.
- **Old sessions.** Running sessions stay on their old deployment after a redeploy.

**Why the specialist is static.** A dynamic subagent config needs an AI Gateway model id string, and the Vantage team's Gateway has **no credits**. Models therefore run direct on Anthropic, as model instances. This is the main design constraint; see [A2](#part-a-the-dynamic-agent-contract).

## Rules

- **Spend.** Ask John before any spend beyond a mission cap. Keep test missions at $1–3 with Haiku or Sonnet low effort, and state totals up front.
- **Graph writes.** Intent writes go only through BKS `scripts/apply-approved-batch.mjs` with John's approval. Direct Cypher writes go through `graph_cypher`; the executor rolls back any delete, and `graph_cypher_delete` waits for John's approval.
- **Never write** the AI Engineer graph `4773dc72`.
- **Hooks.** Never override `core.hooksPath`. KS hooks live in `.git/maintenance/hooks`.
- **Other sessions' work.** The BKS tree holds another session's uncommitted source-intake work: `apps/intake-api`, `packages/source-intake`, ADR 0006 and 0007, and 7 root files. Leave it alone.
- **Deploys.** Run `node scripts/sync-graph-workspace.mjs` before deploying eve, and start new sessions after a redeploy.

## Part A: the dynamic agent contract

**Goal:** an `eve-agent-contract.v1`, the successor of the mission spec. Any task becomes one JSON input to one deployment.

**A1. Research first, and write down what you find.** Read and record, in `docs/DYNAMIC-CONTRACT-RESEARCH.md`, what eve 1.3.x allows. Sources:

- the eve docs in `node_modules/eve/docs`: `guides/dynamic-capabilities`, `subagents/index`, `guides/remote-agents` (dynamic remote agents), `tools/workflows` (`ctx.agent(name, { model })`), `connections/openapi`, `extensions/index`, `experimental/custom-skills`, `sandbox/index`, `agent-config` (dynamic models and selection objects);
- the source on GitHub (`vercel/eve`), its issues and changelog;
- community write-ups, for example the Zack Proser fleet posts and the `coleam00/eve-analyst` repository;
- the Vercel KB guides.

Answer these, each with a citation:

1. Can one declared subagent shell resolve its instructions, skills, MCP connections and model per role at runtime? Today it can partly, through the `[mission:<id> role:<r>]` marker. What is missing to make it complete?
2. Can a fixed pool of generic subagent slots (`agent_1` … `agent_N`) each return `defineAgent({ description, model })` from the contract, or `null` to hide? Then the parent sees exactly the contract's subagents, by description. Does a dynamic config strictly need a Gateway model id, or can it use a model instance through `defineModel`?
3. Can a contract role point at a remote eve deployment (`defineDynamic` returning `defineRemoteAgent({ url })`)? That gives roles different tools and sandboxes. This is also the fallback John named: several maintained agent profiles, chosen and exposed per contract.
4. How can tools come from the contract? Options: per-role MCP, dynamic OpenAPI connections, and dynamic tools that wrap an HTTP endpoint with a JSON schema.
5. How can a sandbox be chosen per contract? Options: `open()` options from the contract (resources, network policy, env), and a choice among prepared environments.
6. Can a running session take an updated contract? Options: a memo key that includes a contract version, or a new session.
7. What do Vercel Workflows add (`defineWorkflowTool`, `"use workflow"` and `"use step"`)? Durability is already there; eve sessions run on Vercel Workflow. Consider deterministic phases such as plan, then approve, then apply.

**A2. The Gateway decision.** Ask John early, because it shapes A3. The two options:

- **(a) Add AI Gateway credits.** This is recommended if research confirms that dynamic subagent configs and `ctx.agent` model overrides need Gateway ids. It also brings back the Gateway's web search and real `costUsd`.
- **(b) Stay direct on Anthropic.** Keep static shells with dynamic models and accept fixed descriptions.

Price the choice (Gateway pass-through cost against direct cost) before asking.

**A3. Build the contract** (`agent/lib/contract-schema.ts`; keep the mission spec as a compatible subset or migrate it). It covers:

- **Top level:** instructions (the brief plus free text and URLs), skills (library, inline, URL, and published skill packages if eve supports them), MCP servers, OpenAPI connections, model, budget, compaction, sandbox.
- **`subagents[]`:** for each one, name, description, instructions, skills, MCP servers, OpenAPI connections, model and effort, sandbox profile, `exposed: true|false`, and `kind: local-slot | remote` (with a URL and auth reference for remote).
- **Secrets:** still referenced by environment variable name through an allowlist. Document how a contract asks for a new secret; that needs an owner action.

Implement it with what A1 proves possible. Remove the persona-marker workaround if slots or a better mechanism replace it.

**A4. Tests and proof.** Unit tests for the schema, the resolution and the secret allowlist. Then two cheap live missions, Haiku at about $1 each, that demonstrate:

- a subagent that exists only in the contract, with its own MCP server that others do not get;
- a hidden subagent (`exposed: false`);
- a skill supplied inline to one subagent only;
- an instruction change from one mission to the next with no redeploy;
- if A1 allows it, a contract update reaching a running session.

Record the stream evidence: which tools and skills each session saw.

**A5. Mission Control seam.** Update `clients/python/eve_missions.py` to submit contracts. Document the contract in `README.md`, so Mission Control or a Claude Code harness can compose agents from data.

## Part B: prove it on the biotech fixture

Run every step as a contract submitted at runtime: the instructions, skills, subagents and MCP servers all come from the JSON, with no biotech-specific code changes. If something needs code, the contract is incomplete; fix Part A.

1. **Round-3 ingestion** (cap about $5). Ingest the rest of the gate-resolved claims from the two round-2 ledgers. Pass them to the mission as inline skills, or add a read-only `missionRef` to `ledger_read`. Include:
   - NCT, PMID and DOI attached with `identifier.attach`;
   - `validFrom` taken from source publication dates;
   - investors, study arms, doses, sponsors and FDA/GRAS records;
   - both sides of every contradiction;
   - the Everlywell qualifiers (`valuationBasis`, `businessModel`).

   Plan with `graph_plan` until applicable. Build the approval draft in `reviews/batch-r3-1/`. Then get John's approval and apply.
2. **The intent versus direct Cypher experiment**, for reads and writes (John, 2026-11-24). The arm is live: the `graph_cypher` and `graph_cypher_delete` tools and the steward's `cypher-arm` phase.
   - **Reads:** R1 typed intent, R2 catalog template, R3 agent-written Cypher, over the 72 fixed questions (`fixtures/r2-retrieval-2.json`). Score correctness, evidence, abstention and agent cost.
   - **Writes:** W1 intents against W2 direct Cypher, on the same claim set. Score schema conformance (`bks kg schema-check`), evidence completeness, idempotence, identity, expressiveness and cost.
   - **Isolation for W2:** decide before running it. Either (a) a second free Aura instance from John, or (b) the same graph tagged `cypherArmRun` and cleaned with an approved delete.

   Write `results/r3-forms-experiment/report.md`.
3. **Schema-gap proposal** from `results/*/schema-gaps.jsonl` and the scorecard misses. The candidates: a compare-at price, a test-to-lab link with CLIA number, cumulative funding, OutcomeChange, an INVOLVES role qualifier, and bounded amounts. Use the format of BKS `docs/plans/bio-computation-2026-11/PROPOSAL.md`. John decides.
4. **Query catalog:** add value columns to `K/Q-K-15`, plus organization-centred and status templates. Each needs EXPLAIN on a disposable Neo4j, after a memory-headroom check.
5. **Rerun retrieval** on the same 72 questions and compare with the baseline:

   | Arm | Baseline answer_correct |
   | --- | --- |
   | S1 typed reads | 0.58 |
   | S2 catalog templates | 0.22 |

   Pull every mission into `results/` and update `results/README.md`.

## Finish

- Commit both repositories with explicit paths and hooks as configured.
- Update `COORDINATOR.md`, the README, and the memory notes `ks-eve-research-agent` and `eve-research-agent`.
- Run `check_links.py` on every Markdown file you touched.
- Report to John against these points:
  - what is now dynamic and what is still static, and why;
  - the Gateway decision;
  - the fixture results;
  - spend.
