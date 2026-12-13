# Module review: acquisition

Module and reviewed revision: `@aiengineer/knowledge-acquisition` plus worker `knowledge.capture/v1` upload wiring (2026-09-16).

Purpose, owner, callers, and supported interfaces: Knowledge Services owns sealed-byte custody. Callers are the platform worker (`source fetch` → `capture`), the verification grant acquirer (pinned HTTP only), executor capture/read tools, and package examples. Public interface: `AcquisitionAdapter`, `RoutedAcquisitionAdapter`, HTTP helpers used by verification, upload filesystem source, inspect read/search/observe, `planPaperAsHttpRequest`.

Affected agent skills: `knowledge-acquisition-and-vetting` v1.2.0. Preparation and ingest skills unchanged.

## Must-haves

| ID | Must-have | Given / when / then | Assessment |
|---|---|---|---|
| ACQ-HTTP | Public static HTTPS URL seals one digest with redacted headers | Given a mocked public fetch, when plan/execute/verify run, then one artifact is stored and `set-cookie` is absent | present |
| ACQ-UPLOAD | Local attested file under the upload root seals one digest | Given `ACQUISITION_UPLOAD_ROOT` and a sidecar attestation, when target.kind is upload, then one artifact is stored | present |
| ACQ-INSPECT | Inspection returns handles/excerpts, not locators or admission | Given sealed bytes, when read/search/observe run, then excerpt has no locator and findings never say accepted | present |
| ACQ-CARD | Platform capture stays one primary body | Given acquire, when verify fails or artifacts.length !== 1, then the worker rejects | present |
| ACQ-VENDOR | Vendor MCP is not a KS MCP dependency | Firecrawl/Tavily stay agent-attached | present |

Normal path: HTTP or upload → seal → inspect excerpts. Failure path: `ADDRESS_DENIED`, `UPLOAD_PATH_TRAVERSAL`, `CAPTURE_DIGEST_MISMATCH`. Recovery: retry only on recorded retryAdvice; do not fall back to Firecrawl inside KS.

Provider restrictions: do not grow Firecrawl scrape; do not wire repository or paper `execute`; do not admit platform inspect.

Evidence: `packages/sources/src/*.test.ts`, `packages/sources/examples/`, `apps/worker/src/activity-registry.test.ts`.

Explicitly skipped checks: live Firecrawl, live paper resolvers, platform inspect admission, lifting `artifacts.length === 1`.

## Addendum 2026-09-19: folder normalization (Phase 1, S1-C3)

Structural change only; no behavior change; nothing newly wired. Decision P1-1 from the Phase 1 recommendation memo: the three library-only adapters are kept, made physically explicit, and stay unwired.

| Item | Before | After |
|---|---|---|
| Root shims | `src/http.ts`, `src/manual-upload.ts` | `src/http/index.ts`, `src/upload/index.ts` |
| Paper | `src/paper.ts` | `src/paper/identity.ts` (`normalizePaperIdentifier`), `src/paper/adapter.ts` (`IdentityBoundPaperAcquisitionAdapter`, `PaperProvider`, `ResolvedPaper`); `src/paper/plan-http.ts` unchanged |
| Repository | `src/repository.ts` | `src/repository/adapter.ts` |
| Firecrawl | `src/firecrawl.ts` | `src/firecrawl/adapter.ts` |
| Root tests | `acquisition.test.ts`, `deadline.test.ts`, `mapped-address.test.ts`, `residuals.test.ts` | `http/adapter.test.ts`, `http/deadline.test.ts`, `http/mapped-address.test.ts`; `residuals.test.ts` split by adapter into `firecrawl/adapter.test.ts`, `upload/adapter.test.ts`, `repository/adapter.test.ts`, `paper/adapter.test.ts`. `route.test.ts` stays at the root. Assertions unchanged. |
| Root barrel | flat re-exports | banners: Contract, Route, HTTP (wired), Upload (wired), Inspect (library), Paper (identity wired; execute unwired), Repository (unwired), Firecrawl (unwired), Fakes |
| Wiring status | prose only | table in `packages/sources/examples/README.md` |

Names unchanged: 58 exports on `src/index.ts` before and after, checked by emitting declarations (`tsc --declaration --emitDeclarationOnly`) for both trees and diffing the flattened export list (name, kind, hash of the resolved declaration text); only source paths differ.

