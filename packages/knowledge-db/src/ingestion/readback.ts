import { z } from "zod";
import { hash, key, measured, type PathJournal, sha, stop } from "./path-journal.js";

const locator = z
  .strictObject({
    capture: z.uuid(),
    digest: sha,
    start: z.number().int().nonnegative().safe(),
    end: z.number().int().positive().safe(),
  })
  .refine((s) => s.end > s.start);

const question = z.strictObject({
  id: key,
  feature: key,
  text: z.string().trim().min(1).max(2048),
  channel: key,
  expect: z.enum(["exact", "paraphrase", "forbidden"]),
});

/** Supplied by the authorized binding before preview, never by the reader. */
export const ReadbackPlan = z
  .strictObject({
    version: z.literal("placement-readback@1"),
    policy: sha,
    source: locator,
    questions: z.array(question).min(3).max(32),
  })
  .refine(({ questions }) => {
    if (new Set(questions.map((q) => q.id)).size !== questions.length) return false;
    for (const feature of new Set(questions.map((q) => q.feature))) {
      const group = questions.filter((q) => q.feature === feature);
      if (new Set(group.map((q) => q.expect)).size !== 3) return false;
      if (group.some((q) => q.expect === "paraphrase" && group.some((e) => e.expect === "exact" && e.text === q.text)))
        return false;
    }
    return true;
  });
export type ReadbackPlan = z.infer<typeof ReadbackPlan>;

const committed = z.object({
  receiptId: z.uuid(),
  intentId: z.uuid(),
  statementHash: sha,
  changeSetHash: sha,
  head: key,
  outputRevision: key,
});
const answer = z.discriminatedUnion("status", [
  z.strictObject({ id: key, status: z.literal("timeout") }),
  z.strictObject({
    id: key,
    status: z.literal("ok"),
    hits: z.array(z.strictObject({ target: key, source: locator.optional() })).max(100),
  }),
]);
const evidence = z.strictObject({ planHash: sha, receiptId: z.uuid(), answers: z.array(answer).max(32) });
type Observation = z.infer<typeof evidence>;
const recorded = "placement.readback";
const state = z.enum(["pending", "isolation_review", "placed_but_not_findable", "review_only"]);

/** A restricted service passes observed results from a separate read connection.
 * The transaction authenticates the receipt and resolves its native target. No write port is exposed.
 * Never map this interface to agent-supplied assertions of success. */
export interface ReadbackBinding {
  active(): boolean;
  policy: string;
  target(reference: string): Promise<string>;
}

function assessReadback(plan: ReadbackPlan, target: string, answers: Observation["answers"]) {
  if (answers.length !== plan.questions.length) stop("INVALID_CONTRACT", "checklist");
  const results = plan.questions.map((q, i) => {
    const observation = answers[i];
    if (!observation || observation.id !== q.id) stop("INVALID_CONTRACT", "checklist");
    if (observation.status === "timeout") return { id: q.id, reason: "timeout" };
    const { hits } = observation;
    // Never record a forbidden identifier in the ordinary reader's response.
    if (q.expect === "forbidden") return { id: q.id, reason: hits.length ? "unauthorized_hit" : "absent" };
    const offset = hits.findIndex((h) => h.target === target);
    const found = hits[offset];
    const reason = !found
      ? "absent_target"
      : offset >= (q.expect === "exact" ? 1 : 10)
        ? "outside_window"
        : !found.source || hash(found.source) !== hash(plan.source)
          ? "wrong_span"
          : "found";
    return {
      id: q.id,
      reason,
      ids: hits.slice(0, 10).map((h) => h.target),
      rank: found ? offset + 1 : null,
      locator: found?.source ?? null,
    };
  });
  const reasons = new Set(results.map((r) => r.reason));
  const disposition = reasons.has("unauthorized_hit")
    ? "isolation_review"
    : ["absent_target", "outside_window", "wrong_span"].some((code) => reasons.has(code))
      ? "placed_but_not_findable"
      : reasons.has("timeout")
        ? "pending"
        : "review_only";
  return { results, disposition };
}

