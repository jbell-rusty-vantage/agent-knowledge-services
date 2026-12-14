import { digestBytes } from "@aiengineer/knowledge-operation-protocol";
import { z } from "zod";
import { ReadbackPlan } from "./readback.js";
import {
  hash,
  key,
  sha,
  stop,
  measured,
  PathJournal,
  PathError,
  type StoredEvent,
  type PathSql,
} from "./path-journal.js";

const serves = z.strictObject({ contentType: key, outputRevision: key.optional() });
const identity = { intentId: z.uuid() };
const retry = { idempotencyKey: key };
const head = { expectedHead: key.optional() };
export const Submit = z.strictObject({
  application: key.max(32),
  language: z.enum(["sql", "cypher"]),
  statement: z.string().min(1).max(200000),
  additionalPurpose: z.string().min(1).max(500).optional(),
  serves: serves.optional(),
  slicer: key.max(64),
  ...retry,
});
export const Preview = z.strictObject({ ...identity, ...head });
export const Approve = z.strictObject({ ...identity, changeSetHash: sha, ...retry });
export const Apply = z.strictObject({ ...identity, ...retry, ...head });
export const ReceiptLookup = z.strictObject({ receiptId: z.uuid() });
export const Finding = z.strictObject({
  rule: z.enum(["parse", "schema_change", "outside_write_list", "other_owner", "verification_state", "outside_effect"]),
  at: key.max(128),
  what: z.string().min(1).max(500),
});
const check = z.strictObject({
  rule: key,
  id: key,
  rowKey: z.string().max(300),
  path: z.string().max(300),
  outcome: z.boolean(),
  evidenceRef: z.string().max(300).optional(),
});
const condition = z.strictObject({ name: key, ok: z.boolean(), what: z.string().max(500) });
const row = z
  .record(key, z.union([z.string().max(2000), z.number(), z.boolean(), z.null()]))
  .refine((r) => Object.keys(r).length <= 256);
const change = z
  .strictObject({
    name: key,
    op: z.enum(["insert", "update", "delete"]),
    before: row.nullable(),
    after: row.nullable(),
  })
  .refine((r) => (r.before === null) === (r.op === "insert") && (r.after === null) === (r.op === "delete"));
const result = z.strictObject({
  changes: z.array(change).max(10000),
  rowChecks: z.array(check).min(1).max(50000),
  postconditions: z.array(condition).max(32),
  reference: key,
});
export type Proposal = z.infer<typeof Submit>;
export type Delta = z.infer<typeof result>;
/** Binding executes a constrained plan under its own role within the supplied transaction.
 * Normalize generated identifiers/times only; a non-display field must still enter the digest. */
export interface StatementPort {
  language: Proposal["language"];
  slicer: string;
  bindingHash: string;
  checksHash: string;
  usesRelation?: string;
  /** Optional binding-owned placement checklist. Included in the approved change digest. */
  readback?: ReadbackPlan;
  head(db: PathSql): Promise<string>;
  lockHead(db: PathSql, head: string): Promise<void>;
  inspect(input: Proposal): Promise<z.infer<typeof Finding>[]>;
  execute(j: PathJournal, proposal: Proposal, producer: string): Promise<Delta>;
}
function project(changes: Delta["changes"]) {
  const names = [...new Set(changes.map((item) => item.name))].sort();
  if (names.length > 64) stop("INVALID_CONTRACT", "relations");
  let left = 200;
  const relations = names.map((name) => {
    const all = changes.filter((c) => c.name === name);
    const count = (op: string) => all.filter((c) => c.op === op).length;
    const rows = all.slice(0, left).map(({ op, before, after }) => ({ op, before, after }));
    left -= rows.length;
    return { name, inserted: count("insert"), updated: count("update"), deleted: count("delete"), rows };
  });
  return { relations, counts: { rows: changes.length }, omitted: { rows: changes.length - (200 - left) } };
}
function statementFailure(error: unknown): never {
  if (PathError.is(error) || error instanceof z.ZodError) throw error;
  const details = z.object({ code: z.string().regex(/^[0-9A-Z]{5}$/), message: z.string() }).safeParse(error);
  if (!details.success) throw error;
  const { code, message } = details.data;
  if (["40001", "40P01"].includes(code)) throw error;
  const why = code.startsWith("23")
    ? "constraint"
    : code === "42501"
      ? "permission"
      : code === "42601"
        ? "syntax"
        : "other";
  throw new PathError("STATEMENT_FAILED", why, message.slice(0, 500));
}

