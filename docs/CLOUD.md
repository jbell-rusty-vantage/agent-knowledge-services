# AI Engineer cloud task for Knowledge Services

Use this [KS skill](../.agents/skills/ks-cloud/SKILL.md) in Codex or its [Claude Code copy](../.claude/skills/ks-cloud/SKILL.md). Start with [the shared setup and approval procedure](https://github.com/jbell-rusty-vantage/belllabs-design/blob/main/platform/environment/AI-ENGINEER-CLOUD.md). Select four clean checkouts on compatible revisions. They are `belllabs-design`, `agentic-mission-control`, `agent-knowledge-services` and `agent-engineer-db-contract`. Read each AGENTS.md explicitly from a multi-repository session. No provider key or workstation file is needed.

From the common parent in Linux, or the BellLabs root on the PC, use these commands. In PowerShell use `.\belllabs-design\belllabs.ps1` with the same arguments.

```bash
./belllabs-design/belllabs doctor
./belllabs-design/belllabs install
./belllabs-design/belllabs up ai-engineer
./belllabs-design/belllabs status
./belllabs-design/belllabs verify
./belllabs-design/belllabs evidence
./belllabs-design/belllabs down
```

## What a successful task establishes

The launcher prepares a new private disposable installation. MC stays on its own stack. The contract installer provides release 0.15.0 and the existing [lab journal](../fixtures/knowledge-path/install.sql) is a separate disposable companion. The KS [host](../scripts/cloud/host.mjs) starts four roles on loopback. The API and Postgres durable worker use the canonical repository. The executor hosts the signed native and workflow routes. Its workflow worker consumes the durable journal. The quota case uses the journal worker. The general worker reconciles its own queue. Vector search and provider calls are outside this fixed-input proof.

The [quota profile](../scripts/cloud/quota.mjs) imports only `quota-apr` and `quota-may` from the [synthetic corpus](../fixtures/domain-retrieval/sources.json). Each source is stored under a content digest in the private `source-captures` bucket. Stable request IDs recover the same search, choice, capture and exact-span verification. For a May 2 effective date the independent reader sees 60 requests per minute with a May 2 cutoff. On May 4 it can see the change to 120 across the entire Standard project. Parallel agents share that allowance.

A signed workflow request prepares `quota_source@1` and invokes `quota_lookup@1` on `free_only`. The [independent reader](../scripts/cloud/reader.mjs) opens the retained spans over HTTP and joins the completed operation to the MC run ID. It compares the operation ID, receipt and body digest from the exact MC revision, then reopens the same receipt. It refuses an unauthorized caller, a stale head and a wrong tenant. A healthy socket alone cannot qualify a task.

The read-only `quota.allocation` check uses the retained May change notice to test a split of 60 requests per minute for each of two agents. That leaves zero capacity. Giving both agents the full 120 fails with `SCOPE_DENIED shared_quota`. These checks reserve no resources.

## Authority and configuration

The shared launcher owns private state and supervision. It calls `node scripts/cloud.mjs serve --state "$STATE"` in this checkout. It waits for `status`, runs the MC proof, then calls `verify` with the same flag. Use the launcher for normal operation. The state directory contains private local credentials and should never be copied into Git, a cache, a support ticket or an evidence archive.

- The runtime DSN uses `belllabs_runtime`, the component DSN uses `belllabs_component` and the companion journal uses `ks_path_login`. The [database reader](../packages/host/src/config/database.ts) rejects remote selection. The paired release check uses the runtime login on the identical loopback Postgres port. This avoids an extra grant to the component login. The API, worker and executor enforce the pinned release. Component transactions separately pin the installation, tenant and ordered migration hashes.
- The reviewed worker descriptor is `knowledge-verification-2.7.0`, protocol `knowledge-verification.v2`, digest `sha256:89d41a14a0a5a544039c5b566a406de506a5e8008f7c283cdf2272dc3f44c340`. The installer manifest digest starts with `16c2a924`. They cover different bytes. Never replace the expected descriptor with a server response.
- Only MC retains the private issuer key. The host validates its public set, route bytes, grant scope and catalog. Native `knowledge.describe` and workflow `describe` use distinct credential types. The default native grant permits descriptor discovery only. An explicitly selected candidate task has separate candidate registration and admission grants. Neither is part of the quota proof. No seal key or product publication is enabled. Changing profiles requires a separate installation.
- Use `mission` via the shared procedure for a human-reviewed submission. Verification uses only the bounded synthetic approval mechanism. It cannot grant a real launch, spending or publication authority.

## Recovery and evidence

Rerun `up ai-engineer` with the original checkout and task for recovery. The launcher sends a stop request bound to the current process and a fresh nonce on `down`. The host closes listeners and drains workers before releasing database pools. Export the allowlisted evidence first. Keep source, capture, verification, run and receipt IDs together. The private `ks/verified.json` records the two results and the scoped receipt. Only share fields selected by the shared exporter.

| Refusal or symptom | Check |
| --- | --- |
| Release or workspace mismatch | Recheck the contract, vendored archive, generated workspace, installer receipt and exact installed component. Never switch enforcement off. |
| Missing journal, grant, object or bucket | Recheck the disposable seed and container identity with the shared launcher. Preserve the store. Never substitute an admin login. |
| Route or catalog drift | Compare all four SHAs, the generated public issuer, the [trusted pins](../scripts/cloud/config.mjs) and the locked build. A revoked workflow or expired 24-hour lab grant stays closed. Use a fresh isolated task for a new grant. |
| HTTP 401 or 403 | Check whether the caller used the API, reader, native or workflow credential, then check tenant and purpose. Record the refusal code only. |
| Missing completed receipt | Reopen the MC run, check the journal worker and original plan, then repeat the same verification. Preserve the original run ID for reconciliation. |

## Owner checks

From KS after the locked build, run `node --test scripts/cloud/cloud.test.mjs`, `./dev check`, `./dev trace check` and `./dev check --full`. The isolated HTTP checks use an ephemeral signing key and an in-memory credential counter. The shared verification additionally requires real Postgres, Storage, MC and Temporal. Report local, Linux and actual cloud outcomes separately.
