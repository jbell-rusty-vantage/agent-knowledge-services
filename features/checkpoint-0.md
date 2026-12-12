# Checkpoint 0 · Catalog, reports and database handoff

**12 December 2026 · Engineering evidence for P02 · John’s review pending**

Open [the offline walkthrough](checkpoint-0.html). Run `node scripts/checkpoint-0.mjs` from `platform/agent-knowledge-services` to reproduce it. Use the built KS workspace and the sibling MC checkout with its installed Python environment. The command checks the saved page for drift. Use `--render` to regenerate it after reviewing fixture differences. No service, credentials or paid model are required.

## Inspect one operation

Ask how to poll an operation. The [first six replies](../fixtures/operation-baseline/replies.jsonl) describe `operation:operation_status` and then try `operation:missing`. Expect HTTP 200, MCP success and CLI 0, followed by 404, error and 2. These are catalog reads. The second case tests absence. The separate judge case below tests authority.

The [registry](../packages/contracts/src/operations/registry.ts) generates [K1 1.0.0](../packages/contracts/versions/1.0.0.json). Find `operation.status`, a non-durable read for a person, agent or service with `knowledge.read`. Its only input is a required UUID `operationId`. Legacy bounds apply. The handler is `operations.status`. HTTP uses `GET /v1/operations/{operationId}`. The CLI accepts `ks knowledge operation status` and the promotion alias. MCP still exposes `knowledge_promotion_status`. That name hides the general read. I recommend testing the proposed `knowledge_operation` grouping with a fresh reader before changing aliases.

The [matrix](../fixtures/operation-baseline/matrix.json) and [empty change list](../fixtures/operation-baseline/changes.json) retain 137 offline cases. Many test admission or empty ports. The generated catalog has 115 prior entries plus the offline `system.about` handler. We matched 80 platform routes. The 13 proposed public tools, live gateway wiring and remaining adapter retirement await U32. See [transport exclusions and proofs](platform-api-mcp-and-ks.md).

## Resolve a report

Request the [first compatibility vector](../fixtures/checkpoint-0/compatibility.json) with `subject_entity=sdk`. The [binding](../packages/bindings/aiengineer-postgres/src/report-projection.ts) checks tenant, application, binding, read action and an exact authorized tuple of key, profile and three hashes. The [MC verifier](../scripts/check-mc-projection.py) resolves the stage using MC’s compiler and independently hashes the result. The [KS verifier](../scripts/check-report-projection.mjs) checks 23 refusals including missing facet, absent profile and cross-version substitution. The stage caps Markdown at 32,768 UTF-8 bytes. At the boundary 32,768 bytes and 128 assertions pass, 32,769 and 129 fail.

| Installed example | Effective form and obligation | Registration |
| --- | --- | --- |
| [Seed report@1](../fixtures/checkpoint-0/report.json) | evidence_report@1, text, subject_entity, assertion IDs for every finding | None |
| [typed-report@1](../fixtures/checkpoint-0/typed_candidate.json) | Same key, file, subject_entity | Named judges in the acceptance fixture |
| [fixture-report@1](../fixtures/checkpoint-0/rs1.json) | evidence_report@2, file, topic and assertion/span pairs | RS1 fixture only. The listed fixture-export-local profile is absent here |

The [signed service replay](../fixtures/operation-baseline/candidate.json) dispatches the same effect twice to a disposable candidate port. One write and one restricted receipt survive. The named judge can reopen matching bytes. A different judge gets `SCOPE_DENIED`. Wrong bytes give `EXACT_REVISION_UNAVAILABLE`. MC’s dispatcher rejects a public audience before custody and reconciles a mismatched revision. Its transport and byte store are substitutes. Registration, admission, application and publication remain distinct. These probes establish no installed database postcondition.

## Pins for the database owner

These SHA-256 values identify the inputs for comparing P02 and P03. The registry hashes its canonical document, K01 hashes the index and indexed schemas, and the projection hashes the whole resolved mapping. [Compiler inputs](../fixtures/checkpoint-0/mc-inputs.json) include profile bodies, transfer and stage settings. Each fixture above carries its own full pins.

