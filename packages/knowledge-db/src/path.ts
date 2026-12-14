import { contracts } from "./ingestion/path-contracts.js";
export { contracts };
import { Admission, type StatementPort } from "./ingestion/admission.js";
import { Investigation, type InvestigationProfile, type Judge, type NamedReads } from "./ingestion/investigation.js";
import { key, PathError, PathJournal, sha, stop, type PathSql, type PathCaller } from "./ingestion/path-journal.js";
import { z } from "zod";
export * from "./ingestion/admission.js";
export * from "./ingestion/investigation.js";
export * from "./ingestion/path-journal.js";

export const pathRoutes = {
  "retrieve.preflight": "retrieve_preflight",
  "retrieve.query": "db_read_intent",
  "discover.search": "source_discover",
  "discover.import": "source_import",
  "discover.select": "source_select",
  "inspect.capture_source": "capture_source",
  "verify.exact": "verify_exact",
  "evaluate.judge": "evaluate_judge",
  "ingest.submit": "ingest_submit",
  "ingest.preview": "ingest_preview",
  "ingest.approve": "ingest_approve",
  "ingest.apply": "ingest_apply",
  "ingest.receipt": "ingest_receipt",
} as const;
export type PathOperation = keyof typeof pathRoutes;
export type PathGrant = {
  caller: PathCaller;
  operations: readonly PathOperation[];
  actions: readonly string[];
  active(): boolean;
};
export interface PathRuntime {
  tenant: string;
  application: string;
  installationId: string;
  componentDigest: string;
  pin: string;
  investigation: InvestigationProfile;
  reads: NamedReads;
  statements?: StatementPort;
  judge?: Judge;
  transaction<T>(work: (db: PathSql) => Promise<T>): Promise<T>;
}
export function offeredPath(runtime: PathRuntime, grant: PathGrant, op: PathOperation) {
  const actor = grant.caller;
  return (
    grant.operations.includes(op) &&
    actor.application === runtime.application &&
    actor.tenant === runtime.tenant &&
    actor.pin === runtime.pin &&
    (!op.startsWith("ingest.") || runtime.statements !== undefined) &&
    (op !== "ingest.approve" || actor.kind === "human") &&
    (op !== "ingest.apply" || (actor.kind !== "model" && grant.actions.includes("intent.apply"))) &&
    (op !== "evaluate.judge" || runtime.judge !== undefined) &&
    grant.active()
  );
}
async function invoke(j: PathJournal, runtime: PathRuntime, grant: PathGrant, op: PathOperation, input: unknown) {
  const research = new Investigation(j, runtime.investigation);
  switch (op) {
    case "retrieve.preflight":
      return research.preflight(input);
    case "retrieve.query":
      return research.named(input, runtime.reads);
    case "discover.search":
    case "discover.import":
    case "discover.select":
    case "inspect.capture_source":
      return research.record(op, input);
    case "verify.exact":
      return research.verify(input);
    case "evaluate.judge":
      if (!runtime.judge) stop("CAPABILITY_UNAVAILABLE", "judge");
      return research.judge(input, runtime.judge);
    default: {
      if (!runtime.statements) stop("CAPABILITY_UNAVAILABLE", "statements");
      const intent = new Admission(j, runtime.statements, grant.actions);
      switch (op) {
        case "ingest.submit":
          return intent.submit(input);
        case "ingest.preview":
          return intent.preview(input);
        case "ingest.approve":
          return intent.approve(input);
        case "ingest.apply":
          return intent.apply(input);
        case "ingest.receipt":
          return intent.receipt(input);
      }
    }
  }
}
export async function dispatchPath(
  runtime: PathRuntime,
  grant: PathGrant,
  op: PathOperation,
  input: unknown,
  requestId: string,
) {
  const check = () => {
    if (!offeredPath(runtime, grant, op)) stop("FORBIDDEN", "operation");
  };
  check();
  const caller = grant.caller;
  const value = await runtime.transaction(async (db) => {
    check();
    await db.query("set local role ks_path_writer");
    await db.query("select set_config('ks.project',$1,true)", [key.parse(caller.project)]);
    const j = new PathJournal(db, caller, key.parse(requestId));
    await j.lock();
    const { rows } = await db.query(
      "select * from ks_path.installation where version='1.2.0' and installation_id=$1 and digest=$2",
      [z.uuid().parse(runtime.installationId), sha.parse(runtime.componentDigest)],
    );
    if (rows.length !== 1) stop("SCOPE_DENIED", "path_installation");
    check();
    const result = await invoke(j, runtime, grant, op, input);
    if (!("code" in result && result.code === "INTENT_STATE")) contracts[op][1].parse(result);
    check();
    return result;
  });
  check();
  if ("code" in value && value.code === "INTENT_STATE") throw new PathError("INTENT_STATE", "changed_since_preview");
  return value;
}
export * from "./ingestion/placement.js";
export * from "./ingestion/lineage.js";
export * from "./ingestion/readback.js";
