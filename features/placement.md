# Select placement guidance

Use the installed role and head to resolve one target before showing fields. The [card definitions](../packages/knowledge-db/src/ingestion/placement.ts) work with explicit selection. A host can call `placementGuide` with `on-demand` and expand only when requested. The other two timings are trial arms. Recompute access after a change to project, actor, application, purpose, tenant, head or profile. Missing or ambiguous access returns no packet. The card supplies no permission.

| Target | Choose when | Reject |
| --- | --- | --- |
| entity | An identifier denotes an edition | An unresolved name or sibling product |
| relationship | A source states a directed relation between resolved editions | Equality from a shared number |
| fact | A value changes across valid and observation dates | A new value backdated into earlier knowledge |
| document | A unit must be reopened by locator | A lead without custody or usage rights |
| digest | A summary will lead readers to the raw passage | Missing original, losses or procedure |
| claim | An independently checked proposition needs review | A copied example or a mismatched statement |

`previewPlacement` validates the selected shape and source bytes. Supply a trusted domain check over those fields. Keep its receipt with the proposal. Only the native adapter can execute a change. The current SQL walk implements the claim target and returns a **proposed** claim. Other card receipts prove guidance checks only. Keep the new and old fact with the same valid time in the comparison. A newly acquired May notice cannot change what an earlier reader knew.

From KS after building, run `node scripts/check-placement.mjs`. It covers both fictional domains and returns twelve replayable proposal digests. For the installed test, run the [joint lab](../../../belllabs-design/platform/sprints/mission_lab/README.md) with the reviewed runtime, then `path_lab.py <lab> fresh --reviewed`. Each timing arm submits the same five scripts with the same byte ceiling. One has the right statement. Four require corrections for a copied example, wrong allocation basis, missing locator fields or an unauthorized field. Inspect `<lab>/fresh/service/path/<project>-placement.json` for attempts, correction digests, independent readback and native receipt. The counts describe scripts, with zero model calls. Estimated guide tokens use UTF-8 length divided by four and rounded up. Real token prices, learning effects and default promotion await the separately authorized F01 trial.

## Check that a committed proposal can be found

A binding can provide a [placement-readback@1 checklist](../packages/knowledge-db/src/ingestion/readback.ts) before submission. The existing 1.2.0 journal stores it with the intent. Its hash enters the preview and approved change digest. Changing or removing the plan blocks approval or apply. Historical receipts without this companion are still readable. They cannot certify a later checklist.

Use a separate service identity in the same tenant, project, purpose and pin. Verify the installation and component digest before opening the journal. The service resolves the target from the committed native receipt and asks the independent consumer only the recorded questions. Compare the original span, capture hash and answer to the returned claim. Record the observed ordered IDs, ranks and reasons in a new authorized transaction. The trusted binding supplies observations. Do not expose that input as a tool for a model.

- Reusing the same observation key returns its original result. Changing the answers under that key is a conflict. A timeout stays pending. Retry only the reads with a new key and keep the placement receipt.
- Each feature requires an exact match, a paraphrase within ten hits and an empty forbidden search. A wrong anchor, missing result or late rank records a retrieval regression. An unauthorized hit opens isolation review without copying the forbidden identifier into the reply. That hold survives subsequent successful attempts.
- Always fetch the current review state at handoff. A successful attempt permits independent review only. The service cannot publish. Grant loss, changed purpose and self-review must fail. A production binding must also recheck the applicable source and use grants when serving the selected revision.

From KS run `node --import tsx --test scripts/test-placement-readback.mjs`. For the installed exercise follow the [joint lab](../../../belllabs-design/platform/sprints/mission_lab/README.md) from the BellLabs root. On a fresh pair stage `--snapshot scoped-back` and run `readback_lab.py <id> scoped-back` before any default-tenant product projection. The signed PostgREST fixture finds the literal and misses a paraphrase. Expect `placed_but_not_findable` with one original receipt. The installed proof tests an internal consumer. It does not change the public K1 schema or enroll every publication route.
