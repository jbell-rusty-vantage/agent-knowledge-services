import { z } from "zod";
import type { OperationKind } from "../integration.js";
import { operationContract } from "./operation-contracts.js";

export type Group = "operations" | "knowledge" | "verify" | "db" | "system";
export type Admission = "admitted" | "gated" | "executor";
export type Binding = { readonly on: readonly string[] } | { readonly excluded: string };

export interface CatalogOperation {
  readonly id: string;
  readonly group: Group;
  readonly effect: "mutation" | "read" | "control";
  readonly kind?: OperationKind;
  readonly admission: Admission;
  readonly api: Binding;
  readonly mcp: Binding;
  readonly cli: Binding;
  /** Optional configuration or authority host must compose before the operation is executable. */
  readonly requires?: string;
  /**
   * Executor surfaces: tool name on the executor MCP server and executor CLI command; for the verification intent
   * pipeline, the `ks` command that runs it on the local host profile (5C).
   */
  readonly executor?: { readonly mcp: string; readonly cli?: string; readonly ks?: string };
}

const on = (...names: string[]): Binding => ({ on: names });
const excluded = (reason: string): Binding => ({ excluded: reason });
export type Profile = "server" | "local";
export type TransportState =
  | "executable"
  | "executable when composed"
  | "excluded"
  | "executor only"
  | "server only"
  | "local profile";

/** The admitted/executable state of one operation on one transport under one host profile. */
export function transportState(
  operation: CatalogOperation,
  profile: Profile,
  transport: "api" | "mcp" | "cli",
): TransportState {
  if (profile === "local" && transport === "cli" && operation.executor?.ks) return "local profile";
  if (operation.admission === "executor") return "executor only";
  if (profile === "local") return "server only";
  const binding = operation[transport];
  if ("excluded" in binding) return "excluded";
  return operation.admission === "gated" ? "executable when composed" : "executable";
}

// The six private envelope routes stay separate from the operations carried inside K01.
export const protocol = (
  [
    ["invoke", "POST", "invoke", "knowledge_operation_invoke"],
    ["protocol", "GET", "describe"],
    ["invocation", "GET", "operations/:id", "knowledge_operation_get"],
    ["invocation_cancel", "POST", "operations/:id/cancel", "knowledge_operation_cancel"],
    ["effect_receipt", "GET", "receipts/:key", "knowledge_receipt_get"],
    ["invocation_artifact", "GET", "artifacts/:id"],
  ] as const
).map(([name, method, path, tool]) => ({
  id: `protocol.${name}`,
  api: [`${method} /knowledge-operation/v2/${path}`],
  mcp: tool ? [tool] : [],
  cli: [],
}));
export const jev = (
  [
    ["decide"],
    ["submit", "POST /v1/jev/jobs"],
    ["batch", "POST /v1/jev/batches"],
    ["list", "GET /v1/jev/jobs"],
    ["get", "GET /v1/jev/jobs/:id"],
    ["cancel", "POST /v1/jev/jobs/:id/cancel"],
    ["workers"],
  ] as const
).map(([name, route]) => ({
  id: `jev.${name}`,
  api: route ? [route] : [],
  mcp: name === "decide" ? [] : [`jev_${name}`],
  cli: [name],
}));
export const executorRoutes: Readonly<Record<string, readonly string[]>> = {
  verify_register_artifact: ["POST /artifacts"],
  verify_capture_file: ["POST /captures"],
  verify_supported_media_types: ["GET /media-types"],
  verify_get_artifact: ["GET /artifacts/:artifactId"],
  verify_list_captures: ["GET /captures"],
};

type Source = { id: string; legacy: CatalogOperation; contract?: string; readKind?: OperationKind };
type Options = {
  noMcp?: string;
  noCli?: string;
  cli?: string[];
  requires?: string;
  effect?: CatalogOperation["effect"];
  readKind?: OperationKind;
  executor?: NonNullable<CatalogOperation["executor"]>;
};

