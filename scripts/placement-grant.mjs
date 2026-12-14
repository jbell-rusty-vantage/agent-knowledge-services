// Fault injection for the disposable HTTP path fixture. The grant changes only
// after the real bound statement has staged its delta inside the transaction.
import assert from "node:assert/strict";

async function inventory({ countClaims, native, receiptCount, tenant }) {
  const result = await native((db) =>
    db.query(
      `select
      (select count(*) from evidence.claim_evidence_link where tenant_id=$1) as links,
      (select count(*) from evidence.locator where tenant_id=$1) as locators,
      (select count(*) from orchestration.operation_intent where tenant_id=$1) as intents,
      (select count(*) from orchestration.operation_receipt r
        join orchestration.operation_intent i on i.id=r.intent_id where i.tenant_id=$1) as operations,
      (select count(*) from orchestration.operation_receipt_target where tenant_id=$1) as targets`,
      [tenant],
    ),
  );
  return { claims: await countClaims(), receipts: await receiptCount(), ...result.rows[0] };
}

export async function exerciseGrantChange(options) {
  const { apply, call, key, revoked, runtime } = options;
  const request = key();
  const input = { ...apply, idempotencyKey: key() };
  const before = await inventory(options);
  assert.equal(before.claims, 0);
  assert.equal(before.receipts, 0);
  const staged = [];
  const port = runtime.statements;
  const execute = port.execute;
  port.execute = async function (...args) {
    const delta = await execute.apply(this, args);
    assert(delta.changes.length > 0);
    staged.push(delta.changes.map(({ name, op }) => ({ name, op })));
    if (options.boundary === "binding") runtime.pin = options.otherPin;
    else revoked.add("worker");
    return delta;
  };
  let denied;
  try {
    denied = await call("worker", "ingest.apply", input, request, 403);
    assert.equal(staged.length, 1);
    assert(!Object.hasOwn(denied, "receipt"));
  } finally {
    port.execute = execute;
    runtime.pin = options.pin;
  }
  const after = await inventory(options);
  assert.deepEqual(after, before);
  return { before, request, staged, denied, after, pin: options.pin, changed: options.otherPin };
}

export async function checkBlockedReplay({ apply, call, countClaims, key, receiptCount, revoked, effect }) {
  revoked.add("worker");
  try {
    const denied = await call("worker", "ingest.apply", apply, key(), 403);
    assert(!JSON.stringify(denied).includes(effect.receipt.receiptId));
    const after = { claims: await countClaims(), receipts: await receiptCount() };
    assert.deepEqual(after, { claims: 1, receipts: 1 });
    return { denied, after };
  } finally {
    revoked.delete("worker");
  }
}
