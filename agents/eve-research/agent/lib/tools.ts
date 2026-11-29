import { summarizeProposals } from "./plan-summary";
import { defineTool } from "eve/tools";
import { always } from "eve/tools/approval";
import { z } from "zod";
import { currentMissionId, currentRole, loadSpec, missionBinding } from "./mission";
import {
  europePmcSearch,
  openFda,
  pubmedAbstracts,
  pubmedSearch,
  secFullText,
  trialGet,
  trialsSearch,
} from "./sources";
import { appendJsonl, getText, listPaths, putText, readJsonl } from "./store";
import { gateClaim } from "./verify";

/**
 * Tools shared by the lead and the specialists. Source tools return compact JSON;
 * ledger and artifact tools write to the mission store, which outlives compaction and the sandbox.
 */

const missionPrefix = () => `missions/${currentMissionId()}`;

export const pubmed_search = defineTool({
  description:
    "Search PubMed (MEDLINE). Use field tags and Boolean logic, e.g. `nicotinamide riboside[tiab] AND randomized controlled trial[pt]`. Returns PMIDs with title, journal, date, publication types and DOI.",
  inputSchema: z.object({
    query: z.string().min(2),
    maxResults: z.number().int().min(1).max(100).default(20),
    sort: z.enum(["relevance", "pub_date"]).default("relevance"),
    minYear: z.number().int().optional(),
    maxYear: z.number().int().optional(),
  }),
  execute: (input) => pubmedSearch(input),
});

export const pubmed_abstracts = defineTool({
  description:
    "Fetch PubMed abstracts for up to 20 PMIDs, with publication types, trial registry ids found in the record, funding agencies and conflict-of-interest statements.",
  inputSchema: z.object({ pmids: z.array(z.string().regex(/^\d+$/)).min(1).max(20) }),
  execute: ({ pmids }) => pubmedAbstracts(pmids),
});

export const trials_search = defineTool({
  description:
    "Search ClinicalTrials.gov (API v2) by free text, intervention, condition or sponsor. Returns NCT ids, status, phase, design, enrollment, sponsor, registered primary outcomes and whether results are posted.",
  inputSchema: z.object({
    term: z.string().optional(),
    intervention: z.string().optional(),
    condition: z.string().optional(),
    sponsor: z.string().optional(),
    status: z.array(z.string()).optional().describe("e.g. COMPLETED, RECRUITING, TERMINATED"),
    pageSize: z.number().int().min(1).max(100).default(25),
    pageToken: z.string().optional(),
  }),
  execute: (input) => trialsSearch(input),
});

export const trial_get = defineTool({
  description:
    "Get one ClinicalTrials.gov record in full: design, arms, registered primary/secondary outcomes, linked publications, and posted results (outcome measurements per group with dispersion, statistical analyses, serious adverse events).",
  inputSchema: z.object({ nctId: z.string().regex(/^NCT\d{8}$/) }),
  execute: ({ nctId }) => trialGet(nctId),
});

export const europepmc_search = defineTool({
  description:
    'Search Europe PMC (journal articles, preprints, patents-adjacent literature) with its query syntax, e.g. `"urolithin A" AND PUB_TYPE:"randomized controlled trial"`. Shows open access and citation counts.',
  inputSchema: z.object({ query: z.string().min(2), pageSize: z.number().int().min(1).max(100).default(25) }),
  execute: ({ query, pageSize }) => europePmcSearch(query, pageSize),
});

export const openfda_query = defineTool({
  description:
    'Query openFDA. Endpoints: food/event (CAERS adverse events for supplements), food/enforcement (recalls), device/510k, device/event, device/enforcement, drug/event, drug/label. `search` uses openFDA syntax, e.g. `products.name_brand:"TRU NIAGEN"`. Pass `count` (a field) for aggregates.',
  inputSchema: z.object({
    endpoint: z.string(),
    search: z.string(),
    limit: z.number().int().min(1).max(100).default(20),
    count: z.string().optional(),
  }),
  execute: ({ endpoint, search, limit, count }) => openFda(endpoint, search, limit, count),
});