// A written schema owns its transport aliases. Compatibility projections use those same names.
function platform(id: string, old: string, ref: string | null, routes: string[], options: Options = {}): Source {
  const c = ref ? operationContract(ref) : undefined;
  if (ref && !c) throw Error(`missing contract ${ref}`);
  const { requires, executor, readKind } = options;
  return {
    id,
    ...(ref ? { contract: ref } : {}),
    ...(readKind ? { readKind } : {}),
    legacy: {
      id: old,
      group: old.split(".")[0] as Group,
      effect: options.effect ?? (c?.kind ? "mutation" : "read"),
      ...(c?.kind ? { kind: c.kind } : {}),
      admission: requires ? "gated" : "admitted",
      ...(requires ? { requires } : {}),
      api: on(...routes),
      mcp: options.noMcp ? excluded(options.noMcp) : on(...(c?.mcp ?? [])),
      cli: options.noCli ? excluded(options.noCli) : on(...(options.cli ?? c?.cli ?? [])),
      ...(executor ? { executor } : {}),
    },
  };
}

function executor(
  id: string,
  mcp: string,
  group: Group,
  effect: CatalogOperation["effect"],
  cli?: string,
  ks?: string,
): Source {
  const only = excluded("Executor distribution only");
  return {
    id,
    legacy: {
      id: `executor.${mcp}`,
      group,
      effect,
      admission: "executor",
      api: only,
      mcp: only,
      cli: only,
      executor: { mcp, ...(cli ? { cli } : {}), ...(ks ? { ks } : {}) },
    },
  };
}

