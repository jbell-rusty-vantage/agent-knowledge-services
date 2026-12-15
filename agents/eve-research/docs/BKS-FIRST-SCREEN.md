# Rehearsing the biotech trial screen

The [reviewable mission fixture](../fixtures/bks-first-screen.json) holds the accepted strength-recovery question, the research and verification procedure, archived candidate identifiers, five expected deliverables and each agent’s capability list. It was prepared for the [biotech first-layer vetting cycle](../../../../../biotech/biotech-knowledge-services/docs/plans/consumer-longevity-pilot/first-screen/REVIEW.md). The original cycle uses the Codex harness. This handoff provides an Eve input for a later run.

## Review the contract locally

From `agents/eve-research`, run the composer with Node supporting TypeScript type stripping and the module’s Zod dependency installed. It reads the sibling biotech checkout, validates the result with the module’s actual `MissionSpec.parse`, and prints JSON. It does not start Eve, delegate a role, read a key, open a database, or contact a provider.

```powershell
node scripts/compose-bks-first-screen.mjs > fixtures/bks-first-screen.json
```

Set `--bks-root PATH` to point to another checkout. The composer packages the [PubMed skill](../../../../../biotech/biotech-knowledge-services/.agents/skills/biotech-pubmed/SKILL.md), [registry skill](../../../../../biotech/biotech-knowledge-services/.agents/skills/biotech-clinicaltrials/SKILL.md) and frozen input IDs from the screen. It strips human labels from the candidate list sent to the scouts. The list is an enriched replay cohort. It cannot estimate population-level retrieval recall.

The dated decision set contains 37 publication cases and three registry adjuncts. `30668199-registry` supplements the EH301 paper with intervention details from NCT03489200 and repeats the three publication predicates. NCT03635411 and NCT04050358 each use a registry rubric for actual positive enrollment, posted results and a functional outcome. Each adjunct has a separate case ID, state, source and receipt. It adds no independent trial to the roster. The fixture includes all three PubMed sensitivity queries. Preserve any future additions in a separate replay count.

## Agent scopes

| Agent | Model setting | Skills and scoped MCP activity | Output |
| --- | --- | --- | --- |
| Lead | Direct OpenAI Sol, medium reasoning | Screening rules and frozen inputs. PubMed and registry single-record retrieval for spot checks. | Reconciles the roster, search and source audit, resolves disagreements and writes the report. |
| Publication scout | Direct OpenAI Sol, low reasoning | First-party PubMed guidance and seeds. `pubmed_search`, `pubmed_get`. | Publication search pages and source-backed records. |
| Registry scout | Direct OpenAI Sol, low reasoning | First-party ClinicalTrials.gov guidance and seeds. `trials_search`, `trial_get`. | Trial design, intervention, outcome, status, linkage and watchlist evidence. |
| Decision reviewer | Direct OpenAI Sol, medium reasoning | Closed-predicate rubric and screening guidance. Proposed gateway exposes only `screen_predicates`. | OpenAI Decisions probabilities, status, digest, usage and disagreement notes. |

All four model choices, instructions, skills and connection tool allowlists are mission data. The lead uses Eve's existing sequential delegation and mission-artifact operations. No role has a graph write/read tool or a graph-workspace profile. The lead’s chat model coordinates the process. The separate adjudication operation calls the OpenAI Decisions endpoint with the fixed predicate arm and returns its own provider receipt.

## Binding this to a future Eve deployment

The fixture uses reserved `.invalid` names. The first-party BKS adapters currently expose scoped **stdio** MCP. Eve’s `McpServerSpec` accepts **HTTPS** MCP URLs. An operator must first expose and verify those scoped tools over an authenticated streamable HTTPS MCP transport. The Decisions bridge also needs implementation or an existing verified equivalent. It should accept `{state, questions}`, fix the KS arm to `openai-decisions`, impose a caller budget and return the full KS receipt or a typed failure. It needs permission to invoke billed inference but no graph or study-record mutation. The existing Jev worker MCP toolset exposes a different interface. [BKS source adapter](../../../../../biotech/biotech-knowledge-services/docs/trial-source-tools.md) · [Eve capability schema](../agent/lib/contract-schema.ts) · [KS bounded provider arm](../../../packages/jev/src/bounded-decisions.ts)

The local harness uses `node --env-file=.env apps/jev/dist/index.js decide openai-decisions TASK.json` from the Knowledge Services root. The bounded CLI’s direct OpenAI branch does not start the Jev worker service. Keep the OpenAI provider credential at that boundary. Each gateway token in the Eve contract is an environment-variable **name**. Bind it to its exact gateway origin using `EVE_ALLOWED_SECRET_ENVS` and `EVE_SECRET_ORIGINS`. The deployment’s ordinary direct-model configuration is separate. [KS CLI](../../../apps/jev/src/index.ts) · [Eve credential scoping](../agent/lib/mission-schema.ts)

For future staging, provide all three verified URLs to the composer. This command still only writes contract JSON.

```powershell
node scripts/compose-bks-first-screen.mjs --pubmed-url $env:BKS_PUBMED_MCP_URL --registry-url $env:BKS_REGISTRY_MCP_URL --decisions-url $env:KS_DECISIONS_MCP_URL > staged-mission.json
```

The proposed model budget and one-vCPU sandbox settings are editable starting values. External decision calls need separate gateway accounting. Compare the staged `tools/list` results to the allowlists and prove a single source fetch and a known decision receipt before attempting the full replay. The verified BKS query mapping uses `trials_search` with `field: "intervention"` to reproduce the dated v2 `query.intr` search. The composer packages the literal expression, this field and page size 100 for the registry scout. Retain the field on subsequent pages. The registry and PubMed displays can change after the frozen search date. Save both the historical and newly observed coverage.

The output contract is complete when the selected families, companion reports, exclusions and watchlist have traceable dispositions, and every model judgment has either a provider receipt or a recorded failure. A deployment run, runtime isolation, delegated artifact exchange and gateway integration remain to be exercised.
