# Supabase Storage in Knowledge Services

Start with the application. AI Engineer and Biotech have separate Supabase projects. The same bucket name on both projects identifies two different stores. The [registry](../config/planes.toml) describes the expected hosted inventory. It grants no access and does not configure a runtime writer.

## Inspect a project

Run from Knowledge Services. Use `./dev.ps1` in PowerShell. Substitute `biotech-storage` for the Biotech project.

```sh
./dev storage map --plane aieng-storage
./dev storage inspect --plane aieng-storage
./dev storage layout --plane aieng-storage
./dev storage links --plane aieng-storage
```

- **map** reads the offline catalog. Check the parent, project reference, application, owners, keys and expected private buckets. Under `proposed_routes`, `in_inventory` means the named bucket appears in the baseline. It says nothing about a writer's permissions. A per-bucket limit is only one constraint. Also check the project, gateway, worker and client limits.
- **inspect** reads bucket settings and visible object counts using the parent database's reader. It flags unclassified or unseen buckets, public access, changed size or MIME restrictions and missing object RLS. The baseline uses no per-bucket MIME overrides.
- **layout** counts path segments and keys matching the KS or BKS intake pattern by populated bucket. Pair it with **inspect** for the full inventory. A different pattern in a KS destination calls for a lookup of the original reference and writer version. A pattern match cannot validate the hash or establish who wrote it.
- **links** counts references, missing metadata and differing or unknown sizes for the application tables below. Pending, local and older artifacts require investigation. A metadata match cannot establish readable bytes, valid rights, a working writer or backup coverage.

All live commands use the existing audited, read-only database path. There is no fallback to a more privileged role. A policy-filtered view, no visible rows or a discrepancy returns 1 for review. Usage errors return 2, unavailable dependencies or reader credentials 3 and refused targets 4. Zero covers only the specified metadata checks. Never use these results for cleanup.

When a reader is unavailable, append `--sql-only` to print the fixed query offline. An approved reader can run it on the exact project and save the result rows in a JSON envelope. Use the fields `storage_plane`, `project_ref`, `operation` (inspect, layout or links), timezone-aware `observed` and `observations` (the complete row array). A live command's JSON already has these fields. Save snapshots in the authorized evidence area outside Git. Replay recomputes the findings and checks the declared identity. A snapshot cannot authenticate its producer or establish current state.

```sh
./dev storage links --plane biotech-storage --sql-only
./dev storage links --plane biotech-storage --snapshot /path/to/biotech-storage-links.json
```

## Which service holds the bytes?

| Application and purpose | Bucket and key | Reference or limit of current support |
| --- | --- | --- |
| AI Engineer originals and derivatives | `source-captures` and `content-derivatives` | [Preparation workers](../packages/host/src/server/worker.ts) use separate stores. [Preparation persistence](../packages/persistence/src/preparation.ts) checks the registered artifact. |
| AI Engineer executor captures and intermediate results | `ai-engineer-cloud-bucket` | [Existing profile](../apps/verification-executor/src/store-custody-profile.ts) still names this bucket. A logical executor handle can differ from the physical key. Keep the profile version when reopening it. |
| AI Engineer ingestion files, plans and receipts | `research-ingestion-intents` | [Artifact ledger](../packages/knowledge-db/src/db-read/artifacts.ts) records the bucket and path. Pending local storage cannot count as uploaded. |
| AI Engineer candidate packages | `research-reports` | [Report registration](REPORTS.md) and verification have separate outcomes. |
| AI Engineer retained collections | `ai-engineer-transcripts`, `matthew-berman-transcripts`, `aieng-workspaces`, `ai-engineer-project-provenance` | Keep original keys. Confirm the collection's owner, existing index and permissions before reuse. Never infer a new writer from the name. |
| Biotech sources | `source-intake/sha256/<hex>` | BKS owns intake. Join uploaded `source_intake.blob.storage_key` to the object name in this bucket. Use the content hash as a separate readback check. |
| Biotech media | `media-streams` | Resolve `source_intake.published_object.bucket` and `key`. Preserve the asset, hash and byte count. A mutable publication needs a frozen source version for citation. |
| Existing mission packages and capabilities | `mission-payloads` in AI Engineer, `mission-packages` in Biotech and separate `capability-bundles` in each | Preserve historical references. Check the effective MC installation before linking an artifact. No implicit transfer between projects. |

