# Add a domain to Knowledge Services

Start with one question and an important wrong answer. The weather example asks for a reading on day one. A later value for the same sealed observation must leave the original visible. In AI Engineer a fact learned in May cannot answer an April question. In Biotech a matching amount cannot establish that two formulations are interchangeable.

## Try the smallest binding

Run from a built KS checkout with the locked dependencies. These are offline scripts.

```powershell
node --import tsx scripts/neutral-binding.mjs
if ($LASTEXITCODE) { throw "neutral binding" }
node --import tsx scripts/check-binding.mjs
if ($LASTEXITCODE) { throw "AI Engineer and neutral bindings" }
```

1. Copy the structure of [the weather exercise](../scripts/neutral-binding.mjs) into a domain package. Leave the import guard on during the first run. Change the application, binding, release and schema head together. Pick a tenant in a disposable installation. Production identity must come from the host. The test issuer signs short-lived, single-use credentials with a throwaway key.
2. Define the domain profile. Give each asset a media type, kind, version, representation, allowed facets, qualifier validator and example. Record effective time, knowledge time, purpose, permitted use, loss, scope and how to reopen original bytes. Keep named vocabularies out of shared code.
3. Pass the pinned tuple, a **current** installation lookup, handlers and an explicit permission function to [bindDomain](../packages/research-core/src/ports/domain.ts). List only the intersection of served ports, installed handlers and caller grants. Check each suboperation again. A preview never permits apply. Recheck authority in storage and after asynchronous rank or delivery. The generic dispatcher cannot make those checks for you.
4. Run [the certification driver](../scripts/certify-binding.mjs) with real handler inputs, fresh credentials, a reversible installation override and observable effect counters. Two invocations must yield the same logical result. Eight individual route mutations per port must do no work. Also try a read-only caller against apply, altered content under an old effect key, a removed handler and a correction between selection and use. The fixture must retain one day-one record at 12 after refusing a change to 14.

| Port | AI Engineer example | Biotech example |
| --- | --- | --- |
| apply | Preview a typed K1 proposal. A separate service checks authorization, writes and reconstructs the receipt. | Repeat an exact admitted decision under the original effect key. Match the PostgreSQL dispatch and graph marker. |
| officialRead | Resolve a dated fact at both clocks within a bounded reader transaction. | Check BKS eligibility, application decision, report revision and three content digests. |
| recordedRead | Require the original view digest and current rights. | Revalidate the frozen revision against today's authority. A new decision can block historical use. |
| reportProjection | Resolve the granted card, selection, facets and transfer hash. | Expose the eligible report's kind and structured body digest. |
| schemaWorkspace | Slice the allowed catalog under its recorded head. | Offer a limited type and relation profile only after the executor, graph marker and DDL match. |
| rank | Compare the chosen publication, lens, embedding space, clocks and raw passage. | Rank permitted fixture text with KS retrieval and reopen its source. A graph declaration alone gives no vector channel. |

[AI Engineer](../packages/bindings/aiengineer-postgres/src/domain-ports.ts) uses a SQL double in the six-port replay. The installed application search and K1 placement have separate proofs. [Biotech](../scripts/certify-graph.mjs) is a lab adapter over actual BKS and PostgreSQL calls, a pinned schema slice and in-memory search over verified synthetic objects. Both qualify only the paths exercised. The generic PostgreSQL store can be used without importing a named binding. The graph package still depends on AI Engineer for some component plumbing.

## Connect a workflow

Keep profile and schema IDs in the configuration. Publish only scoped examples through the catalog. Pin harness, model, skills, tool ceilings, release and domain grant before a run. Give a reader the question, frozen packet and allowed read operations. Separate the research credential, restricted reviewer, publication decision and effect dispatcher. Preserve the original revision and operation key on retry. A wake only prompts a lookup. Use the [installed route probes](installed-route.md), [two-action review](lineage.md) and [paired lab](../../../belllabs-design/platform/sprints/mission_lab/README.md) to exercise current authority after restart.

For a new installation, replace the fixture identity, clock source, native handlers, trusted store lookup and evidence validators. Keep the negative cases. Evaluate raw retrieval, opening, support, citation and abstention separately. Record latency, model route and known or unknown cost alongside quality. Reopen a dependent report after correction. Withhold any channel lacking a working index, permitted source path or known recovery behavior.
