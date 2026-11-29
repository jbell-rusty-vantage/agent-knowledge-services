import type { Scope } from "./contract-schema";

export const graphSkills: Scope["skills"] = [
  {
    name: "graph-preflight",
    description:
      "Pre-flight a mission against the biotech schema and graph before research or retrieval. Load at the start of the preflight phase.",
    content: `# Graph pre-flight

1. Read /workspace/bks/workspace/START_HERE.md once, then INDEX.md and the domain pages for the mission's
   subject (actors-and-institutions, products-and-commerce, diagnostics-and-devices, studies-and-evidence, substances-and-biology, frontiers-and-events, computational-biology).
2. For each mission question run \`bks-schema search "<question words>" --expand paths --limit 12\`, then
   \`bks-schema get <id> --section "Purpose"\` for the candidates and \`bks-schema path <A> <B>\` for multi-hop
   questions. Note whether a supported query template exists (\`bks-schema pattern --question <id>\`).
3. Map: question -> node types -> relationships/predicates (with predicate kind and required qualifiers)
   -> identifier schemes that will resolve entities -> template id or "no template".
4. Ask the graph what it already knows (graph_read, what-do-we-know-about-entity); empty is a valid answer.
5. Output graph/preflight.md and the read slice. Name the slots researchers must fill for ingestion to
   be lossless (e.g. "price needs currency, amount, as-of date and the ProductVariant it applies to").
`,
  },
  {
    name: "ingestion-selection",
    description:
      "Choose schema patterns for ingesting verified claims (types, identity, typed edge vs predicate, qualifiers, episodes). Load at the start of the ingestion-selection and intents phases.",
    content: `# Ingestion selection

For each claim slot (group the ledger's verified claims by slot):
1. Subject and object types: find the card; read its identity rule (rules/identity-rules) and identifier
   schemes (vocabularies/identifier-schemes). Which identifiers do our captures give (domain, ticker, CIK,
   NCT, PMID, DOI, GTIN)? Disabled schemes cannot be written; say so.
2. Relationship class: an asserted typed edge needs an Assertion with evidence; a relationship-kind
   predicate is assertion-only; a literal predicate carries a value with qualifiers. Read the predicate
   card for \`requiredQualifiers\` and the qualifier grammar (\`name=ENUM\`, \`name:text\`).
3. Time: episode edges need validity (from/to or asOf); recorded-only edges take the recording time.
4. Evidence: every assertion cites the source snapshot (content digest) and a TextQuoteSelector with the
   exact verified quote. Unverified claims are not ingested; list them.
5. Decide what stays out: company-only marketing claims become assertions attributed to the company as
   asserter, never facts about the world. Contradictions are two assertions, not one merged value.
Use the task procedures in workspace/tasks/ (ingest-organization-profile, ingest-product-label, record-price-observation, ingest-study-publication, ingest-regulatory-filing, measured-versus-declared-content, interest-conflict-disclosure, decide-update-or-create).
Write graph/ingestion-plan.md as a table: slot | pattern | card paths | identifiers | qualifiers | claim ids | notes.
`,
  },
  {
    name: "retrieval-experiment",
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
Misses that point at the schema become report_schema_gap entries.
`,
  },
];
