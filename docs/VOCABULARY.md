# Evidence and operation states

Identify the contract before interpreting a status. See [all permitted next states](REFERENCE.md#transitions) and [implementation paths](CODE-MAP.md).

## Three different views of work

- **Core** [state machines](../packages/core/src/domain/state-machines.ts) check row version and digest before a transition. `proposed` can queue or cancel. A worker can take `queued` to `running`. A review or quarantine can lead back to the queue. Failed or cancelled work can requeue or be superseded. Success can only be superseded. Stale guards require a fresh read. A legal transition grants no permission to request it.
- **Platform** [OperationStatusSchema](../packages/contracts/src/integration.ts) exposes `queued`, `running`, `needs_review`, `quarantined`, `succeeded`, `failed` and `cancelled`. Core also has `proposed` and `superseded`. Promotion and publication have their own approval and withdrawal transitions. [Manifest](../packages/contracts/versions/1.0.0.json) marks `assert.promotion_decision`, `assert.review_decision` and `transform.decision` as person only.
- **Signed K01** [handle](../packages/knowledge-operation-protocol/src/handle.ts) pins tenant, application, binding, operation ID and protocol. Poll `queued`, `running`, `waiting_review` or `cancelling`. A cancel request can race a completed effect. `succeeded`, `partial`, `held` and `rejected` are terminal domain outcomes. `failed` and `cancelled` are also terminal. Preserve the [typed error](../packages/host/src/knowledge-operation/errors.ts) alongside HTTP status, including `BUDGET_EXHAUSTED` with 429. Do not reinterpret a hold as a retryable transport failure.

## Receipt, admission and placement

[Signed receipt](../packages/knowledge-operation-protocol/src/receipt.ts) outcomes are `applied`, `noop`, `partial`, `rejected` and `pending_dispatch`. Delivery can be `pending`, `dispatched`, `applied`, `revoked` or `failed`. For an uncertain effect use the [receipt lookup](../apps/verification-executor/src/knowledge-operation/http.ts) by effect key. Keep `found`, `not_found` and `unresolved` distinct. Reconcile before any repeat write. [Assessment](../packages/knowledge-operation-protocol/src/assessment.ts) distinguishes `admitted`, `held` and `rejected`. A restricted candidate or an evidence score does not establish admission.

In [statement admission](../packages/knowledge-db/src/ingestion/admission.ts), submission precedes preview. Only another human may approve a passing, current preview. Apply requires `intent.apply` and an authorized human or service. A changed delta rolls back and records a replacement preview with `changed_since_preview`. Recheck and obtain fresh approval. Request ID reuse with different operation, input or caller fingerprint raises `CONFLICT`.

[Placement readback](../packages/knowledge-db/src/ingestion/readback.ts) requires a separate active service and a committed receipt bound to the plan, actor separation, purpose, pin, hashes and approval. Exact must be first and paraphrase within ten with the right span. Forbidden must return nothing.

| Disposition | Action |
| --- | --- |
| `pending` | No attempt or a timeout without a stronger finding. Preserve incomplete evidence. |
| `placed_but_not_findable` | Investigate an absent target, wrong span or rank outside the window. |
| `isolation_review` | A forbidden hit takes precedence and survives later successes. Withhold identifiers. |
| `review_only` | The checklist passed. Review again at handoff against current access. |

All return `mayPublish: false`. These fixture-backed decisions do not establish publication, deployment or acceptance.