| Input | SHA-256 |
| --- | --- |
| K1 1.0.0 candidate | `406e9fb2e322403496f369df8267f7cc10b1008afe22fb4eb0e3b04d5fc5ef76` |
| operation.status | `f2e1ec5fefcdfaea867179adcf8a7843d1718e8bc2da7a57776e1c7a880a33b6` |
| K01 2.0.0 | `35a797faaaca727f8a77c3892195340bf2df0ce9db0d072d64b160a6c060efa6` |
| SDK release note | `e0f1dc30479fb99e6a72725b001a660bc4def3593fdf886218b5fa71b5ce79ed` |
| AI Engineer evidence_report@1 card | `d410da8e896ac1e7549868d7355ed09406969bdc7a7274f21b82a6656b5c1516` |
| MC report@1 profile body | `0ad069339dd663b80246f1fb28b6a5a40d17dbd68bb2856025d69414ece86581` |
| Effective investigate/report | `25e799733897bc315cb23fc86676f671c7d9850273ed43ea76a2886d137068b9` |
| Seed projection shared by KS and MC | `88713bd566d749cbcded5ed9d043029fac53567ca569788540d34bc586a41e8f` |
| Typed fixture projection | `c9800a43b4c80adc7e68036d8924a79ac3826c313b9d855862652c6cf54e5dc6` |
| RS1 projection | `1efb196b6df7ba42e2b2e36943055651f4edd38d9e62661d9f75095c6810166b` |
| Compatibility vectors, LF file bytes | `c67d7c878bae52dbccef0183a8754d11cc3dcd549a097dbff804ebed38ba703c` |

From BellLabs run `python belllabs-design/platform/sprints/check_pins.py`. Exit 2 records drift. At inventory, KS f0bed40, MC 5e3c288e, DB 81ce3ea and AI 33492c5 had local changes. All four consumer pins still select 0.12.0. DB 0.14.0 embeds MC 2.1.0 (`160e1f75f0f0a34ed92b66cc2324c0c61586a70390b7632d64d6ed0c7739c3ec`) and KS 2.5.0 through 0008 (`00550d59a2fe487a80e97d746d1897234e2f98c246091c06e5d2d5a07b108b88`). KS package 2.6.0 contains SQL source 2.7.0 (`16c2a924a8379ad90c249f6c17174e0667bcfec4a8dff2fcfc1a34577ec2d1d5`). Neither a successor nor a deployment is approved.

## Field gaps for P02

The middle column records schema inspection. The right column identifies obligations to prove or add before cutting a release. Reuse existing fields or a versioned reference where the owner can demonstrate the invariant. These are questions for the component owners, without a proposed migration.

Sources include [KS SQL 0001–0010](../packages/knowledge-db-contract/component/migrations/), [candidate admission](../packages/bindings/aiengineer-postgres/src/output-candidate.ts), [MC 2.1.0](../../agentic-mission-control/packages/mission-control-db-contract/versions/2.1.0/schema.sql) and [AI Engineer migrations](../../../aiengineer/agent-engineer-db-contract/supabase/migrations/) for evidence, attempt recovery and product foundation.

| Unit and owner | Existing fields or checks | Missing link or proof requested |
| --- | --- | --- |
| U34 · AI Engineer and KS | `evidence.source_encounter` has id, tenant_id, source_id, provider_result_id, capture_id, encounter_kind, encountered_at, details, receipt_id. See source_provider_attempt and source_selection_revision | Attach KS encounter ID and idempotency key to search, selection, rejection and reason. Preserve attempt, retry predecessor, recapture guard, capture digest and rights decision. Prevent a search hit from becoming verified evidence by itself |
| U34 · KS | `origin` has tenant_id, origin_digest, application_id, installation_id, subject, operation_id, operation_attempt, execution_generation. `operation` has request_id, request_digest, result_ref | Bind observation and purpose to origin, caller scope, normalized query, policy, profile, binding, index, schema, domain head, encounter watermark, effective and known cutoffs. Freeze packet ID, digest, ordered hit refs, ranks, channels, passages, gaps or abstention. Replay after head movement |
| U35 · KS | `effect_dispatch` has tenant_id, effect_key, dispatch_id, dispatch_sequence, envelope_digest, semantic_payload_digest, bound_effect_digest, originating_origin_digest, caller_origin_digest | Persist or reference validated intent, scope, permitted calls, coverage, statement limits, change digest, rolled-back preview hash, expected head, approval actor, decision digest and expiry. Reject stale plans and scope escape before application |
| U35 · KS and domain | `effect_commit.native_ref`, `protocol_receipt.digest`, `effect_receipt` outcome, concurrency_before, concurrency_after, use_decision_id, affected_refs | Prove atomic head transition and one recoverable receipt after interruption. Link retrieval contract, independent reader, frozen packet digest, failed question and publication hold. Retry the read without repeating the write |
| E02 · KS | 0009 `output_candidate` has served_revision, producer, origin, effect_key, body_digest, subject_entity, assertions, missing_assertions. Reader rows bind tenant_id, candidate_id, subject, credential_ref. 0010 adds evidence and `report_capture` output_revision, candidate_id, effect_key, claims_revision, claims | Both migrations lie beyond 2.5.0. Preserve @2 topic mapped to subject_entity and exact wire version. Bind output revision to immutable body, ledger, bundle and envelope digests, then append receipts. Keep strict decoders. Reject changed bytes or unresolved evidence |
| E02 · KS | `report_revision` body_digest, ledger_artifact_id, assertion_refs. `occurrence` span_basis, span_start, span_end, block_path, quote_digest, obligations, assertion_id | Link declared and auditor-found uses, attribution, typed premises, exceptions and independent assessments. Validate acyclic support and unambiguous anchors for text, structured, collection, file, code change and receipt. Test repeated text and non-claims |
| E02 · KS and AI Engineer | `support_set` required, contrary. `fragment` source_ref, capture_digest, representation_digest, selector, resolver_version, rights_scope. `use_decision` subject_digest, bound_effect_digest, audience, disposition, revocation_epoch | Candidate admission checks assertion existence and required support membership. Resolve contrary evidence too. I found `authoring.work_revision` but could not locate the card’s literal `evidence.assertion_use` or executable `postcondition.uses_cite_assertions` in the checked domain migrations. Supply the exact mapping and prove both that every use resolves and every required finding has a use |
| U43 · MC | `output_revision` tenant_id, run_id, address, attempt, output, revision_id, hash, contract_hash, checks, stated. `output_candidate` target, registration_key, intent, state, receipt. `effective_run_configuration` lock_hash, plan_hash, graph_hash, stage_configurations | Bind the selected revision, profile, route and effective grants to the placement plan, change set, review evidence, retrieval contract and exact proposed effect. Confirm whether 2.1.0 can express the complete link |
| U43 · MC and KS | `fork_line` group_id and name. `review_point` packet_hash, revisions, heads, held. `approval` configuration_hash, plan_hash, lapses_at, revoked_at. `effect_invocation` key, target, input_hash, plan_hash, confirmed | Enforce human identity, chosen line and fresh head. Deny self-approval, wrong branch and duplicate effect. Reconcile lost receipts separately from custody, admission, application, readback and publication. Failed readback must hold publication |