export class Admission {
  constructor(
    readonly journal: PathJournal,
    readonly binding: StatementPort,
    readonly actions: readonly string[],
  ) {}
  private keyed(keyValue: string) {
    const j = this.journal;
    return new PathJournal(j.db, j.caller, keyValue);
  }
  async submit(raw: unknown) {
    const input = Submit.parse(raw);
    const j = this.keyed(input.idempotencyKey);
    const caller = j.caller;
    if (
      input.application !== caller.application ||
      input.slicer !== this.binding.slicer ||
      input.language !== this.binding.language
    )
      stop("SCOPE_DENIED", "binding");
    const purpose = [caller.purpose, input.additionalPurpose].filter(Boolean).join(" / ");
    if (purpose.length > 500) stop("INVALID_CONTRACT", "purpose");
    const checklist =
      this.binding.readback === undefined ? {} : { readback: ReadbackPlan.parse(this.binding.readback) };
    return j.once("ingest.submit", input, async (intentId) => {
      const findings = z
        .array(Finding)
        .max(64)
        .parse(await this.binding.inspect(input));
      const { statement, application, language, slicer, serves } = input;
      const statementHash = digestBytes(Buffer.from(statement));
      const intent = {
        intentId,
        application,
        language,
        statement,
        statementHash,
        purpose,
        ...(serves ? { serves } : {}),
        slicer,
        origin: caller.origin,
        state: findings.length ? "refused" : "submitted",
      };
      return { subject: intentId, data: { input, statementHash, ...checklist }, reply: { intent, findings } };
    });
  }
  private async load(intentId: string) {
    const j = this.journal;
    const first = await j.find(intentId, "ingest.submit");
    if (first.purpose !== j.caller.purpose || first.pin !== j.caller.pin) stop("SCOPE_DENIED", "intent");
    const input = Submit.parse(first.data.input);
    if (z.array(Finding).parse(first.response.findings).length) stop("INTENT_STATE", "refused");
    const events = (await j.history(intentId)).filter((e) => e.operation.startsWith("ingest."));
    const applied = events.find((e) => e.operation === "ingest.apply" && e.data.committed === true);
    const preview = events.findLast((e) => e.operation === "ingest.preview" || e.data.repreview === true);
    const approved = events.find((e) => e.operation === "ingest.approve" && preview && e.seq > preview.seq);
    return { first, input, preview, approved, applied };
  }
  private checklist(first: StoredEvent) {
    const digest = (plan: unknown) => (plan === undefined ? undefined : hash(ReadbackPlan.parse(plan)));
    const readbackHash = digest(first.data.readback);
    if (readbackHash !== digest(this.binding.readback)) stop("SCOPE_DENIED", "readback_pin");
    return readbackHash === undefined ? {} : { readbackHash };
  }
  private async compute(first: StoredEvent, input: Proposal, expected?: string) {
    const j = this.journal;
    const checklist = this.checklist(first);
    const current = key.parse(await this.binding.head(j.db));
    if (expected !== undefined && current !== expected) stop("HEAD_MISMATCH", "knowledge");
    await j.db.query("savepoint ks_preview");
    let delta: Delta;
    try {
      await this.binding.lockHead(j.db, current);
      delta = result.parse(await this.binding.execute(j, input, first.actor));
    } catch (error) {
      await this.undo();
      return statementFailure(error);
    }
    const { changes, postconditions, rowChecks } = delta;
    const rowCheckManifestHash = hash(rowChecks);
    const digest = hash({
      head: current,
      statementHash: first.data.statementHash,
      tenant: j.caller.tenant,
      project: j.caller.project,
      origin: first.event_id,
      profile: j.caller.pin,
      binding: sha.parse(this.binding.bindingHash),
      checks: sha.parse(this.binding.checksHash),
      changes,
      postconditions,
      rowCheckManifestHash,
      ...checklist,
    });
    const changeSet = measured({ hash: digest, head: current, ...project(changes) });
    const reply = {
      intentId: first.event_id,
      changeSet,
      rowChecks: rowChecks.slice(0, 200),
      rowCheckCount: rowChecks.length,
      omittedRowChecks: Math.max(0, rowChecks.length - 200),
      rowCheckManifestHash,
      postconditions,
    };
    const data = {
      hash: digest,
      ...checklist,
      head: current,
      changes,
      rowChecks,
      postconditions,
      passed: rowChecks.every((c) => c.outcome) && postconditions.every((c) => c.ok),
    };
    return { data, reply, reference: delta.reference };
  }
  private async undo() {
    await this.journal.db.query("rollback to savepoint ks_preview");
    await this.journal.db.query("release savepoint ks_preview");
  }
  async preview(raw: unknown) {
    const input = Preview.parse(raw);
    return this.journal.once("ingest.preview", input, async () => {
      const intent = await this.load(input.intentId);
      if (intent.applied) stop("INTENT_STATE", "applied");
      const { data, reply } = await this.compute(intent.first, intent.input, input.expectedHead);
      await this.undo();
      return { subject: input.intentId, data, reply };
    });
  }
  async approve(raw: unknown) {
    const input = Approve.parse(raw);
    const j = this.keyed(input.idempotencyKey);
    const { kind, id } = j.caller;
    if (kind !== "human") stop("FORBIDDEN", "person_only");
    return j.once("ingest.approve", input, async () => {
      const { first, preview, approved, applied } = await this.load(input.intentId);
      if (first.actor === id) stop("FORBIDDEN", "self_approval");
      if (applied) stop("INTENT_STATE", "applied");
      if (!preview) stop("INTENT_STATE", "not_previewed");
      if (preview.data.readbackHash !== this.checklist(first).readbackHash) stop("SCOPE_DENIED", "readback_pin");
      if (preview.data.hash !== input.changeSetHash) stop("INTENT_STATE", "stale_preview");
      if (!preview.data.passed) stop("POSTCONDITION_FAILED", "preview");
      if (preview.data.head !== (await this.binding.head(j.db))) stop("HEAD_MISMATCH", "knowledge");
      const reply = approved?.response ?? {
        intentId: input.intentId,
        approvedBy: { kind, id },
        approvedAt: new Date().toISOString(),
        changeSetHash: input.changeSetHash,
      };
      return { subject: input.intentId, data: { preview: preview.event_id, hash: input.changeSetHash }, reply };
    });
  }
  async apply(raw: unknown) {
    const input = Apply.parse(raw);
    const j = this.keyed(input.idempotencyKey);
    if (!this.actions.includes("intent.apply") || !["service", "human"].includes(j.caller.kind))
      stop("FORBIDDEN", "intent.apply");
    return j.once("ingest.apply", input, async (receiptId) => {
      const subject = input.intentId;
      const intent = await this.load(subject);
      if (intent.applied)
        return { subject, data: { recovered: intent.applied.event_id }, reply: intent.applied.response };
      if (!intent.approved || !intent.preview) stop("INTENT_STATE", "not_approved");
      const { data, reply, reference } = await this.compute(intent.first, intent.input, input.expectedHead);
      if (data.hash !== intent.approved.data.hash) {
        await this.undo();
        // The outer transaction commits this replacement preview and the refusal together.
        return {
          subject,
          data: { ...data, repreview: true, preview: reply },
          reply: { code: "INTENT_STATE", reason: "changed_since_preview" },
        };
      }
      if (!data.passed) stop("POSTCONDITION_FAILED", data.postconditions.find((c) => !c.ok)?.name ?? "row_checks");
      const uses = data.changes.filter((c) => c.name === this.binding.usesRelation && c.op === "insert").length;
      if (uses && !this.actions.includes("use.record")) stop("FORBIDDEN", "use.record");
      await j.db.query("release savepoint ks_preview");
      const receipt = {
        receiptId,
        intentId: subject,
        statementHash: intent.first.data.statementHash,
        changeSetHash: data.hash,
        head: await this.binding.head(j.db),
        appliedAt: new Date().toISOString(),
        outputRevision: intent.input.serves?.outputRevision ?? null,
        uses,
      };
      return {
        subject,
        data: {
          committed: true,
          reference,
          approval: intent.approved.event_id,
          ...(data.readbackHash ? { readbackHash: data.readbackHash } : {}),
        },
        reply: { receipt },
      };
    });
  }
  async receipt(raw: unknown) {
    const { receiptId } = ReceiptLookup.parse(raw);
    const event = await this.journal.find(receiptId, "ingest.apply");
    if (!event.data.committed || event.purpose !== this.journal.caller.purpose || event.pin !== this.journal.caller.pin)
      stop("NOT_FOUND", "receipt");
    return event.response;
  }
}
