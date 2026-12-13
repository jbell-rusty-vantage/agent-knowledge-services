# Checkpoint 3 · offline lab

## Decide which descriptions to inspect

Run `node --import tsx scripts/check-decisions.mjs`. The [proposed delta](../packages/contracts/versions/decision-lab.json) retains `jev decide`. [Generated handlers](../apps/mcp/src/tests/decision-candidate.mjs) use in-process HTTP Request/Response, CLI arguments and linked MCP. No deployed endpoint, installed command or worker is registered. [The host](../packages/jev/src/governed.mjs) permits only the exact approved payload. Each route requires compute, separate egress permission, version and model proof and one reservation. Request and require both fail closed. Responses requires an explicit comparison grant. Both existing CLI parsers now reject absent model evidence.

Compare [normalized receipts and failures](../fixtures/checkpoint-3/decisions.json). Revocation hides the operation and blocks replay. Failed validation after dispatch still accounts for spend. A timing or charge ambiguity holds the key. Units, latency and usage in these doubles are synthetic. No probability is calibrated. Source classification needs labeled media types against header detection, duplicate triage needs labeled pairs against exact digest matches, and gap flags need adjudicated questions against missing required fields. All three baselines are unmeasured.

## Conversion and spend

Run `node --import tsx scripts/check-routes.mjs`. Compare [before and after](../fixtures/checkpoint-3/routes.json). The guarded upload checks attestation, media type, digest and byte cap. The [policy](../packages/preparation/src/conversion/observed-route.mjs) compares the simulated, source-bound table observation with the deterministic text router. The observation loses styling. Without that route, plain text survives but cells do not. Requiring cells stops conversion. The [ledger](../packages/host/src/knowledge-operation/attempt-ledger.mjs) reserves synthetic micros, records usage even for rejected model proof and holds uncertain delivery until a matching settlement. Recovery of a failed attempt returns the failure. No new dispatch or refund is inferred. In-memory only. Real prices, external custody, process restart and other media remain untested.

## Search a scoped schema

Run `node --import tsx scripts/check-directory.mjs` in built KS. Each printed folder is a separate one-hour synthetic snapshot under BellLabs temporary evidence. Use Node 24.2+ there with the printed issuer pin. Review the code hashes against the original trusted manifest before running copied code. Never trust a pin supplied by the copy.

```powershell
node ks.mjs schema search "SDK limit change" --workspace . --pin $pin
node ks.mjs schema slice ingestion/dated-fact --query "SDK limit change" --workspace . --pin $pin
```

The [binding](../packages/bindings/aiengineer-postgres/src/schema-projection.ts) projects profiled features and their exact members from the installed archive. [Directory construction](../packages/knowledge-db/src/schema-workspace/directory.mjs) intersects the host grant with the task. [Ranking and expansion](../packages/knowledge-db/src/schema-workspace/selection.mjs) run unchanged behind linked SDK MCP and the copied CLI. The [lab host](../scripts/check-directory.mjs) renews the projection per call. The snapshot proves only its issued scope, cannot be recalled, and provides no current authorization. No effect is available.

Inspect [the two replies](../fixtures/checkpoint-3/directory.json). Start with the feature, reason and next step. Pick one or more handles explicitly, repeat the question and pins, and pass the search input digest as resume to detect a changed question. An unknown or restricted child returns SLICE_OUTSIDE. A new question starts a separate receipt. The May 2 reader sees signatures without preview or an answer. No evidence accumulation or installed gateway is implied.

First screening attempt matched “and” to relationship and claim queries, inflating the mission reply to ~2,826 tokens. Excluding connective words cut that to ~2,034. Estimates use UTF-8 bytes / 4. Each feature retains its own ceiling. The lab directory covers the profiled feature paths, not every relation in a broad administrative scope. The existing digest lookup resolves to its named read. Cross-owner renderer retirement and live parity remain open.