**Next proof.** P02 should resolve the gaps with owners, compare install and upgrade fingerprints, repeat and prove recovery in disposable stores. P03 must rerun the baseline and candidate with compatible installed custody, grants, application postconditions and worker calls. The existing release check remains in force.

## A reusable job, for review

Try selecting **Independent retrieval** in the [preview](checkpoint-0.html). Expand the starting context, then the method and domain slice. Compare it with **Evidence ingestion** and **Evidence review**. The [preset fixture](../fixtures/checkpoint-0/jobs.json) selects existing [MC parts](../fixtures/checkpoint-0/mc-inputs.json). The [resolved preview](../fixtures/checkpoint-0/effective-jobs.json) shows inherited settings, explicit overrides, exclusions, source hashes and tool inputs by registry reference.

| Job | Start + method + domain, estimated tokens | Boundary |
| --- | --- | --- |
| Ingestion | 218 + 159 + 78 | Propose a dated fact with both clocks. Stop before approval or application |
| Retrieval | 221 + 98 + 68 | Fresh reader with named history and evidence access. No producer transcript or answer key |
| Review | 201 + 104 + 68 | Assess supporting and contrary premises. No producer or human decision rights |

The same synthetic, read-only harness replaces the provider and disables network access. The [composer](../scripts/preview-sdk-jobs.mjs) intersects requested IDs with scoped fixture grants, KS actions and capabilities until MC tool profiles are available. Removing `inspect.read` reduces the reader’s starting estimate from 221 to 198. Disabling tools refuses all three jobs. A stale head removes guidance. Counts use UTF-8 bytes divided by four rounded up, excluding provider wrappers.

On May 2 the reader sees only 20. On May 4 the exact release passage says “Effective May 1, the SDK limit increases from 20 to 40 requests per minute.” The prior note and contradictory summary survive. Tenant B sees nothing. The scripted route takes `fact.assert_state` with guidance and abstains without it. Both use the same isolation filter. The retrieval method assumes vector search, while this job grants a named query. Its manifest and skill header also disagree on version. Review that route and version before teaching it to live agents.

**Decision for John.** I recommend a job picker in chat and workflow stage composition. Save versioned references and explicit overrides. Show inherited settings, current tools, exclusions, expected outputs and the diff before launch. Recheck authority each time. Keep CLI connection settings separate. This example requires no additional persisted profile type. Revisit persistence if a sealed run cannot be reconstructed from its existing configuration and pins.

**How to evaluate expertise.** Freeze questions, passages, negative cases and answers before U37. Measure rank and recall at ten, abstention, tenant and cutoff leaks, placement, premise support, latency, tokens and cost separately. Isolate conversion loss in U39. At F01, with owner approval, pair held-out runs with guidance on and off while fixing sources, harness, model, budget, grants and store head. Use an independent reviewer, retain failures and reject any isolation leak. The script alone provides no evidence of model improvement.
