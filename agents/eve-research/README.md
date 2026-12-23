# Eve research agent

> **Vercel update (2026-12-16).** The owner reported deleting `belllabs-eve-research` and `bks-executor` from Vantage. Do not use the former URLs or deploy either project under Overton’s Vercel account until requested.

The Eve research agent accepts a versioned JSON contract per mission. Vercel Eve 1.3.0 supplies durable sessions, delegation, connections, skills and sandboxes. Mission Control can call the HTTP API using the Python client. The adapter into a Mission Control execution lane is still open. [Python client](clients/python/eve_missions.py) · [Framework findings](docs/DYNAMIC-CONTRACT-RESEARCH.md#runtime-boundary)

The [biotech trial-screen fixture and offline handoff](docs/BKS-FIRST-SCREEN.md#review-the-contract-locally) show how to compose a parent and three scoped subagents from first-party PubMed and ClinicalTrials.gov skills, a frozen candidate set and an OpenAI Decisions rubric.

## How a mission runs

Submit an authenticated contract to `POST /missions`. The channel validates the contract and saves a SHA-256-addressed revision in private Blob storage. Each delivery carries the mission ID and revision in its authenticated attributes. Local children inherit that identity. The agent resolves capabilities from that revision on ordinary model calls. A new mission ID starts a separate conversation.

`POST /missions?restart=1` with the same ID publishes a revision and sends an update to that session. Earlier deliveries retain their own revision. You can change instructions, skills, allowed tools, connections, exposure and the lead model. Use a fresh mission for different child identities, child models, remote destinations or sandbox resources. Existing child conversations and sandboxes retain their state.

## Mission spec

Set `schemaVersion` to `eve-agent-contract.v1`. Supply `id`, `title`, `objective` and `successCriteria`. The proof fixtures show the exact request body for two different missions. [Proof A](fixtures/contract-proof-a.json) · [Proof B](fixtures/contract-proof-b.json) · [Contract fields](agent/lib/contract-schema.ts)

| Field | Behavior |
| --- | --- |
| `instructions`, `instructionUrls`, `entities`, `questions`, `outputs` | Build the lead brief. Text at HTTPS instruction URLs is resolved at runtime. |
| `tools` | Select compiled tools by name per role. Provide `save_artifact` when a role must deliver a file. It accepts content or a sandbox file under /workspace. |
| `skills` | Use a library entry, inline content with optional sibling text files, or an HTTPS URL. A role receives its own list. |
| `mcpServers`, `openapi` | Select independent connection sets for the lead and each local role. OpenAPI takes a document or URL, base URL and allowed operations. |
| `subagents` | Up to four ordered entries. A local role has a name, description, instructions, skills, tools, connections, model/effort, sandbox and exposure. Fixed Eve tool names are agent_1 through agent_4. Choosing the prepared graph-workspace profile binds the graph-steward tool. A remote entry uses remote_1 through remote_4, a URL and optional tokenEnv. Its deployment owns its prompt, tools and model. |
| `model`, `budget`, `compaction` | Each local agent selects a model ID, reasoning setting and optional billing route. The token threshold controls the effective compaction window. Eve checks usage at model-call boundaries. Delegated usage can arrive later. |
| `sandbox` | CPU and allowed outbound domains apply at creation. The lead uses the compiled research environment, a general local slot uses a plain environment, and the graph profile uses the pinned workspace. |
| `readMissions` | Explicit prior mission IDs for read-only ledger and capture metadata. Artifact writes always use the active mission. |

### Model routing

Set `model.route` independently on the parent and each local subagent. Omit it to use Gateway, or choose `direct-openai` or `direct-anthropic` with a matching model ID. For example, the following child uses the deployment’s OpenAI account:

```json
{ "id": "openai/gpt-6.2-sol", "route": "direct-openai", "reasoning": "low" }
```

The complete example calls a direct OpenAI child from a direct Anthropic parent. Submit it to the ordinary missions endpoint. Start a fresh mission to change a child’s model or route. A remote Eve deployment owns its own routing. [Example contract](fixtures/direct-providers.json)

Direct routes require `OPENAI_API_KEY` or `ANTHROPIC_API_KEY` on the server. Admission returns HTTP 503 with the missing variable names if a selected credential is absent. A provider refusal fails that call. Gateway continues to use project OIDC or `AI_GATEWAY_API_KEY`. A mission that mixes direct and Gateway routes uses the token-based budget estimate because direct charges are billed by the provider.

The loopback fixture used scripted provider HTTP responses and synthetic keys. Eve called the Anthropic parent, delegated to the OpenAI child, and delivered the child’s marker back to the parent. The transport tests exercise both providers at both levels and a 401 response. Native provider web search on direct children remains unqualified; Eve can offer a Gateway-specific search tool when a child uses a durable string model ID. [Loopback observations](results/direct-model-routing/loopback.json) · Transport tests

### Secrets

A service operator sets an MCP or OpenAPI credential on the deployment, adds its name to `EVE_ALLOWED_SECRET_ENVS`, and binds it to its allowed HTTPS origins in `EVE_SECRET_ORIGINS`. For example, the configuration value for a test server would be `{"DOCS_TOKEN":["https://docs.example.org"]}`. A contract references the variable through `tokenEnv` or an MCP header placeholder. Direct model routes read the provider credentials separately on the server. Remote credentials and budgets belong to the remote deployment.

### Existing missions

The legacy role-marker format remains readable. Delegated legacy fixtures now explicitly select Gateway when submitted to this deployment. A request for a direct-provider legacy child returns HTTP 400 because Eve serializes dynamic child configurations with string model IDs. Existing sessions on older deployments can finish there.

## Research method

The optional research protocol skill text is in `agent/lib/skill-library.ts`. It deliberately does not imitate a human analyst; it uses what an agent does better.

- **Fixed slots, not prose.** Every entity is researched against the same slot schema, such as the company dossier or the evidence map. Results are then comparable and gaps are visible.
- **Parallel fan-out.** There is one specialist per entity or compound, and all start before any is awaited.
- **Saturation stopping.** A slot is closed when three distinct queries add nothing new, or when a primary source answers it. Queries vary over aliases, product names, executives and synonyms, across at least two search engines (Exa, Tavily, Firecrawl).
- **Source hierarchy.** The order is: primary records (filings, regulators, registries, peer-reviewed papers), then trade press, then everything else. Every claim carries a corroboration level: `primary`, `two_independent`, `single_secondary` or `company_only`.
- **Adversarial verification.** A verifier role tries to falsify the claims that drive conclusions: money, dates, approvals, efficacy and certifications.
- **Honest gaps.** "Not found after N queries" is a result, recorded with the queries tried.
- **Trial science.** The `trial-appraisal` skill covers:
  - PICO;
  - RoB 2 risk of bias;
  - registered versus reported primary outcome (outcome switching);
  - completed trials with no results;
  - surrogate versus clinical endpoints;
  - dose versus commercial dose;
  - sponsor and conflicts of interest;
  - effect sizes (Hedges g, risk ratios);
  - random-effects meta-analysis (DerSimonian-Laird with I², tau² and leave-one-out) where three or more comparable trials exist. That runs in the sandbox with `tools/meta.py` (no dependencies; NumPy, SciPy and statsmodels are also installed).

  Each claimed benefit is graded supported, suggestive, unsupported or contradicted.

Typed source tools: PubMed (E-utilities), ClinicalTrials.gov API v2 (including posted results), Europe PMC, openFDA (CAERS supplement adverse events, 510(k), recalls) and SEC EDGAR full-text search.

## Operate it

Run from this directory with Node 24. The CLI reads the service URL and bearer token from the owner's Eve credential file.

```sh
npm test
npm run typecheck
node scripts/sync-graph-workspace.mjs
npm run build
```

The following commands document the former hosted workflow. Skip them while deployment is deferred.

```sh
npx eve deploy --non-interactive --yes
node scripts/mission.mjs start fixtures/contract-proof-a.json
node scripts/mission.mjs watch contract-proof-a-20261123 20
node scripts/mission.mjs pull contract-proof-a-20261123 .missions/proof-a
```

The Python seam accepts `EveMissions.from_env().submit_contract(contract)` and `submit_contract(revised_contract, update=True)`. Authenticated status, event stream and file reads are available through the same client. Store raw pulls outside Git. The fixture composer builds either cohort from previously captured evidence. Run `node scripts/compose-r3.mjs ingestion dx OUTPUT [CAPTURE_STORE]` or substitute `retrieval` and/or `science`. Both phases use the ordinary mission endpoint. [Coordinator](COORDINATOR.md#status-and-decisions) · [Results](results/README.md)

## Known limits

Slot count, native tool implementations, browser extension, available prepared environments and installed packages are deployment inputs. A contract can supply packaged skill files, while installing a new executable extension requires a build. The sandbox and built-in Eve tools have their own capability boundary. The `tools` list governs the application's named tools. The stored contract is capped at 900,000 UTF-8 bytes to fit Eve's per-definition memo limit.

Eve checks aggregate usage after incurred calls, and an approved continuation opens another usage window. Search, sandbox and hosting charges have their own meters. Ledger files are per session. Two parallel writes by the same session can race. Planner success and retrieval results are reported separately from authorization to apply graph changes.


Graph roles can request the full response of a typed or catalog read in a sandbox file using graph_read with sandboxPath. The graph_plan tool returns each proposal ID, disposition, reasons and warnings, including held proposals after the first 60. The approval draft uses exact bytes and a separate human approval record.

## Fixture and deployment proof

Both requested models ran as lead and child with different role-local capabilities, and a later contract revision changed an existing session. The former Vantage API enforced authentication and validated contracts. Its Gateway identity returned a credit error. The completed funded proofs used a loopback Eve host. [Dynamic proof outputs](results/README.md#dynamic-contract-proofs) · [Biotech experiment and costs](results/r3-forms-experiment/report.md#spend-and-deployment)
