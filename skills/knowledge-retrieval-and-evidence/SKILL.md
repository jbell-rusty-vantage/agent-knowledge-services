---
name: knowledge-retrieval-and-evidence
description: Use when planning scoped knowledge retrieval, inspecting retrieval explanations, or building immutable evidence packets.
license: Proprietary
metadata:
  version: "1.3.0"
  contract: "knowledge-service/v1"
---

# Knowledge retrieval and evidence

Start with `ks about --query retrieve` or `knowledge_about` with `{"topic":"catalog","query":"retrieve"}`.
Use only offered operations. Read `ks guide workspace/retrieve` or follow a returned workspace path.
A dated fact needs both the world date and the knowledge cutoff. A supporting passage needs an exact source locator.
Never copy an answer from the producer. Keep the reader independent.

## Choose the route

- Use `retrieve.query` for an authorized named query. Inspect `ks describe operation:retrieve.query` on the executor connection or use `knowledge_describe` if connected through the gateway. Supply the named intent and typed filters. A named history query can answer what was known on a date without an embedding.
- Use `retrieve.plan` and `retrieve.run` for a natural-language question over admitted publications. Check that the route is offered, the policy permits the target spaces and the required index and provider are available. KS embeds the question. Each binding ranks its own candidates. Never supply a raw vector, SQL or a provider key.
- `discover.search` seeks new sources. `discover.rank` orders candidates you already have. Neither verifies a claim.
- If a required channel is missing, report the limitation. Use a different route only when permitted and name the route actually used. Never describe a text-only result as semantic.

## Find the supporting passage

For “How often can I call the SDK?” use the question as `plan.query`. Inspect the contract for the required policy, targets, anchors, bounds and subqueries. Pin the authorized knowledge sequence and world scope. Preserve filters and abstention requirements across retries.

1. Run `ks describe operation:retrieve.run` to inspect the plan. With the issued context and a file containing the plan, use `ks retrieve plan --context '<context>' --json plan.json`, then `ks retrieve run --context '<context>' --json plan.json`. The grouped MCP tool `knowledge_retrieve` accepts the selected operation, `input.plan` and context.
2. Poll `ks operation status --operation-id <uuid>` or call `knowledge_operation` with `operation.status`. When complete, inspect `retrieve.run_status` and `retrieve.packet` with the returned identifiers. An accepted submission proves no result yet.
3. Compare channel ranks and missing evidence with `retrieve.explain`. Follow summary or context hits back to authorized original passages. Count repeated variants of the same passage once. Keep supporting and contrary evidence distinct.
4. If `retrieve.replay` is available, use only the retained packet ID. Verify the digest and exact locator. Never provide substitute bytes or a storage address. Abstain when evidence is missing, revoked, ambiguous or outside scope. Never infer inaccessible counts or publish a result.
