# Checkpoint 4 · From question to evidence

Open [the local review](checkpoint-4.html) directly. Keep [the display script](checkpoint-4.js) and [recorded profiles](../fixtures/checkpoint-4/review.js) in place. No server, connection profile or provider is required. All examples are fictional. Nothing on this page runs a workflow or changes permissions.

From a built KS checkout with the BellLabs Design and Biotech siblings, replay the entire checkpoint in PowerShell.

```powershell
Set-Location D:\dev\BellLabs\platform\agent-knowledge-services
node --import tsx scripts/checkpoint-4.mjs
```

The [runner](../scripts/checkpoint-4.mjs) checks E02, starts two fresh U37 readers, replays both schema selections and verifies the resolved profiles against the retained record. Expect six matching chat and stage profiles and six refusals with tool calling removed. A mismatch stops the proof. Preserve the frozen inputs and investigate before adding a new fixture version.

## Review in three steps

1. Select **Independent retrieval** in Chat. Switch to **Workflow stage**. Compare the profile hash, allowed actions and exclusions. Try **Remove tool calling**. All three jobs require tools. The selected job loses its scoped grants and cannot start. Restore the capability. The earlier evidence stays visible as history.
2. Open **Inspect route, slice and sample**. The AI Engineer question needed a more precise schema search for API rate limit history. The candidate proposes `model_offering` and `offering_limit` in rpm. SDK and workflow passages stay documents. Biotech uses a read-only projection of label and trial declarations. Copying the optional example amount of 7 fails the original-source check in each domain. Nothing is applied.
3. Under **Evidence**, open the earlier answer, corrected answer and structured field. Each links to its own span and the exact source. May 2 remains the valid date. The knowledge cutoff advances from May 2 to May 4. The new notice or label applies from May 1 and was learned May 3. The old use needs review. Inspect the reviewer’s uncovered sentence, the missing judgment, the attributed contrary account and the open question. Switch domains and repeat.

## What is exercised

| Step | Operation or record | Boundary |
| --- | --- | --- |
| Resolve the job | [Checkpoint 0 presets](../fixtures/checkpoint-0/jobs.json), [effective grants](../fixtures/checkpoint-0/effective-jobs.json), [checkpoint 1 tools](../fixtures/checkpoint-1/review.json) and [binding proof](../fixtures/checkpoint-2/binding.json) | Intersect each job’s scoped IDs with the recorded read tools. The newer named retrieval method is distinct from the archived SDK excerpt despite the same skill version. Only the selected methods and grants apply. MC resolution, preset persistence and the actual gateway are pending. |
| Select and preview | `schema.search` and `schema.get` describe the discovery surface. The [lab selector](../scripts/domain-walk.mjs) explicitly expands with `schema.slice`. AI Engineer offers `ingest.plan`. | The scripted preview checks the slice and locator. Biotech produces a local comparison proposal only. A changed head retires active guidance. Person-only decisions and apply are denied. |
| Inspect questions, gaps and premises | [Fresh process](../scripts/checkpoint-reader.mjs), scoped `retrieve.query`, `retrieve.evidence_units` and `inspect.read` settings | The reader receives question records and binding pins. Search and raw reopen use the offline adapter. No live retrieval.run grant, producer transcript or answers. The [targeted evaluator](../scripts/check-targeted-replay.mjs) checks ranks, time, links and uses only after both runs. |
| Record, resume and assess | [Journal](../scripts/evidence-selection.mjs) and [versioned evidence](../fixtures/domain-evidence/companion.v1.json) | Resume deserializes scoped records and reopens prior bytes. The earlier judgment remains addressable. Encounter, assessment and selection digests are offline references. No durable encounter service or general-purpose semantic judge. |
| Assemble and reopen | [Companion checks](evidence-companion.md) and [use-to-hit joins](../fixtures/domain-retrieval/targeted.v1.json) | Each required use resolves to ranked, authorized raw bytes. The failure exercise removes a ledger entry while leaving its body in place. Only the corrected census clears. Restricted drafts remain unadmitted. |

The [retrieval comparison](domain-retrieval.md) counts served lookups. The job cards estimate context from the displayed fixture parts using UTF-8 bytes divided by four, rounded up per lookup. The [U57 timing controls](../fixtures/checkpoint-3/comparison.json) concern historical schema selection only. Guidance off deliberately abstains. Both modes run the same tenant isolation check. No ranking, product setting or real agent performance conclusion follows.

## Verification and limits

The checkpoint leaves 191 historical JSON rows plus five later observations at 105 distinct texts with no verified 141-case manifest. No historical import or tuning. DB P02 and paired P03, U54 routing, U34 encounters, U35 receipts, U36 placement and U38 installed readback keep their own gates. See [the assignment](../../../belllabs-design/platform/sprints/KS-NEXT-SESSION.md), [the DB field gaps](evidence-companion.md#unmapped-fields-for-the-db-and-mc-owners) and [the dated check log](../../../belllabs-design/platform/sprints/STATUS.md#record-a-change).

```powershell
node --import tsx scripts/domain-evidence.mjs
node --import tsx scripts/check-domain-retrieval.mjs
node scripts/checkpoint-3.mjs --regression
./dev check
./dev trace check
./dev check --full
```

**Review pending.** Should chat and workflow composition show the same expandable job summary before execution? I recommend the same role, domain, allowed actions, output and blocked capabilities first. Keep tools, versions and examples on demand.