export class PlacementReadback {
  constructor(
    readonly journal: PathJournal,
    readonly binding: ReadbackBinding,
  ) {}
  private check() {
    if (!this.binding.active() || this.journal.caller.kind !== "service") stop("FORBIDDEN", "readback_scope");
  }
  private async load(receiptId: string) {
    this.check();
    const j = this.journal;
    const effect = await j.find(receiptId, "ingest.apply");
    if (effect.data.committed !== true || effect.pin !== j.caller.pin || effect.purpose !== j.caller.purpose)
      stop("NOT_FOUND", "receipt");
    if (!effect.data.readbackHash) stop("INVALID_CONTRACT", "unbound_receipt");
    const receipt = committed.parse(effect.response.receipt);
    const submit = await j.find(receipt.intentId, "ingest.submit");
    const approval = await j.find(z.uuid().parse(effect.data.approval), "ingest.approve");
    const preview = await j.find(z.uuid().parse(approval.data.preview), "ingest.preview");
    if (
      [submit, approval, preview, effect].some(
        (e) =>
          e.actor === j.caller.id ||
          e.pin !== j.caller.pin ||
          e.purpose !== j.caller.purpose ||
          e.subject !== receipt.intentId,
      )
    )
      stop("FORBIDDEN", "independent_reader");
    const plan = ReadbackPlan.parse(submit.data.readback);
    const planHash = hash(plan);
    if (
      this.binding.policy !== plan.policy ||
      receipt.receiptId !== receiptId ||
      receipt.statementHash !== submit.data.statementHash ||
      preview.data.readbackHash !== planHash ||
      effect.data.readbackHash !== planHash ||
      approval.data.hash !== receipt.changeSetHash ||
      preview.data.hash !== receipt.changeSetHash ||
      preview.data.passed !== true
    )
      stop("SCOPE_DENIED", "readback_pin");
    const target = key.parse(await this.binding.target(key.parse(effect.data.reference)));
    this.check();
    return { receiptId, receipt, target, plan, planHash };
  }
  /** Fetch only the questions. The trusted evaluator keeps the expected locator and target. */
  async questions(receiptId: string) {
    const { plan, planHash } = await this.load(receiptId);
    return measured({
      receiptId,
      planHash,
      questions: plan.questions.map(({ id, text, channel }) => ({ id, text, channel })),
    });
  }
  /** Same key replays the same observation. A new observation never replaces the original. */
  async record(raw: unknown) {
    const input = evidence.parse(raw);
    const j = this.journal;
    await j.lock();
    const { receiptId, receipt, plan, planHash, target } = await this.load(input.receiptId);
    if (input.planHash !== planHash) stop("SCOPE_DENIED", "readback_pin");
    const value = await j.once(recorded, input, async (id) => {
      const { results, disposition } = assessReadback(plan, target, input.answers);
      return {
        subject: receiptId,
        data: { planHash, disposition },
        reply: { id, receipt, planHash, results, disposition, mayPublish: false },
      };
    });
    this.check();
    return value;
  }
  /** Call again at handoff. Historical positive responses are never authority for a new use. */
  async review(receiptId: string) {
    const j = this.journal;
    await j.lock();
    const { receipt, planHash } = await this.load(receiptId);
    const attempts = (await j.history(receiptId)).filter((e) => e.operation === recorded);
    if (attempts.some((e) => e.data.planHash !== planHash || e.purpose !== j.caller.purpose || e.pin !== j.caller.pin))
      stop("SCOPE_DENIED", "readback_pin");
    const statuses = attempts.map((e) => state.parse(e.data.disposition));
    const disposition = statuses.includes("isolation_review") ? "isolation_review" : (statuses.at(-1) ?? "pending");
    this.check();
    return measured({ receipt, planHash, attempts: attempts.map((e) => e.event_id), disposition, mayPublish: false });
  }
}