const sources: readonly Source[] = [
  platform("operation.submit", "operations.submit", null, ["POST /v1/operations"], {
    noMcp: "MCP exposes one tool per operation, not a generic submit",
    noCli: "the CLI binds one command per operation, not a generic submit",
    effect: "mutation",
  }),
  platform("operation.task", "operations.a2a_task", null, ["POST /v1/a2a/tasks"], {
    noMcp: "A2A is an HTTP binding for Mission Control",
    noCli: "A2A is an HTTP binding for Mission Control",
    effect: "mutation",
  }),
  platform("operation.callback", "operations.a2a_callback", null, ["POST /v1/a2a/callbacks"], {
    noMcp: "signed callback receipt from Mission Control; HTTP only",
    noCli: "signed callback receipt from Mission Control; HTTP only",
    requires: "callback signing keys (KNOWLEDGE_CALLBACK_SIGNING_KEYS)",
    effect: "control",
  }),
  platform("operation.list", "operations.list", null, ["GET /v1/operations"], {
    noMcp: "agents read resources by id; tenant-wide listings are an HTTP operator surface",
    noCli: "agents read resources by id; tenant-wide listings are an HTTP operator surface",
  }),
  platform("operation.status", "operations.status", "operation_status", ["GET /v1/operations/:id"], {
    readKind: "promotion_proposal",
  }),
  platform("operation.result", "operations.result", "operation_result", ["GET /v1/operations/:id/result"], {
    readKind: "promotion_proposal",
  }),
  platform("operation.events", "operations.events", null, ["GET /v1/operations/:id/events"], {
    noMcp: "event pages are an HTTP polling surface; MCP polls status",
    cli: ["knowledge operation events"],
  }),
  platform("operation.control", "operations.control", null, ["POST /v1/operations/:target"], {
    noMcp: "operation cancel/retry/reconcile belong to Mission Control and operators, not agents",
    cli: ["knowledge operation retry", "knowledge operation reconcile"],
    effect: "control",
  }),
  platform("operation.receipt", "operations.receipt", null, ["GET /v1/receipts/:id"], {
    noMcp: "no MCP tool yet; recorded for the Unit 5 MCP tool groups",
    noCli: "no CLI command yet; recorded for the Unit 5 `ks` CLI",
  }),
  platform("operation.artifact", "operations.artifact", null, ["GET /v1/artifacts/:id"], {
    noMcp: "no MCP tool yet; recorded for the Unit 5 MCP tool groups",
    noCli: "no CLI command yet; recorded for the Unit 5 `ks` CLI",
  }),
  platform("discover.rank", "knowledge.source_discovery", "source_discovery", ["POST /v1/:sourceAction"]),
  platform("discover.resolve", "knowledge.source_resolution", "source_resolution", ["POST /v1/:sourceAction"], {
    noCli: "no CLI command yet; recorded for the Unit 5 `ks` CLI",
  }),
  platform("inspect.capture", "knowledge.capture", "capture", ["POST /v1/captures"]),
  platform("inspect.vet", "knowledge.source_vetting", "source_vetting", ["POST /v1/captures/:target"]),
  platform("ingest.store_create", "knowledge.vector_store_create", "vector_store_create", ["POST /v1/vector-stores"]),
  platform("ingest.store_add", "knowledge.vector_store_documents", "vector_store_documents", [
    "POST /v1/vector-stores/:id/documents",
  ]),
  platform(
    "ingest.store_ingest",
    "knowledge.vector_store_ingestion",
    "vector_store_ingestion",
    ["POST /v1/vector-stores/:id/ingestion-jobs", "POST /v1/a2a/tasks"],
    {
      noMcp: "ingestion jobs start over HTTP or A2A; MCP reads their status (knowledge_store_status)",
      noCli: "no CLI command yet; recorded for the Unit 5 `ks` CLI",
    },
  ),
  platform("evaluate.store", "knowledge.vector_store_evaluation", "vector_store_evaluation", [
    "POST /v1/vector-stores/:target",
  ]),
  platform("convert.document", "knowledge.transformation", "transformation", [
    "POST /v1/transformations",
    "POST /v1/a2a/tasks",
  ]),
  platform("transform.compare", "knowledge.representation_comparison", "representation_comparison", [
    "POST /v1/representations/:target",
  ]),
  platform(
    "transform.decision",
    "knowledge.representation_decision",
    "representation_decision",
    ["POST /v1/representations/:target"],
    {
      noMcp: "reviewer decision; agents propose and reviewers decide over HTTP or the CLI",
      noCli: "no CLI command yet; recorded for the Unit 5 `ks` CLI",
    },
  ),
  platform("transform.chunk_preview", "knowledge.chunk_preview", "chunk_preview", ["POST /v1/chunk-previews"]),
  platform(
    "transform.chunk_compare",
    "knowledge.chunk_comparison",
    "chunk_comparison",
    ["POST /v1/chunk-comparisons"],
    { noCli: "no CLI command yet; recorded for the Unit 5 `ks` CLI" },
  ),
  platform("transform.chunk", "knowledge.chunk_set", "chunk_set", ["POST /v1/chunk-sets"]),
  platform("assert.promotion", "knowledge.promotion_proposal", "promotion_proposal", ["POST /v1/promotion-proposals"]),
  platform(
    "assert.promotion_decision",
    "knowledge.promotion_decision",
    "promotion_decision",
    ["POST /v1/promotion-decisions"],
    { noMcp: "reviewer decision; agents propose and reviewers decide over HTTP or the CLI" },
  ),
  platform("transform.embed", "knowledge.embedding_run", "embedding_run", ["POST /v1/embedding-runs"]),
  platform(
    "ingest.publish_index",
    "knowledge.space_publication",
    "space_publication",
    ["POST /v1/space-publications"],
    {
      noMcp:
        "publication changes are operator actions; FORBIDDEN_MCP_CAPABILITIES excludes publication.publish and publication.approve",
    },
  ),
  platform(
    "ingest.verify_index",
    "knowledge.publication_verification",
    "publication_verification",
    ["POST /v1/space-publications/:target"],
    {
      noMcp:
        "publication changes are operator actions; FORBIDDEN_MCP_CAPABILITIES excludes publication.publish and publication.approve",
    },
  ),
  platform(
    "ingest.rollback_index",
    "knowledge.publication_rollback",
    "publication_rollback",
    ["POST /v1/space-publications/:target"],
    {
      noMcp:
        "publication changes are operator actions; FORBIDDEN_MCP_CAPABILITIES excludes publication.publish and publication.approve",
    },
  ),
  platform(
    "retrieve.run",
    "knowledge.retrieval_run",
    "retrieval_run",
    ["POST /v1/retrieval-runs", "POST /v1/a2a/tasks"],
    { requires: "AI Gateway embedding configuration for the canonical retrieval executor" },
  ),
  platform("retrieve.build_packet", "knowledge.evidence_packet", "evidence_packet", ["POST /v1/a2a/tasks"], {
    noCli: "no CLI command yet; recorded for the Unit 5 `ks` CLI",
  }),
  platform("evaluate.dataset", "knowledge.evaluation_dataset", "evaluation_dataset", ["POST /v1/eval-datasets"]),
  platform("evaluate.experiment", "knowledge.experiment", "experiment", ["POST /v1/experiments"]),
  platform("evaluate.run", "knowledge.evaluation_run", "evaluation_run", ["POST /v1/eval-runs"]),
  platform("assert.review_decision", "knowledge.review_decision", "review_decision", ["POST /v1/review-decisions"], {
    noMcp: "reviewer decision; agents propose and reviewers decide over HTTP or the CLI",
    noCli: "no CLI command yet; recorded for the Unit 5 `ks` CLI",
  }),
  platform(
    "retrieve.list",
    "knowledge.list_by_collection",
    null,
    [
      "GET /v1/vector-stores",
      "GET /v1/captures",
      "GET /v1/promotion-proposals",
      "GET /v1/promotion-decisions",
      "GET /v1/embedding-runs",
      "GET /v1/space-publications",
      "GET /v1/eval-datasets",
      "GET /v1/experiments",
      "GET /v1/eval-runs",
      "GET /v1/review-decisions",
      "GET /v1/retrieval-runs",
    ],
    {
      noMcp: "agents read resources by id; tenant-wide listings are an HTTP operator surface",
      noCli: "agents read resources by id; tenant-wide listings are an HTTP operator surface",
    },
  ),
  platform("retrieve.store", "knowledge.vector_store", "vector_store", ["GET /v1/vector-stores/:id"], {
    noMcp: "no MCP tool yet; recorded for the Unit 5 MCP tool groups",
  }),
  platform(
    "retrieve.store_operation",
    "knowledge.vector_store_operation",
    "vector_store_operation",
    ["GET /v1/vector-stores/:id/operations/:operationId"],
    { readKind: "vector_store_ingestion" },
  ),
  platform(
    "retrieve.plan",
    "knowledge.retrieval_plan_validation",
    "retrieval_plan_validation",
    ["POST /v1/retrieval-plans:validate"],
    { readKind: "retrieval_run" },
  ),
  platform("retrieve.run_status", "knowledge.get_retrieval_run", "retrieval_run_read", ["GET /v1/retrieval-runs/:id"], {
    readKind: "retrieval_run",
  }),
  platform(
    "retrieve.explain",
    "knowledge.retrieval_explanation",
    "retrieval_explanation",
    ["GET /v1/retrieval-runs/:id/explanation"],
    { readKind: "retrieval_run" },
  ),
  platform(
    "retrieve.packet",
    "knowledge.get_evidence_packet",
    "evidence_packet_read",
    ["GET /v1/evidence-packets/:id"],
    { readKind: "evidence_packet" },
  ),
  platform(
    "retrieve.replay",
    "knowledge.citation_replay",
    "citation_replay",
    ["GET /v1/evidence-packets/:id/citations"],
    { requires: "Supabase Storage for citation custody", readKind: "evidence_packet" },
  ),
  platform(
    "evaluate.failures",
    "knowledge.evaluation_failures",
    "evaluation_failures",
    ["GET /v1/eval-runs/:id/failures"],
    { readKind: "evaluation_run" },
  ),
  platform("evaluate.report", "knowledge.evaluation_report", null, ["GET /v1/eval-runs/:id/report"], {
    noMcp: "no MCP tool yet; recorded for the Unit 5 MCP tool groups",
    noCli: "no CLI command yet; recorded for the Unit 5 `ks` CLI",
  }),
  platform(
    "transform.chunk_strategies",
    "knowledge.chunking_procedures",
    "chunking_procedures",
    ["GET /v1/chunking-procedures"],
    { noCli: "no CLI command yet; recorded for the Unit 5 `ks` CLI", readKind: "chunk_preview" },
  ),
  platform(
    "verify.capture",
    "verify.capture",
    "verification_capture",
    ["POST /v1/verification/captures", "POST /v1/verification/benchmark-capture-profiles/:profileName/captures"],
    { requires: "verification configured and its request admission gate" },
  ),
  platform(
    "verify.parse_artifact",
    "verify.parse_artifact",
    "verification_parse_artifact",
    ["POST /v1/verification/artifacts::parse"],
    { requires: "verification configured and its request admission gate" },
  ),
  platform(
    "verify.extract",
    "verify.extraction",
    "verification_extraction",
    ["POST /v1/verification/extractions::verify"],
    { requires: "verification configured and its request admission gate" },
  ),
  platform(
    "verify.extraction_run",
    "verify.structured_extraction",
    "verification_structured_extraction",
    ["POST /v1/verification/extractions"],
    { requires: "verification configured and its request admission gate" },
  ),
  platform(
    "verify.replay",
    "verify.replay",
    "verification_replay",
    ["POST /v1/verification/runs/:runId(^[^:]+)::replay"],
    { requires: "verification configured and its request admission gate" },
  ),
  platform(
    "verify.benchmark",
    "verify.benchmark",
    "verification_benchmark",
    ["POST /v1/verification/benchmarks::run"],
    { requires: "verification configured and its request admission gate" },
  ),
  platform(
    "verify.benchmark_compare",
    "verify.benchmark_compare",
    "verification_benchmark_compare",
    ["POST /v1/verification/benchmarks::compare"],
    { requires: "verification configured and its request admission gate" },
  ),
  platform("verify.status", "verify.operation", "verification_operation", ["GET /v1/verification/operations/:id"]),
  platform(
    "verify.extraction_show",
    "verify.get_structured_extraction",
    "structured_extraction_read",
    ["GET /v1/verification/extractions/:operationId"],
    { requires: "the corresponding verification result read service configured" },
  ),
  platform(
    "verify.benchmark_show",
    "verify.benchmark_run",
    "benchmark_run_read",
    ["GET /v1/verification/benchmarks/:runId"],
    { requires: "the corresponding verification result read service configured" },
  ),
  platform(
    "verify.benchmark_manifest",
    "verify.benchmark_manifest",
    "benchmark_manifest_read",
    ["GET /v1/verification/benchmarks/:runId/manifest"],
    { requires: "the corresponding verification result read service configured" },
  ),
  platform(
    "verify.benchmark_comparison",
    "verify.benchmark_comparison",
    "benchmark_comparison_read",
    ["GET /v1/verification/benchmarks/comparisons/:comparisonId"],
    { requires: "the corresponding verification result read service configured" },
  ),
  platform("verify.capture_result", "verify.capture_result", null, ["GET /v1/verification/captures/:operationId"], {
    noMcp: "no MCP tool yet; recorded for the Unit 5 MCP tool groups",
    noCli: "no CLI command yet; recorded for the Unit 5 `ks` CLI",
    requires: "the corresponding verification result read service configured",
  }),
  platform(
    "verify.reconciliation_show",
    "verify.provider_reconciliation",
    "provider_reconciliation_read",
    ["GET /v1/verification/extractions/:operationId/provider-attempts/:providerAttemptId/reconciliation"],
    { requires: "operator provider reconciliation authority" },
  ),
  platform(
    "verify.reconciliation_apply",
    "verify.apply_provider_reconciliation",
    "provider_reconciliation_apply",
    ["POST /v1/verification/extractions/:operationId/provider-attempts/:providerAttemptId/reconciliation"],
    { requires: "operator provider reconciliation authority", effect: "control" },
  ),
  platform("system.health", "system.health", null, ["GET /health", "GET /readiness"], {
    noMcp: "process probe; the MCP app serves its own /health",
    noCli: "process probe",
  }),
  platform("system.status", "system.status", null, ["GET /v1/system"], {
    noMcp: "operator status read",
    noCli: "operator status read",
  }),
  platform("system.describe", "system.describe", "describe", ["GET /v1/describe"], {
    executor: { mcp: "knowledge_describe" },
  }),
  platform("system.guide", "system.guide", "guide", ["GET /v1/guide", "GET /v1/guide/*"], {
    executor: { mcp: "knowledge_guide", cli: "guide" },
  }),
  executor("schema.search", "schema_search", "db", "read", "schema search"),
  executor("schema.get", "schema_get", "db", "read", "schema get"),
  executor("schema.manifest", "schema_manifest", "db", "read", "schema manifest"),
  executor("schema.materialize", "schema_materialize", "db", "read", "schema materialize"),
  executor("retrieve.head", "db_head", "db", "read", "db head"),
  executor("retrieve.query", "db_read_intent", "db", "read", "db read-intent"),
  executor("retrieve.sql", "db_sql_readonly", "db", "read", "db sql"),
  executor("retrieve.explain_sql", "db_explain", "db", "read", "db explain"),
  executor("ingest.plan", "ingest_plan", "db", "read", "ingest plan"),
  executor("ingest.apply", "ingest_apply", "db", "mutation", "ingest apply"),
  executor("ingest.receipt", "ingest_receipt", "db", "read", "ingest receipt"),
  executor("inspect.artifact", "artifact_get", "db", "read", "artifact get"),
  executor("assert.chain", "chain_write", "verify", "mutation", "chain write"),
  executor("retrieve.evidence_units", "evidence_units", "verify", "read", "evidence units"),
  executor("discover.search", "source_discover", "knowledge", "mutation", "source discover"),
  executor("discover.import", "source_import", "knowledge", "mutation", "source import"),
  executor("discover.attempt", "source_attempt", "knowledge", "read", "source attempt"),
  executor("discover.reconcile", "source_reconcile", "knowledge", "control", "source reconcile"),
  executor("discover.select", "source_select", "knowledge", "mutation", "source select"),
  executor("convert.prepare_captured", "source_prepare_captured", "knowledge", "mutation", "source prepare-captured"),
  executor("operation.checkpoint_harness", "checkpoint_harness", "knowledge", "mutation", "checkpoint harness"),
  executor("operation.checkpoint_commit", "checkpoint_commit", "knowledge", "mutation", "checkpoint commit"),
  executor("operation.checkpoint_head", "checkpoint_head", "knowledge", "read", "checkpoint head"),
  executor("operation.checkpoint_read", "checkpoint_read", "knowledge", "read", "checkpoint read"),
  executor("operation.checkpoint_restore", "checkpoint_restore", "knowledge", "read", "checkpoint restore"),
  executor("operation.checkpoint_tombstone", "checkpoint_tombstone", "knowledge", "mutation", "checkpoint tombstone"),
  executor("inspect.capture_source", "verify_capture_source", "verify", "mutation", undefined, "verify capture source"),
  executor("inspect.capture_file", "verify_capture_file", "verify", "mutation", undefined, "verify capture file"),
  executor(
    "convert.media_types",
    "verify_supported_media_types",
    "verify",
    "read",
    undefined,
    "verify capture media-types",
  ),
  executor("inspect.captures", "verify_list_captures", "verify", "read", undefined, "verify capture list"),
  executor("inspect.read", "verify_read_capture", "verify", "read", undefined, "verify capture read"),
  executor("inspect.find", "verify_search_capture", "verify", "read", undefined, "verify capture search"),
  executor("inspect.locate", "verify_locate_quote", "verify", "read", undefined, "verify capture locate"),
  executor(
    "inspect.register_artifact",
    "verify_register_artifact",
    "verify",
    "mutation",
    undefined,
    "verify artifact register",
  ),
  executor("inspect.registered_artifact", "verify_get_artifact", "verify", "read", undefined, "verify artifact get"),
  executor("inspect.capture_fragment", "verify_capture_fragment", "verify", "mutation"),
];