export const sec_fulltext_search = defineTool({
  description:
    "SEC EDGAR full-text search over filings since 2001 (10-K, 10-Q, 8-K, S-1, Form D, ...). Use for funding, revenue, acquisitions and risk disclosures of public companies or parents.",
  inputSchema: z.object({
    query: z.string().min(2).describe('Phrase search with quotes, e.g. "\\"Niagen Bioscience\\" revenue"'),
    forms: z.string().optional().describe("Comma-separated form types, e.g. 10-K,8-K,D"),
    startdt: z.string().optional().describe("YYYY-MM-DD"),
  }),
  execute: ({ query, forms, startdt }) => secFullText(query, forms, startdt),
});

const LedgerRecord = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("source"),
    id: z
      .string()
      .regex(/^S[A-Za-z0-9_-]+$/)
      .describe("Your stable id, e.g. S-trudx-pr-2025-03"),
    url: z.string(),
    title: z.string(),
    publisher: z.string().optional(),
    publishedAt: z.string().optional(),
    sourceType: z.enum([
      "primary_company",
      "regulator",
      "registry",
      "peer_reviewed",
      "preprint",
      "patent",
      "filing",
      "trade_press",
      "other",
    ]),
  }),
  z.object({
    kind: z.literal("claim"),
    id: z.string().regex(/^C[A-Za-z0-9_-]+$/),
    entity: z.string(),
    slot: z.string(),
    statement: z.string(),
    value: z.union([z.string(), z.number()]).optional(),
    unit: z.string().optional(),
    asOf: z.string().optional(),
    sourceIds: z.array(z.string()).min(1),
    captureId: z.string().describe("The capture that contains the quote (capture_url / capture_document)"),
    quote: z
      .string()
      .min(8)
      .max(600)
      .describe("Verbatim text from the capture that states the claim; must occur exactly once"),
    confidence: z.enum(["high", "medium", "low"]),
    corroboration: z.enum(["primary", "two_independent", "single_secondary", "company_only"]),
  }),
  z.object({ kind: z.literal("contradiction"), claimIds: z.array(z.string()).min(2), note: z.string() }),
  z.object({
    kind: z.literal("gap"),
    entity: z.string(),
    slot: z.string(),
    queriesTried: z.array(z.string()),
    reason: z.string(),
  }),
]);

export const ledger_record = defineTool({
  description:
    "Record evidence in the mission's durable ledger: a source, a claim (one fact, citing the capture and a verbatim quote), a contradiction, or a gap. Each claim passes the Knowledge Services quote gate before it is stored; failures come back with hints. Record as you go; the conversation will be compacted, the ledger will not.",
  inputSchema: z.object({ records: z.array(LedgerRecord).min(1).max(40) }),
  async execute({ records }, ctx) {
    const path = `${missionPrefix()}/ledger/${currentRole()}-${ctx.session.id}.jsonl`;
    const at = new Date().toISOString();
    const gated: Record<string, any>[] = [];
    for (const r of records) {
      const base = { ...r, recordedAt: at, recordedBy: currentRole() };
      gated.push(
        r.kind === "claim" ? { ...base, verification: await gateClaim(ctx as any, r.captureId, r.quote) } : base,
      );
    }
    const existing = (await getText(path)) ?? "";
    await putText(path, `${existing}${gated.map((g) => JSON.stringify(g)).join("\n")}\n`, "application/x-ndjson");
    const claims = gated.filter((g) => g.kind === "claim");
    const failed = claims.filter((g) => g.verification.status !== "resolved");
    return {
      ok: failed.length === 0,
      ledgerFile: path,
      claimsVerified: claims.length - failed.length,
      claimsFailedGate: failed.map((g) => ({
        id: g.id,
        status: g.verification.status,
        hint: "Re-quote exactly (search_capture), lengthen an ambiguous quote, or capture the right source; then record the claim again with the same id.",
      })),
    };
  },
});

