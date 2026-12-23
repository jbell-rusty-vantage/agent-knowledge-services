# Coordinator plan: from research to graph to evaluation

> **Vercel update (2026-12-16).** Both Vantage projects were deleted. Treat hosted URLs and deployment instructions below as historical. See the [current deployment guidance](README.md).

Written 2026-11-23 from the Mission Control coordinator's seat. This page states:

- the agent profile I chose;
- the lifecycle each mission runs, from Knowledge Services capture to biotech-graph ingestion, retrieval, traces and evaluation;
- what is built now and what is blocked.

The machinery is described in the [README](README.md#how-a-mission-runs).

## Contents

- [Agent profile](#agent-profile)
- [Lifecycle](#lifecycle)
- [Retrieval experiments](#retrieval-experiments)
- [Mission ladder](#mission-ladder)
- [Traces and evaluation](#traces-and-evaluation)
- [Status and decisions](#status-and-decisions)

## Dynamic contract checkpoint

The versioned contract replaces persona markers for new missions. Sonnet 5.5 and GPT 6.2 Sol each ran as lead and child in Eve 1.3.0 using the funded Gateway credential in a loopback process. Both child scopes discovered their private skill and Microsoft Learn connection. A subsequent revision in the same session withdrew the slot and changed the instruction word. The linked production deployment accepted the contract but its project Gateway identity returned a credit error on the first call. The Mission Control execution-lane adapter remains open. See the [contract](README.md#mission-spec) and [mission results](results/README.md).

The round-three approval draft covers all 573 source-quoted occurrences and nine typed intents. The same 72 questions ran through three scored arms on the pre-approval graph. The next proof is the post-apply replay. The paired write test has a disposable W2 result and W1 planner evidence. Gateway spending across the overnight work totaled USD 7.9311014. [Forms experiment](results/r3-forms-experiment/report.md#retrieval) · [Approval draft](reviews/batch-r3-1/README.md#decision)

## Agent profile

| Part | Choice | Why |
| --- | --- | --- |
| Runtime | eve 1.3.0 on Vercel (durable sessions, Workflow, Vercel Sandbox) | Long missions survive restarts and redeploys; one deployment serves every mission |
| Lead | Claude Sonnet 5.5, effort high | Plans, delegates, verifies and synthesizes over a large context, at Sonnet cost |
| Specialists | Claude Sonnet 5.5, effort medium; roles from the spec (entity-researcher, science-auditor, evidence-mapper, trial-appraiser, claims-checker, verifier) | Parallel slot-filling with the same schema for every entity |
| Graph steward | Claude Opus 5.5, effort high, dedicated subagent | Schema reasoning is the hardest judgment and uses few tokens |
| Verification | The Knowledge Services `knowledge-verify` CLI (published contract, `pack:sandbox` tarball), installed in every research sandbox | Capture custody (content digests, provenance) and the deterministic quote gate (`text_quote`, exactly one occurrence) without reimplementing KS |
| Search | Exa and Tavily MCP (two engines); typed PubMed, ClinicalTrials.gov v2 (posted results), Europe PMC (full text), openFDA, SEC EDGAR full text | Saturation across independent providers; primary records first |
| Reading | Plain capture (HTML to markdown); `@eve/agent-browser` (Chromium in the sandbox) for JavaScript pages; PDF download with executor conversion, falling back to `pdftotext` | Prices, test menus, label panels and regulator UIs often need a browser |
| Analysis | Python stats stack in the sandbox; `tools/meta.py` (Hedges g, DerSimonian-Laird, I², leave-one-out) | Trial science runs as code, not prose |
| Schema | biotech-schema-v2.3.0 workspace materialized in the steward's sandbox, with the bundled `bks-schema` CLI, the `biotech-knowledge-intent.v2` validator and the BKS skills, bound by `BINDING.json` | The steward reads the same cards, rules and patterns the BKS executor enforces |
| Memory | Mission store (private Vercel Blob): spec, ledger, mirrored captures, artifacts, schema gaps | Nothing depends on the conversation surviving compaction |
| Compaction | At 160k tokens per mission (lead and specialists), with ledger-first writing | Prompts stay fast; compaction cannot lose evidence |
| Budget | Token-priced cap per mission over the whole delegation tree | Pauses, never overspends; a continuation is an explicit decision |

Not chosen now:

- **Firecrawl.** The key returns 401; it comes back when a new key exists.
- **Unstructured.** The host is reachable but the upload timed out. KS already routes Unstructured as a managed fallback behind Docling, and that belongs to the KS worker, not the agent.
- **Docling.** It is local Docker only and has never run live.

## Lifecycle

| # | Stage | Who | Output | Gate |
| --- | --- | --- | --- | --- |
| 1 | Mission design | Coordinator | Mission spec (objective, success criteria, roles, budget, schema release) | Spec validates (zod) |
| 2 | Graph pre-flight | Graph steward | `graph/preflight.md`, read slice; the slots researchers must fill | Uses workspace cards and patterns; records what the graph already knows |
| 3 | Research | Specialists | Captures; ledger sources and claims | Depth floor; **KS quote gate** on every claim (resolved, ambiguous or not_found) |
| 4 | Verification | Verifier, science auditor | Confirmations, contradictions, independence verdicts | Two independent or primary sources for driving claims |
| 5 | Synthesis | Lead | Report, matrix, insights, **directions** | Only gate-verified claims stated as fact |
| 6 | Ingestion selection | Graph steward | `graph/ingestion-plan.md`, write slice, schema gaps | Card paths cited; misfits become `schema-gap.v1` records |
| 7 | Intents | Graph steward | `graph/intents/*.json` (`biotech-knowledge-intent.v2`) | Offline validator (the real BKS zod contract); then executor `plan` |
| 8 | Admission and write | BKS executor plus admission witness | Graph effects and receipt | Plan, witness, apply, verify-effects; agents never admit their own effects |
| 9 | Retrieval experiment | Graph steward | `retrieval/questions.jsonl`, `runs.jsonl`, `scorecard.md` | Fixed question set, gold answers from verified claims |
| 10 | Evaluation and traces | Coordinator | Mission scorecard; schema-change proposals | Feeds the next mission and the schema-evolution loop |

Stages 1–7 and the design half of stage 9 run today. Stage 8 and executing stage 9 wait on the [decisions](#status-and-decisions).

## Retrieval experiments

The method lives in the `retrieval-experiment` skill. Its core:

- **Hold the question set fixed and vary one thing at a time:** the query strategy, the schema slice or the ingestion pattern.
- **Eight question classes:** lookup, relation, multi-hop, aggregate, temporal, provenance, contradiction and absence. Absence questions score correct abstention, which is what keeps a graph honest.
- **Three question sources, labelled:**
  - claim-derived (algorithmic: every verified claim becomes a question with its gold answer and gold evidence);
  - template-derived (the schema's competency questions instantiated with mission entities);
  - analyst questions, written with their gold answers before retrieval runs.

  Paraphrases test robustness.
- **Three strategies:** S1 is typed reads with catalog templates through the BKS executor. S2 is model-written Cypher constrained to the slice. S3 is a hybrid with text search over sources.
- **Metrics:** answer correctness, evidence recall, citation precision, abstention, contradiction surfaced, cost and latency. Report them per class.
- **Failure analysis:** every miss is attributed to a schema or ingestion choice. Schema misses become gap records for your accept-or-reject loop.

## Mission ladder

1. **Round 2 adjudication** (now, surface plus one level of depth):
   - [r2-dx-adjudication](fixtures/r2-dx-adjudication.json): eight diagnostics companies, covering corporation, products and the science behind each test.
   - [r2-supplement-science](fixtures/r2-supplement-science.json): six compounds, RCTs from full text and registry results, pooled where possible, with verdicts for each selling company.
2. **Directions:** every mission ranks 5–8. The kinds are:
   - **story:** for example, a consolidation roll-up and what the acquirer buys;
   - **breakthrough trail:** follow a result from first paper through replications and trials to products;
   - **contradiction:** a conflict that changes a conclusion;
   - **regulatory:** pressure or an approval path;
   - **market structure:** consolidation, funnels, pricing.

   You pick; each becomes a mission spec.
3. **Deep missions** start from a chosen direction, using the graph as memory: pre-flight reads what earlier missions ingested.

## Traces and evaluation

- **Traces:** eve records every session, turn, model call, tool call and delegation (`/eve/v1/session/:id/stream`, and Agent Runs in the Vercel dashboard for this project). The mission store keeps the durable evidence trail: capture, then claim with gate result, then intent, then graph effect, then retrieval run.
- **Mission scorecard** (per mission, from the store), with no data from outside the mission:
  - claims recorded and gate pass rate;
  - corroboration mix;
  - depth floor met for each entity;
  - contradictions found;
  - success criteria met, partly met or not met;
  - intents validated;
  - schema gaps;
  - retrieval metrics;
  - estimated cost.
- **Knowledge Services evaluation** (`/v1/eval-datasets`, `/v1/eval-runs`) is the destination once a KS plane is hosted. Retrieval question sets are written in a form that can be loaded there.

## Status and decisions

Built and deployed on 2026-11-23 (see the README for commands):

- the KS quote gate in the ledger;
- capture tools;
- the browser;
- the stats sandbox;
- the graph steward with the materialized workspace;
- the intent validator;
- the retrieval-experiment method;
- directions;
- the round-2 specs.

**Decided by John (2026-11-23):**

1. **v2.3.0 install:** a graph-only re-stamp, after a backup export.
2. **Executor host:** its own Vercel project.
3. **Admission:** John approves each intent batch, and a witness issuer he controls signs it.

**Implemented (2026-11-23):**

- **Graph backup.** `scripts/migration/export-graph.mjs` exported Aura `8032ec07`: 275 nodes and 755 relationships of earlier real ingestion, export digest `sha256:c78fd37f…`.
- **Re-stamp.** `scripts/graph-restamp.mjs` (BKS) checks four gates: the confirmed host, the backup, the minor-additive change class, and that the latest marker equals the parent release. It applied the 13 missing D14 DDL items and appended the v2.3.0 marker. The receipt is in `runs/release-v2/custody/restamps/`, and a rerun reports `already-current`.
- **Hosted executor.** `scripts/build-vercel-executor.mjs` (BKS) builds the executor as one Vercel Function, formerly hosted at `https://bks-executor.vercel.app` (project `bks-executor`). It is bound to v2.3.0, and six principals share the graph's one installation (`belllabs-prod/biotech/bks`). The graph steward reads with a reader token and compiles with `graph_plan` using a planner token. Planning writes nothing, and applying needs a witness.
- **Approved apply.** `scripts/apply-approved-batch.mjs` (BKS) takes a `bks-batch-approval.v1` record with John's name and the sha256 of every approved intent file, and runs nothing if any byte differs. It plans as `lead-ops`, has the lead-operated issuer sign a 45 s witness, applies, verifies effects, and writes receipts to `runs/release-v2/custody/batches/<batchId>/`.

- **Direct Cypher arm (John, 2026-11-24).** He wants direct Cypher, reads and writes, compared with the intent path. Deletes need his approval. The arm is live:
  - the executor serves `POST /cypher` for principal `eve-cypher`, and any delete is rolled back unless `allowDeletes` is set (counter-checked, capped);
  - the graph steward has `graph_cypher` and `graph_cypher_delete` (`approval: always()`);
  - the experiment design is in [NEXT-SESSION](NEXT-SESSION.md#part-b-prove-it-on-the-biotech-fixture), item 4.

The options as they were put:

1. **Install v2.3.0 on the biotech graph** (Aura `8032ec07`, a disposable target that holds the v2.2.0 DDL and no content). The installer is pinned to v2.2.0, and its wipe path also resets the Mission Control and KS schemas on biotech-db. The proposal is to back up the graph, then add a graph-only re-stamp to the BKS installer.
2. **Host the v2.3.0 BKS executor.** The only remote one is the Fly app at v2.0.2, and Fly is on hold. The proposal is a Vercel deployment of the executor (it is a Hono app) with reader and writer tokens.
3. **Admission authority.** Writes need a `bks-apply-witness.v1`, and agents never admit their own effects. The options: you approve each intent batch and a lead-operated issuer signs, or in-process admission with a grant source you control.