// Transitional view for the existing host, derived from the same declarations as K1.
export const operationCatalog: readonly CatalogOperation[] = sources.map((s) => s.legacy);
export const knowledgeToolKinds: Readonly<Record<string, OperationKind>> = Object.fromEntries(
  sources.flatMap(({ legacy: o, readKind }) => {
    const kind = o.kind ?? readKind;
    return kind && "on" in o.mcp ? o.mcp.on.filter((n) => n.startsWith("knowledge_")).map((n) => [n, kind]) : [];
  }),
);
export const verificationSubmitTools = sources.flatMap(({ legacy: o }) =>
  o.group === "verify" && o.kind && "on" in o.mcp ? o.mcp.on : [],
);

const special: Record<string, string> = {
  "transform.decision": "person_only",
  "assert.promotion_decision": "person_only",
  "assert.review_decision": "person_only",
  "assert.promotion": "propose",
  "assert.chain": "propose",
  "ingest.store_create": "write",
  "ingest.store_add": "write",
  "ingest.store_ingest": "write",
  "ingest.publish_index": "write",
  "ingest.rollback_index": "write",
  "ingest.apply": "write",
};
const actions: Record<string, string> = {
  "operation.callback": "callback.receive",
  "operation.control": "operation.control",
  "system.status": "system.read",
  "retrieve.plan": "retrieval.plan.validate",
  "ingest.publish_index": "publication.execute",
  "ingest.rollback_index": "publication.execute",
};
const captureCommands: Record<string, string> = {
  verify_capture_source: "capture",
  verify_capture_file: "capture-file",
  verify_supported_media_types: "media-types",
  verify_list_captures: "captures",
  verify_read_capture: "read",
  verify_search_capture: "search",
  verify_locate_quote: "locate",
  verify_capture_fragment: "fragment",
  verify_register_artifact: "register",
  verify_get_artifact: "artifact",
};
type Host = "platform" | "executor" | "jev";
type Offer = { host: Host; api: readonly string[]; mcp: readonly string[]; cli: readonly string[] };
const names = (b: Binding) => ("on" in b ? b.on : []);
function offers(o: CatalogOperation): Offer[] {
  const x = o.executor;
  if (o.admission === "executor" && x) {
    const api = x.cli ? [`POST /knowledge/${x.mcp}`] : (executorRoutes[x.mcp] ?? []);
    const command = captureCommands[x.mcp];
    return [
      {
        host: "executor",
        api,
        mcp: [x.mcp],
        cli: [
          ...(x.cli ? [`knowledge ${x.cli}`] : []),
          ...(x.ks ? [`ks ${x.ks}`] : []),
          ...(command ? [`knowledge-verify ${command}`] : []),
        ],
      },
    ];
  }
  const rows: Offer[] = [
    {
      host: "platform",
      api: names(o.api).filter((r) => r !== "POST /v1/a2a/tasks" || o.id === "operations.a2a_task"),
      mcp: names(o.mcp),
      cli: names(o.cli).map((n) => `ks ${n}`),
    },
  ];
  if (x) rows.push({ host: "executor", api: [], mcp: [x.mcp], cli: x.cli ? [`knowledge ${x.cli}`] : [] });
  if (o.id === "system.health")
    rows.push(
      { host: "executor", api: ["GET /health"], mcp: [], cli: ["knowledge-verify health"] },
      { host: "jev", api: ["GET /v1/jev/health"], mcp: [], cli: [] },
    );
  return rows;
}
function publicTool(id: string) {
  const [verb, name] = id.split(".");
  if (verb === "system") return `knowledge_${name}`;
  if (id === "inspect.capture" || id.startsWith("inspect.capture_")) return "knowledge_capture";
  return `knowledge_${verb === "schema" ? "inspect" : verb === "verify" ? "evaluate" : verb}`;
}
function entry(id: string, legacyId: string, read: boolean, bindings: Offer[], source?: Source) {
  const o = source?.legacy;
  const kind = o?.kind ?? (id === "operation.submit" ? "any" : null);
  const cls = special[id] ?? (read ? "read" : "compute");
  const privateRoute = legacyId.startsWith("protocol.");
  const auth = privateRoute
    ? "protocol"
    : ["system.guide", "system.describe", "system.health"].includes(id)
      ? "none"
      : "caller";
  const action =
    auth !== "caller"
      ? null
      : (actions[id] ?? (cls === "person_only" ? "decision.record" : read ? "knowledge.read" : "operation.submit"));
  const principals = privateRoute ? ["run"] : cls === "person_only" ? ["person"] : ["person", "agent", "service"];
  const mcp = bindings.some((b) => b.mcp.length) && !privateRoute ? publicTool(id) : null;
  const requires =
    o?.requires ??
    (privateRoute
      ? "configured K01 binding"
      : legacyId === "executor.verify_capture_fragment"
        ? "durable artifact custody"
        : null);
  return {
    id,
    legacyId,
    verb: id.split(".")[0],
    class: cls,
    kind,
    durable: kind !== null,
    auth,
    action,
    principals,
    admission: requires ? "gated" : "admitted",
    requires,
    bindings,
    mcp,
    exclusion: mcp
      ? null
      : privateRoute
        ? "protocol"
        : cls === "person_only"
          ? "person_only"
          : o && "excluded" in o.mcp
            ? o.mcp.excluded
            : "host_only",
    contract: source?.contract ?? null,
    handler: legacyId,
    owner: "KS/K1",
    proof: "fixtures/operation-baseline/matrix.json",
    bounds: id === "system.about" ? "checked" : "legacy",
    since: "1.0.0",
  };
}