For the current [Supabase artifact adapter](../packages/core/src/runtime/artifacts.ts), the physical key is `<tenant>/<first-two-hex>/<sha256-hex>`. Resolve AI Engineer records through `orchestration.artifact.storage_bucket` and `object_path`, then check tenant, digest, byte count and storage state. Never rebuild an old key from a new convention. The existence of objects without rows in this table does not establish that they are unused.

## Proposed routing for new work

Keep original captures, derived data, intents and reviewable outputs in the owning application's Supabase Storage. Leave run transcripts, in-flight checkpoints and worker transfers in MC's configured custody until an explicit application handoff. A sandbox receives a scoped handle or verified file. Never put administrative credentials or durable signed URLs in an agent workspace.

| Logical purpose | AI Engineer | Biotech |
| --- | --- | --- |
| Original source | Existing source capture profile with explicit legacy reads | BKS intake with its existing hash key |
| Reproducible derivative, dataset, model, scene or render | `content-derivatives` | Preserve `media-streams` for its current published media. Propose private `content-derivatives` for general transformations |
| Native intent, preview and receipt artifacts | `research-ingestion-intents` | Propose private `research-ingestion-intents` |
| Objective evidence bundle and report package | `research-reports` with exact source and derivative links | Propose private `research-reports` |

The three proposed Biotech buckets are absent from the reviewed inventory. Keep these routes unavailable until a compatible binding, reference table, policy and verified writer exist. Never borrow an AI Engineer bucket or assume that Biotech has an `orchestration.artifact` table. Do not repurpose a media or mission bucket to work around a missing route.

For new Biotech routes, propose immutable `v1/<installation>/<tenant>/<project>/sha256/<first-two-hex>/<hex>` keys using opaque IDs. Keep objective, owner, version, source lineage, content type, rights and retention in the reference record. A digest is not a grant. Use separate access boundaries for restricted personal submissions or quarantined uploads before enabling either. Existing AI Engineer writers retain their current keys.

### Handoff and recovery

1. Resolve the authenticated application, installation, tenant, project, allowed purpose and destination. Check the selected release and bucket policy before transfer.
2. Write through the [Storage API](https://supabase.com/docs/guides/storage/schema/design). Treat Storage tables as read-only metadata. Use a create-only write for immutable bytes. On uncertain completion, look up the exact key and verify the digest before retry.
3. Verify the bytes and link a versioned application record to the MC artifact and effect key. A failed registration leaves a recoverable pending upload. Reconcile the same key. Do not silently create a second object or report a database transaction as covering Storage.
4. Recheck rights for each read. Verify object length, digest and exact citation before delivery. Test application credentials separately from an administrative inventory, following [Storage access control](https://supabase.com/docs/guides/storage/security/access-control). A new revision supersedes the earlier use while preserving permitted history.
5. Preserve objects while referenced. Before any migration, prove coordinated recovery of database references and object bytes in an isolated restore. A database dump alone omits the underlying files.

### Evidence to include in service demonstrations

| Proof | Required positive and negative checks |
| --- | --- |
| Source capture and content transformation | Reopen original and derivative by version. A second tenant cannot list or fetch either. Replay a duplicate upload and substitute different bytes. |
| Ingestion and application readback | Resolve intent, receipt, evidence and application result on each product. Lose the registration acknowledgement. Confirm one logical result. Refuse a wrong project, absent bytes or size mismatch. |
| Distributed workers and handoff | Rebuild a workspace on a fresh runner from permitted references. Preserve the input digest, withhold restricted files and deny a revoked reader. |
| Recovery | Restore one synthetic source, derivative, bundle and receipt with their database links. Independently verify every digest. Repeat with an omitted object and hold the affected result. |

Record the project alias, release, principal class, logical role, bucket, protected reference, hash, time and verdict in each proof. Keep raw keys and sensitive evidence in authorized custody. Report metadata inventory, actual byte reads, writes, authorization and restore separately.