async function readPrefix(missionRef?: string) {
  const id = currentMissionId();
  if (!missionRef || missionRef === id) return `missions/${id}`;
  const spec = await loadSpec(id, missionBinding.get().revision ?? undefined);
  if (!spec?.schemaVersion || !spec.readMissions.includes(missionRef)) throw new Error("Unbound input mission");
  return `missions/${missionRef}`;
}
const missionRef = z
  .string()
  .regex(/^[a-z][a-z0-9_-]{0,47}$/)
  .optional();

export const ledger_read = defineTool({
  description:
    "Read the mission ledger across all writers, filtered by kind and/or entity. Use before synthesis and to avoid repeating work other specialists did.",
  inputSchema: z.object({
    kind: z.enum(["source", "claim", "contradiction", "gap"]).optional(),
    entity: z.string().optional(),
    missionRef,
    offset: z.number().int().min(0).default(0),
    resolvedOnly: z.boolean().default(false),
    limit: z.number().int().min(1).max(2000).default(400),
  }),
  async execute({ kind, entity, limit, offset, resolvedOnly, missionRef }) {
    const files = await listPaths(`${await readPrefix(missionRef)}/ledger/`);
    const all: any[] = [];
    for (const f of files.sort((a, b) => a.path.localeCompare(b.path))) all.push(...(await readJsonl(f.path)));
    const filtered = all.filter(
      (r) =>
        (!resolvedOnly || r.verification?.status === "resolved") &&
        (!kind || r.kind === kind) &&
        (!entity ||
          String(r.entity ?? "")
            .toLowerCase()
            .includes(entity.toLowerCase())),
    );
    const counts = all.reduce<Record<string, number>>((acc, r) => ((acc[r.kind] = (acc[r.kind] ?? 0) + 1), acc), {});
    const records = filtered.slice(offset, offset + limit);
    return { counts, total: filtered.length, returned: records.length, records };
  },
});

export const save_artifact = defineTool({
  description:
    "Write a mission deliverable or working file (markdown, json, csv) to durable mission storage. Paths are relative, e.g. report.md, dossiers/trudiagnostic.json. Overwrites.",
  inputSchema: z
    .object({
      path: z.string().regex(/^[a-zA-Z0-9._/-]+$/),
      content: z.string().min(1).optional(),
      sandboxPath: z
        .string()
        .regex(/^\/workspace\/(?!.*\.\.)[a-zA-Z0-9._/-]+$/)
        .optional(),
    })
    .refine((input) => Boolean(input.content) !== Boolean(input.sandboxPath), "Supply content or sandboxPath"),
  async execute({ path, content, sandboxPath }, ctx) {
    if (sandboxPath) content = (await (await ctx.getSandbox()).readTextFile({ path: sandboxPath })) ?? undefined;
    if (!content || Buffer.byteLength(content) > 2_000_000) throw new Error("Empty or oversized artifact");
    const type = path.endsWith(".json")
      ? "application/json"
      : path.endsWith(".csv")
        ? "text/csv"
        : "text/markdown; charset=utf-8";
    const stored = await putText(`${missionPrefix()}/artifacts/${path}`, content, type);
    return { ok: true, stored, bytes: content.length };
  },
});

export const read_artifact = defineTool({
  description: "Read a mission artifact written earlier by any agent on this mission (e.g. a specialist's dossier).",
  inputSchema: z.object({ path: z.string().regex(/^[a-zA-Z0-9._/-]+$/), maxChars: z.number().int().default(40_000) }),
  async execute({ path, maxChars }) {
    const text = await getText(`${missionPrefix()}/artifacts/${path}`);
    if (text === null) return { ok: false, error: "not found" };
    return { ok: true, content: text.slice(0, maxChars), truncated: text.length > maxChars };
  },
});

export const list_artifacts = defineTool({
  description: "List the mission's artifacts and ledger files with sizes.",
  inputSchema: z.object({}),
  async execute() {
    return { files: await listPaths(`${missionPrefix()}/`) };
  },
});