const jevIds: Record<string, string> = { get: "decide_job", list: "decide_jobs", decide: "decide" };
export const registry = [
  ...sources.map((s) => entry(s.id, s.legacy.id, s.legacy.effect === "read", offers(s.legacy), s)),
  ...protocol.map((p) =>
    entry(p.id.replace("protocol.", "operation."), p.id, !p.api[0]?.startsWith("POST"), [
      { ...p, host: "executor", cli: p.id === "protocol.effect_receipt" ? ["knowledge-verify receipt-get"] : [] },
    ]),
  ),
  ...jev.map((j) => {
    const name = j.id.slice(4);
    return entry(`transform.${jevIds[name] ?? `decide_${name}`}`, j.id, ["list", "get", "workers"].includes(name), [
      { ...j, host: "jev", cli: [`jev ${name}`] },
    ]);
  }),
  entry(
    "system.about",
    "system.about",
    true,
    ["platform", "executor", "jev"].map((host) => ({
      host: host as Host,
      api: [host === "platform" ? "GET /v1/about" : host === "executor" ? "GET /knowledge/about" : "GET /v1/jev/about"],
      mcp: ["knowledge_about"],
      cli: host === "platform" ? ["ks system about", "ks about"] : [],
    })),
  ),
];

export type RegistryEntry = (typeof registry)[number];
export type Caller = {
  principal: "person" | "agent" | "service" | "run";
  actions: readonly string[];
  admitted: readonly string[];
};

