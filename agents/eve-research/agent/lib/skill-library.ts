/**
 * Built-in method skills. A mission enables them with `{ "library": "<name>" }`; `research-protocol`
 * and `evidence-ledger` are always on. Each is a procedure the model loads on demand, so the base
 * prompt stays small and the cache stays warm.
 */

export const SKILL_LIBRARY: Record<string, { description: string; content: string }> = {
  "research-protocol": {
    description:
      "The mission research protocol: plan, fan out, saturate, verify, synthesize. Load at the start of every mission and whenever you are unsure what to do next.",
    content: `# Research protocol (agent-native)

You are not imitating a human analyst. Use what an agent does better: breadth in parallel, identical
extraction for every entity, exhaustive query variation, cheap re-checking, and a durable written memory.

## 0. Frame (once, before searching)
- Restate the objective as answerable questions. For each entity, write the slot list you must fill
  (the dossier or evidence-map schema of the mission). A slot is a fact with a source, never prose.
- Write the plan with save_artifact("plan.md"): questions, slots, sources to try per slot, budget split.

## 1. Fan out (breadth first)
- One specialist task per entity (or per compound), all started before you wait on any. Send each the
  mission marker, its role, the entity, the exact slots, and the output file it must write.
- Every specialist uses the same slots, so results are comparable and gaps are visible.

## 2. Capture, then claim (the Knowledge Services gate)
- Evidence enters only through capture. Before you record a claim, capture its source:
  capture_url for pages and APIs, capture_document for registry JSON (trial_get output), PubMed or
  Europe PMC records and full texts, PDFs by URL, and page text you read with the browser tools.
- Quote verbatim from the capture (search_capture / read_capture to find the exact words), then
  ledger_record the claim with captureId + quote. The gate locates the quote: resolved = evidence;
  ambiguous = lengthen it; not_found = you misquoted or the source does not say it. Fix and re-record.
- A claim without a resolved quote is not evidence and is never ingested or cited as fact.
- Use the browser (browser__open, browser__snapshot) for JavaScript pages, pricing tables, label panels
  and regulator search UIs that plain capture cannot read.

## 3. Saturate each slot (not "search until it feels done")
- Depth floor per entity, before any stopping rule applies: at least 10 distinct queries across at least
  two search providers, at least 5 captured sources of which at least 2 primary (company filing or press
  release, regulator or registry record, peer-reviewed paper), and the full text (not only the abstract)
  of every paper or registry record a key claim rests on.
- Query variation: entity name + every alias, product names, executives, ticker/legal name, and the slot
  term with synonyms. Use at least two independent search providers when available.
- Source order: primary first (company filings and press releases, regulator databases, trial registries,
  peer-reviewed papers, patents), then reputable secondary (trade press), then everything else.
- Stopping rule: a slot is saturated when three consecutive distinct queries add no new claim, or when a
  primary source answers it outright. Record the stop reason.
- Write "not found after N queries: <queries>" rather than guessing. An honest gap is a result.

## 4. Verify (adversarially)
- Every claim that drives a conclusion (money, dates, approvals, efficacy numbers, user counts) needs
  two independent sources or one primary source. Mark single-source claims.
- Run the verifier role (or your own pass) that tries to falsify the top claims: newer contradicting
  numbers, retractions, corrected press releases, a regulator record that disagrees.
- Contradictions are recorded, not resolved by preference. Say which source is more authoritative and why.

## 5. Synthesize
- Build the cross-entity matrix from the ledger, not from memory. Every cell carries a claim id.
- Separate: what is established, what is claimed by the company only, what is unknown.
- Insights must be comparative or causal ("X is the only one with...", "because Y, Z follows"), each
  traceable to claim ids. End with open questions worth a follow-up mission.

## 6. Directions (always deliver directions.md)
Rank 5 to 8 directions for going deeper. Each one has:
- kind: story (a corporate or market narrative unfolding), breakthrough-trail (follow a scientific result
  from first paper through replications, trials and products), contradiction (resolve a conflict that
  matters), regulatory (pressure or approval path), market-structure (consolidation, funnels, pricing);
- the hook: the claim ids that make it worth pursuing;
- the question it answers and why it matters (investor, product, science);
- the first three moves (sources, registries, people, citation-graph steps) and the expected payoff;
- an estimated mission size (entities, sources, budget).

## Budget discipline
- Spend breadth before depth: fill every entity's core slots before deepening any one.
- When the budget note says you are past 70%, stop starting new threads and synthesize what you have.`,
  },

  "evidence-ledger": {
    description:
      "How to record sources, claims and contradictions in the durable ledger so nothing is lost to compaction. Load before your first ledger_record call.",
    content: `# Evidence ledger

The ledger is the mission's memory. The conversation will be compacted; the ledger will not.

- ledger_record kind="source": url, title, publisher, publishedAt, sourceType
  (primary_company | regulator | registry | peer_reviewed | preprint | patent | trade_press | other),
  accessedAt is automatic. Record a source once; reuse its id.
- ledger_record kind="claim": entity, slot, statement (one fact, quantitative when possible), value,
  unit, asOf, sourceIds, captureId, quote (verbatim from that capture, unique in it), confidence
  (high | medium | low), and corroboration (primary | two_independent | single_secondary | company_only).
  The response lists claims that failed the quote gate; fix each and record it again with the same id.
- ledger_record kind="contradiction": the claim ids that disagree and what differs.
- ledger_record kind="gap": entity, slot, the queries tried, why it stays open.
- Write to the ledger as you go, at least after every source that yields a claim. Never batch a whole
  entity at the end: a compaction or a failure would lose it.
- Before you synthesize, call ledger_read to rebuild the picture from the record.`,
  },

  "company-dossier": {
    description:
      "Slot schema and source playbook for a company dossier (consumer diagnostics, supplements, biotech). Load when researching a company.",
    content: `# Company dossier slots

Identity: legal name, brand names, parent/subsidiaries, HQ, founded, founders, CEO and key scientists.
Offerings: each product or test with what it measures (analytes, method/platform, sample type),
  turnaround, price (list price and as-of date), subscription model, channel (DTC, clinician, B2B, research).
Science: algorithms/clocks/panels used and their published validation (paper, cohort, n, performance);
  peer-reviewed publications by the company; clinical studies run or sponsored (registry ids).
Regulatory and quality: lab certifications (CLIA number, CAP accreditation, state licenses such as NY),
  FDA status (LDT, 510(k), De Novo, none), adverse regulatory actions (FDA warning letters, FTC actions),
  data-privacy posture (HIPAA status, data sharing/sale terms).
Business: funding rounds (date, amount, lead investors, valuation when disclosed), acquisitions made or
  received, revenue or user/test volumes when disclosed, partnerships (pharma, CPG, research institutions),
  headcount band.
Position: what is distinctive, closest competitors, notable controversies or litigation.

Source playbook: company site and press room; SEC EDGAR for public parents or Form D filings for raises;
CMS CLIA lookup and CAP directory; FDA databases (510(k), warning letters); ClinicalTrials.gov sponsor search;
PubMed by affiliation; Crunchbase-type press coverage for rounds (confirm with the investor's own post);
state lab licensing lists; app store listings for user counts when nothing better exists.`,
  },

  "supplement-evidence-map": {
    description:
      "Procedure to map a supplement company's products to compounds, then each compound to its human evidence. Load when a mission covers supplements or ingredients.",
    content: `# Supplement evidence map

1. Products to compounds. For each company list products, then each active ingredient with its exact
   form (e.g. nicotinamide riboside chloride vs NMN; Ca-AKG vs AKG), the dose per serving, and any
   branded ingredient (Niagen, Mitopure, fatty15, Primeadine). Normalize compounds to a canonical
   name plus identifiers when found (PubChem CID, UNII, CAS).
2. Compound to evidence, by level:
   L1 human RCTs (registry id, PMID), L2 non-randomized human studies, L3 observational/epidemiology,
   L4 animal lifespan/healthspan, L5 in vitro/mechanistic. Record the best level reached.
3. Search: PubMed with the compound MeSH/text terms AND (randomized controlled trial[pt] OR clinical trial[pt]);
   ClinicalTrials.gov by intervention name and aliases, including completed trials without results;
   Europe PMC for preprints and full text. Search the branded name too: sponsors publish under it.
4. For each human trial capture PICO, n, duration, dose vs the commercial dose, primary endpoint and
   whether it was met, sponsor and conflicts. Hand the set to the trial-appraisal procedure.
5. Regulatory: GRAS notices, NDI notifications, FDA warning letters, FTC actions; openFDA CAERS adverse-event
   reports by product name.
6. Write evidence-map.json per company: products -> compounds -> trials -> verdict per claimed benefit.`,
  },

  "trial-appraisal": {
    description:
      "Scientific appraisal of clinical trials: risk of bias, effect sizes, outcome switching, and pooled analysis in the sandbox. Load when analyzing trials.",
    content: `# Trial appraisal

For each trial (prefer the registry record plus the paper):
- PICO, design, randomization and blinding, n randomized vs analyzed, duration, dose, comparator.
- Registered primary outcome (ClinicalTrials.gov) vs reported primary outcome. Flag outcome switching,
  unreported registered outcomes, and completed trials without posted results (> 12 months after completion).
- Risk of bias, RoB 2 domains: randomization process, deviations from intended interventions,
  missing outcome data, outcome measurement, selection of the reported result. Rate low / some concerns / high
  with a one-line reason each.
- Endpoint class: clinical (mortality, function, disease events) vs surrogate (NAD+ levels, biomarkers,
  epigenetic age). Surrogates never support a clinical claim on their own.
- Effect: extract means, SDs (or CIs/SEs to derive them) and n per arm. Compute the standardized mean
  difference (Hedges g) with a 95% CI, or a risk ratio for binary outcomes.
- Funding and conflicts: industry-sponsored, authors employed by the sponsor, independent replication.

Pooling (only when >= 3 trials share a comparable outcome):
- Run a random-effects meta-analysis (DerSimonian-Laird) in the sandbox with the bundled script:
  write the effects to trials.csv (study, yi, vi or mean/sd/n per arm), then
  run it with bash: "python3-stats tools/meta.py trials.csv" (falls back to "python3 tools/meta.py trials.csv"; the script has no third-party dependencies). Report the pooled estimate, 95% CI,
  tau^2, I^2 and a leave-one-out check. Say plainly when heterogeneity makes pooling uninformative.
- Never pool across different endpoints, populations or doses without saying so.

Verdict per claimed benefit: supported (consistent low-bias RCTs on clinical endpoints), suggestive
(small or surrogate-only RCTs), unsupported (no human RCT or null results), or contradicted.
Write trial-appraisals.json and a short narrative per compound.`,
  },

  "schema-gap": {
    description:
      "How to report data the knowledge graph schema cannot represent well, so the owner can approve a schema change and a re-ingest. Load when you find such data.",
    content: `# Schema gaps

When a fact matters for the mission but the biotech graph schema has no good place for it (a missing
node type, a missing property, a relationship that would need free text, an identifier with no scheme),
call report_schema_gap with: the example (source url and verbatim quote), what the schema forces today
(dropped, free text, held, rejected), the smallest change that would fit it (new enum value or qualifier,
new property, new relationship type, new node type), and the questions it would let us answer.
Do not invent schema; report the gap and keep researching. Gaps are batched for the owner to accept or reject.`,
  },

  "retrieval-experiment": {
    description:
      "How to design and score a retrieval experiment against the knowledge graph: question classes, generation, gold answers, strategies, metrics. Load before writing or running graph questions.",
    content: `# Retrieval experiment

A retrieval experiment asks: given what we ingested, can a reader get the right answer back, with its
evidence, and does it abstain when the graph does not know? Hold the question set fixed and vary one
thing at a time (query strategy, schema slice, ingestion pattern).

## Question classes (cover every class; tag each question with one)
- lookup: one entity, one attribute ("TruAge list price as of 2026-11?").
- relation: one hop ("Who acquired Tally Health?").
- multi_hop: two or more hops ("Which companies using a Quest partner lab raised over $100M?").
- aggregate: count, rank, compare across entities.
- temporal: as-of or change over time ("Function's price before and after Nov 2025").
- provenance: "What is the source for X, and how corroborated is it?" (answer = source ids + corroboration).
- contradiction: questions whose honest answer reports conflicting sources.
- absence: questions about recorded gaps; the correct answer is "unknown/not in graph" (scores abstention).

## Generating questions (three sources, labelled in the set)
1. claim_derived (algorithmic): every admitted claim becomes a question whose gold answer is the claim
   value and whose gold evidence is the claim's source ids. Stratify by entity and slot; cap per entity.
2. template_derived (algorithmic): instantiate the schema's competency questions and query templates
   with mission entities (company x slot, compound x outcome), keeping only those the slice can answer.
3. analyst (manual or model-written, reviewed): 10-20 multi_hop/aggregate/story questions a reader
   actually wants; write their gold answers from the ledger before running retrieval (no peeking).
Add paraphrases (two per question) to test robustness, and absence questions from the ledger's gaps.

## Strategies to compare
S1 typed graph queries (GraphQL / Cypher templates chosen from the workspace);
S2 model-written Cypher constrained to the schema slice (text-to-Cypher with the slice in context);
S3 hybrid: S1/S2 plus text search over Source/Chunk content. Run each with the same budget.

## Metrics (report per class and overall, with counts)
- answer_correct: exact or normalized match to gold (numbers within stated tolerance, dates to stated precision).
- evidence_recall: fraction of gold source ids returned; citation_precision: returned ids that support the answer.
- abstention: correct "unknown" on absence questions; false-abstain rate on answerable ones.
- contradiction_surfaced: both sides returned on contradiction questions.
- cost and latency per question.
Write runs incrementally (save after every 5 questions; never hold more than 5 unsaved). Record every run as a row in retrieval/runs.jsonl {questionId, class, source, strategy, query, answer,
returnedIds, scores}; summarize in retrieval/scorecard.md with the failure analysis: which schema or
ingestion choice caused each miss (missing relation, value stored as free text, wrong identifier).
Misses that point at the schema become report_schema_gap entries.`,
  },
};

export const ALWAYS_ON_SKILLS = ["research-protocol", "evidence-ledger"] as const;