export const report_schema_gap = defineTool({
  description:
    "Report data the biotech knowledge-graph schema cannot represent well (missing node type, property, relationship, qualifier or identifier scheme). The owner batches gaps into schema proposals and decides; never invent schema.",
  inputSchema: z.object({
    example: z.object({ url: z.string(), quote: z.string().max(600) }),
    forcedToday: z.enum(["dropped", "free_text", "held", "rejected", "unknown"]),
    smallestFix: z.enum(["enum_value", "qualifier", "property", "relationship_type", "node_type", "identifier_scheme"]),
    proposal: z
      .string()
      .describe("The concrete change, e.g. 'LabCertification node with CLIA number, CAP id, state licenses'"),
    unlocksQuestions: z.array(z.string()).min(1),
  }),
  async execute(gap, ctx) {
    const n = await appendJsonl(`${missionPrefix()}/schema-gaps/${ctx.session.id}.jsonl`, {
      ...gap,
      reportedBy: currentRole(),
      reportedAt: new Date().toISOString(),
      format: "schema-gap.v1",
    });
    return { ok: true, gapsInFile: n };
  },
});

export const capture_record = defineTool({
  description:
    "Read a capture mirrored to the mission store by any agent: its record (content digest, capturedAt, method, finalUrl) and a window of its text. Use to build snapshot and locator declarations for ingestion.",
  inputSchema: z.object({
    missionRef,
    captureId: z.string(),
    offset: z.number().int().min(0).default(0),
    length: z.number().int().min(200).max(30_000).default(4000),
  }),
  async execute({ missionRef, captureId, offset, length }) {
    const prefix = await readPrefix(missionRef);
    const rec = await getText(`${prefix}/captures/${captureId}.json`);
    if (!rec) return { ok: false, error: "no mirrored capture with that id" };
    const text = (await getText(`${prefix}/captures/${captureId}.md`)) ?? "";
    return {
      ok: true,
      record: JSON.parse(rec),
      text: text.slice(offset, offset + length),
      totalCharacters: text.length,
    };
  },
});

export const graph_read = defineTool({
  description:
    "Read the graph using a typed operation or released catalog template. Supply sandboxPath to write the full result in the active sandbox for programmatic scoring.",
  inputSchema: z.object({
    sandboxPath: z
      .string()
      .regex(/^\/workspace\/(?!.*\.\.)[a-zA-Z0-9._/-]+$/)
      .optional(),
    route: z.enum(["read", "read/cypher", "read/explain", "describe"]).default("read"),
    body: z.record(z.string(), z.any()).default({}),
  }),
  async execute({ route, body, sandboxPath }, ctx) {
    const url = process.env.BKS_EXECUTOR_URL;
    const token = process.env.BKS_EXECUTOR_READER_TOKEN;
    if (!url || !token)
      return {
        available: false,
        reason:
          "BKS executor for biotech-schema-v2.3.0 is not hosted yet; treat the graph as empty and record what pre-flight would query.",
      };
    const res = await fetch(`${url.replace(/\/$/, "")}/${route === "describe" ? "describe" : `kg/${route}`}`, {
      method: route === "describe" ? "GET" : "POST",
      headers: { "x-api-key": token, "content-type": "application/json" },
      body: route === "describe" ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    });
    const text = await res.text();
    if (sandboxPath) {
      await (await ctx.getSandbox()).writeTextFile({ path: sandboxPath, content: text });
      return { available: true, status: res.status, sandboxPath, bytes: Buffer.byteLength(text) };
    }
    return { available: true, status: res.status, body: text.slice(0, 60_000), truncated: text.length > 60_000 };
  },
});