Checks run: `corepack pnpm --filter @aiengineer/knowledge-acquisition typecheck`, `test`, `examples`; typecheck of `@aiengineer/knowledge-application`, `@aiengineer/knowledge-worker`, `@aiengineer/knowledge-verification-executor`; `scripts/live-gate1.ts` still imports names the barrel exports. Must-have table, provider restrictions, and skipped checks above are unchanged.

## Choosing a route for the first missions · 2026-12-13

Read the installed grants before planning a transfer. A skill supplies instructions. An MC agent needs a tool in its scoped inventory and the corresponding server and rights. A knowledge stage separately needs an installed versioned offer, a matching placement and an authorized route. With no such offer, `workflow_compose` refuses `knowledge:firecrawl_skill@1` with `KNOWLEDGE_NOT_ADMITTED` before admission. Correct the manifest or let the person choose an authorized agent step. A different route requires a new plan and approval where required.

| Job and owner | Caller and permitted input | What to keep and check | Cost, loss and stop rule |
| --- | --- | --- | --- |
| Find a document · AI Engineer host | Research agent with an attached Firecrawl search tool, permitted query and disclosure scope. See [acquisition guidance](../../../skills/knowledge-acquisition-and-vetting/SKILL.md) for managed executor and platform differences. | Preserve the native tool result by digest, method, call ID, query, ordered URLs, encounter and selection reasons. A ranked lead still needs an edition and rights check. | Record metered use or unknown. Stop on ambiguous results or a lost response until the original call can be reconciled. An already known public URL can be proposed separately. |
| Download one public asset · KS sources | Worker with a pinned exact HTTPS adapter and an allowed static target. For local upload require the bounded adapter, root and sidecar attestation. | Record origin, both clocks, sealed primary digest, capture method and redacted headers. Check the digest again on inspection. | Retain the capture cost field. Refuse a restricted upload without authority before any transfer. Never use static HTTP to satisfy required rendering. |
| Inspect · KS executor | Agent with read, search or observe on a sealed handle in this scope. | Retain the handle, machine locator and selected digest. Check subject, version, exclusions, offset units and contrary leads against reopened bytes. | Enforce the read budget. An excerpt cannot replace the locator. Request narrower access or hold. |
| Convert · KS preparation | Worker with permitted media type and structural requirements. Use the deterministic provider for supported text, then inspect fidelity and node coverage. | Retain original and converted digests separately with provider, version, losses and routing receipt. See [conversion review](conversion.md). | A PDF requiring structure needs an authorized structural provider such as Docling. Managed fallback needs explicit processing rights and a budget. Hold if unavailable. |
| Resolve record · Biotech binding | Scoped reader with a versioned record identity and permitted registry or label bytes. | Follow the exact source ID and edition through capture and the graph locator. Check the subject and endpoint before using any matching amount. | Preserve source terms and independent graph delivery receipt. Stop on ambiguous identity, wrong version, missing permission or a mismatched digest. |

### Reproduce without vendor calls

Run `node --import tsx scripts/tool-replay.mjs` here from the KS repository root. It uses an injected HTTP response and a memory store. One allowed transfer seals Markdown and preserves the source through conversion. Changed policy, target, adapter or version, required rendering and an unavailable upload route cannot transfer. PDF fails the deterministic capability check. The local transfer count is independent of external billing.

For the paired host rehearsal run Design's `mission_lab/path_lab.py <lab> fresh --tools` and `bio --tools` on the staged candidate. Open the resulting `*-tools.json` under each installation's `service/path`. AI replays a simulated Firecrawl MCP search through the existing host normalizer. Biotech follows GLEN-60, edition label-v2, with separate contrary and rejected leads. Compare the discovery key, encounter, selection, captured digest and losses. Restart returns the same result for identical content and a conflict for a changed query under the same key. The trace remains unadmitted. No provider call or live cost measurement occurred.

Keep Firecrawl and Tavily in their existing host roles. Leave the library-only scrape, repository and paper adapters unwired. Remove implicit substitution of a different adapter after planning. Live search quality, authenticated downloads, renderer fidelity and managed structural conversion remain outside this scripted evidence. Qualify authorized routes separately with F01 and F02.
