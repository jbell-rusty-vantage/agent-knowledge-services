import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID as uuid } from "node:crypto";
import { hash } from "../packages/knowledge-db/src/ingestion/path-journal.ts";
import { PlacementReadback, ReadbackPlan } from "../packages/knowledge-db/src/ingestion/readback.ts";

// Use journal fixtures for boundary cases. Installed proofs use the actual journal and signed consumer.
function fixture() {
  const receiptId = uuid(),
    intentId = uuid(),
    approval = uuid(),
    preview = uuid(),
    target = uuid();
  const source = { capture: uuid(), digest: hash("abc"), start: 1, end: 3 };
  const questions = ["exact", "paraphrase", "forbidden"].map((expect) => ({
    expect,
    id: expect,
    channel: expect === "forbidden" ? "other" : "evidence",
    text: expect,
    feature: "feature",
  }));
  const policy = hash(questions);
  const plan = ReadbackPlan.parse({ version: "placement-readback@1", source, questions, policy });
  const planHash = hash(plan);
  const receipt = {
    receiptId,
    intentId,
    statementHash: hash("plan"),
    changeSetHash: hash("delta"),
    outputRevision: uuid(),
    head: "7",
  };
  const history = [];
  const scope = { purpose: "study", pin: hash("pin") };
  const event = (id, operation, data, response = {}) => ({
    ...scope,
    actor: id,
    subject: intentId,
    event_id: id,
    operation,
    data,
    response,
  });
  const events = {
    [intentId]: event(intentId, "ingest.submit", { statementHash: receipt.statementHash, readback: plan }),
    [approval]: event(approval, "ingest.approve", { preview, hash: receipt.changeSetHash }),
    [preview]: event(preview, "ingest.preview", { passed: true, hash: receipt.changeSetHash, readbackHash: planHash }),
    [receiptId]: event(
      receiptId,
      "ingest.apply",
      { committed: true, approval, reference: "native", readbackHash: planHash },
      { receipt },
    ),
  };
  const journal = {
    caller: { ...scope, id: uuid(), kind: "service" },
    async lock() {},
    async find(id, op) {
      assert.equal(events[id].operation, op);
      return events[id];
    },
    async once(op, _input, commit) {
      const id = uuid(),
        record = await commit(id);
      history.push({ ...event(id, op, record.data, record.reply), subject: receiptId });
      return record.reply;
    },
    async history(id) {
      assert.equal(id, receiptId);
      return history;
    },
  };
  const binding = {
    active: () => true,
    policy,
    async target(ref) {
      assert.equal(ref, "native");
      return target;
    },
  };
  const service = new PlacementReadback(journal, binding);
  const found = { target, source };
  const exact = { id: "exact", status: "ok", hits: [found] };
  const hidden = { id: "forbidden", status: "ok", hits: [] };
  const attempt = (rank = 1) => ({
    receiptId,
    planHash,
    answers: [
      exact,
      {
        id: "paraphrase",
        status: "ok",
        hits: [...Array.from({ length: rank - 1 }, () => ({ target: uuid() })), found],
      },
      hidden,
    ],
  });
  return { service, events, journal, binding, receipt, receiptId, approval, preview, target, plan, attempt, history };
}
test("a complete checklist is sealed and the blind view discloses no keys or answers", async () => {
  const { service, plan, target, receiptId } = fixture();
  const view = await service.questions(receiptId);
  assert.deepEqual(Object.keys(view.questions[0]).sort(), ["channel", "id", "text"]);
  assert(!JSON.stringify(view).includes(target));
  for (const broken of [
    plan.questions.slice(1),
    [...plan.questions, plan.questions[1]],
    plan.questions.map((q) => ({ ...q, feature: q.id })),
    plan.questions.map((q) => ({ ...q, text: "same" })),
  ]) {
    assert.equal(ReadbackPlan.safeParse({ ...plan, questions: broken }).success, false);
  }
});
test("rank ten qualifies for review, rank eleven does not. Neither approves publication", async () => {
  const { service, receiptId, attempt } = fixture();
  assert.equal((await service.review(receiptId)).disposition, "pending");
  for (const [rank, state] of [
    [10, "review_only"],
    [11, "placed_but_not_findable"],
    [1, "review_only"],
  ]) {
    const value = await service.record(attempt(rank));
    assert.equal(value.disposition, state);
    assert.equal(value.results[1].rank, rank);
    assert.equal(value.mayPublish, false);
    assert.equal((await service.review(receiptId)).disposition, state);
  }
});
test("timeouts, missing passages and substitutions stay distinct", async () => {
  for (const [item, reason] of [
    [{ status: "timeout" }, "timeout"],
    [{ status: "ok", hits: [] }, "absent_target"],
    [{ status: "ok", hits: [{ target: uuid() }] }, "absent_target"],
  ]) {
    const { service, attempt } = fixture();
    const packet = attempt();
    packet.answers[1] = { id: "paraphrase", ...item };
    const value = await service.record(packet);
    assert.equal(value.results[1].reason, reason);
    assert.equal(value.disposition, reason === "timeout" ? "pending" : "placed_but_not_findable");
  }
  const { service, attempt } = fixture();
  const packet = attempt();
  const first = packet.answers[0].hits[0];
  first.source = { ...first.source, start: 0 };
  assert.equal((await service.record(packet)).results[0].reason, "wrong_span");
});
test("isolation review survives a later good attempt and never exposes the forbidden ID", async () => {
  const { service, receiptId, attempt, history } = fixture();
  const data = attempt(),
    secret = uuid();
  data.answers[2].hits = [{ target: secret }];
  assert.equal((await service.record(data)).disposition, "isolation_review");
  await service.record(attempt());
  const result = await service.review(receiptId);
  assert.equal(result.disposition, "isolation_review");
  assert.equal(result.attempts.length, 2);
  assert(!JSON.stringify(history).includes(secret));
});
test("require independent service, current access, authentic manifest, approval and receipt", async () => {
  for (const edit of [
    (v) => (v.journal.caller.kind = "human"),
    (v) => (v.journal.caller.id = v.approval),
    (v) => (v.journal.caller.id = v.receipt.intentId),
    (v) => (v.journal.caller.id = v.receiptId),
    (v) => (v.binding.policy = hash("another")),
    (v) => (v.events[v.preview].data.passed = false),
    (v) => (v.events[v.approval].data.hash = hash("wrong")),
    (v) => (v.events[v.receiptId].pin = hash("wrong")),
    (v) => (v.events[v.receiptId].purpose = "other"),
    (v) => (v.events[v.receiptId].data.committed = false),
    (v) => delete v.events[v.receiptId].data.readbackHash,
    (v) =>
      (v.binding.target = async () => {
        v.binding.active = () => false;
        return v.target;
      }),
  ]) {
    const value = fixture();
    edit(value);
    await assert.rejects(value.service.record(value.attempt()), /FORBIDDEN|NOT_FOUND|SCOPE_DENIED|INVALID_CONTRACT/);
    assert.equal(value.history.length, 0);
  }
});
test("late revocation defeats handoff. Reordering, omission and foreign plans fail", async () => {
  const { service, journal, binding, attempt, receiptId, history } = fixture();
  for (const edit of [(p) => p.answers.reverse(), (p) => p.answers.pop(), (p) => (p.planHash = hash("other"))]) {
    const packet = attempt();
    edit(packet);
    await assert.rejects(service.record(packet), /checklist|readback_pin/);
  }
  assert.equal(history.length, 0);
  await service.record(attempt());
  journal.history = async () => {
    binding.active = () => false;
    return history;
  };
  await assert.rejects(service.review(receiptId), /readback_scope/);
});