export const graph_plan = defineTool({
  description:
    "Compile one biotech-knowledge-intent.v2 with the hosted BKS executor (POST /kg/plan). Writes nothing to the graph. Returns outcome (applicable | partial | rejected), errors, warnings and effect counts. Iterate until every intent is applicable; applying needs a witness only the owner's issuer signs.",
  inputSchema: z.object({
    artifactPath: z
      .string()
      .regex(/^graph\/intents\/[A-Za-z0-9._-]+\.json$/)
      .describe("e.g. graph/intents/viome.intent.json"),
  }),
  async execute({ artifactPath }) {
    const url = process.env.BKS_EXECUTOR_URL;
    const token = process.env.BKS_EXECUTOR_PLANNER_TOKEN;
    if (!url || !token) return { available: false, reason: "planner not configured" };
    const raw = await getText(`${missionPrefix()}/artifacts/${artifactPath}`);
    if (!raw) return { ok: false, error: `no artifact ${artifactPath}` };
    const res = await fetch(`${url.replace(/\/$/, "")}/kg/plan`, {
      method: "POST",
      headers: { "x-api-key": token, "content-type": "application/json" },
      body: raw,
      signal: AbortSignal.timeout(110_000),
    });
    const text = await res.text();
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      return { status: res.status, outcome: "error", errors: [text.slice(0, 2000)] };
    }
    const plan = body.plan ?? {};
    const summary = {
      status: res.status,
      outcome: body.outcome ?? body.code,
      planDigest: body.planDigest,
      errors: (plan.errors ?? body.issues ?? []).slice(0, 30),
      warnings: (plan.warnings ?? []).slice(0, 30),
      effects: {
        nodes: plan.effects?.nodes?.length ?? 0,
        edges: plan.effects?.edges?.length ?? plan.effects?.relationships?.length ?? 0,
      },
      proposals: summarizeProposals(plan.proposals),
    };
    await putText(
      `${missionPrefix()}/artifacts/graph/plans/${artifactPath
        .split("/")
        .pop()!
        .replace(/\.json$/, "")}.plan-summary.json`,
      JSON.stringify(summary, null, 2),
      "application/json",
    );
    return summary;
  },
});

async function postCypher(body: Record<string, unknown>) {
  const url = process.env.BKS_EXECUTOR_URL;
  const token = process.env.BKS_EXECUTOR_CYPHER_TOKEN;
  if (!url || !token) return { available: false, reason: "direct Cypher arm not configured" };
  const res = await fetch(`${url.replace(/\/$/, "")}/cypher`, {
    method: "POST",
    headers: { "x-api-key": token, "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(115_000),
  });
  const text = await res.text();
  try {
    return { status: res.status, ...JSON.parse(text) };
  } catch {
    return { status: res.status, raw: text.slice(0, 4000) };
  }
}

const CypherInput = z.object({
  mode: z.enum(["read", "write", "explain"]),
  cypher: z.string().min(1).max(20_000),
  params: z.record(z.string(), z.any()).default({}),
  purpose: z.string().max(500).describe("Why this statement runs (recorded with the run)"),
  rowCap: z.number().int().min(1).max(2000).optional(),
});

export const graph_cypher_read = defineTool({
  description: "Execute a read-only Cypher query with the configured graph executor.",
  inputSchema: CypherInput.omit({ mode: true }),
  execute: (input) => postCypher({ ...input, mode: "read", allowDeletes: false, runId: currentMissionId() }),
});

export const graph_cypher = defineTool({
  description:
    "Run any Cypher (read, write or explain) against the biotech graph through the BKS executor (direct Cypher arm). Writes run in one transaction and may be multi-step and conditional (MERGE ... ON CREATE/ON MATCH, CASE, FOREACH, CALL subqueries). Anything that deletes nodes or relationships is rolled back automatically; use graph_cypher_delete for an owner-approved delete. Tag every node you create with property cypherArmRun = the mission id.",
  inputSchema: CypherInput,
  async execute(input) {
    return postCypher({ ...input, allowDeletes: false, runId: currentMissionId() });
  },
});

export const graph_cypher_delete = defineTool({
  description:
    "Run a Cypher write that deletes, ONLY after the owner approves this exact call. Executor caps still apply (default 5 nodes / 25 relationships per statement; unfiltered MATCH () DELETE is always refused). State in purpose exactly what is deleted and why.",
  inputSchema: CypherInput.omit({ mode: true }),
  approval: always(),
  async execute(input) {
    return postCypher({ ...input, mode: "write", allowDeletes: true, runId: currentMissionId() });
  },
});

export const ALL_TOOLS = {
  pubmed_search,
  pubmed_abstracts,
  trials_search,
  trial_get,
  europepmc_search,
  openfda_query,
  sec_fulltext_search,
  ledger_record,
  ledger_read,
  save_artifact,
  read_artifact,
  list_artifacts,
  report_schema_gap,
};