export function mayDiscover(row: RegistryEntry, caller: Caller) {
  return (
    row.principals.includes(caller.principal) &&
    (row.action === null || caller.actions.includes(row.action)) &&
    (row.requires === null || caller.admitted.includes(row.id))
  );
}

const count = z.int().min(0).max(2_000_000_000);
const key = z.string().min(1).max(128);
export const AboutInput = z.strictObject({
  topic: z.literal("catalog"),
  query: z.string().max(200).optional(),
  after: key.optional(),
  limit: z.int().min(1).max(100).default(50),
});
export const AboutReply = z.strictObject({
  topic: z.literal("catalog"),
  contractVersion: z.string().max(16),
  registryHash: z.string().max(71),
  items: z.array(z.strictObject({ key, title: z.string().max(200), summary: z.string().max(500) })).max(100),
  next: key.nullable(),
  counts: z.strictObject({ items: count }),
  omitted: z.strictObject({ items: count }),
  characters: count,
});
export function catalogAbout(raw: unknown, host: Host, caller: Caller, registryHash: string) {
  const { topic, query, after, limit } = AboutInput.parse(raw);
  if (!caller.actions.includes("knowledge.read") || caller.principal === "run") throw Error("FORBIDDEN");
  const words = (query ?? "").toLowerCase().split(/\s+/);
  const matches = registry
    .filter((r) => r.bindings.some((b) => b.host === host) && mayDiscover(r, caller) && r.id > (after ?? ""))
    .map((r) => ({
      key: r.id,
      title: r.id,
      summary: (r.contract ? operationContract(r.contract)?.summary : undefined) ?? r.legacyId,
    }))
    .filter((r) => words.every((w) => `${r.title} ${r.summary}`.toLowerCase().includes(w)))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const items = matches.slice(0, limit);
  const reply = {
    topic,
    contractVersion: "1.0.0",
    registryHash,
    items,
    next: matches.length > limit ? items.at(-1)?.key : null,
    counts: { items: items.length },
    omitted: { items: matches.length - items.length },
    characters: 0,
  };
  while (reply.characters !== JSON.stringify(reply).length) reply.characters = JSON.stringify(reply).length;
  return AboutReply.parse(reply);
}
