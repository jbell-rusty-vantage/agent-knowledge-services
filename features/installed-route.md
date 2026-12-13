# Which installation will handle this request?

Run `node --import tsx scripts/check-installed-route.mjs` from built KS with a local Docker engine and a cached postgres:18-alpine image. The command accepts no connection string. It creates a random loopback container and two independent PostgreSQL databases, installs K09 twice, uses a separate restricted login in each and stops only its own container.

## Follow the request

1. [Host configuration](../packages/host/src/knowledge-operation/config.ts) rejects duplicate application and binding selectors before connecting. [Authorization](../packages/host/src/knowledge-operation/auth.ts) compares verified origin, installation, tenant, operation and effect against the installed binding. Use an explicit tenant allowlist for scoped deployments.
2. [Service entry](../packages/host/src/knowledge-operation/service.ts) checks the operation descriptor and presented component pin before writing the one-use credential. A failed capability or version check cannot consume a nonce. Background assessment keys include the installation and binding.
3. [Component backend](../packages/bindings/aiengineer-postgres/src/component-backend.ts) freezes the installation at startup and binds a verifier once to its pool. [Every component transaction](../packages/bindings/aiengineer-postgres/src/client.ts) sets the bounded role and tenant, takes the shared side of the K09 installer lock, reopens the singleton and ordered migration hashes, then runs the callback. An installer holding the exclusive lock must finish first. A changed installation, unlisted tenant or altered pin prevents the callback. Restarting against changed 2.7.0 bytes also fails.

The published KS package is numbered separately from the SQL component. The 2.7.0 worker digest covers ordered migration keys and normalized SHA-256 values. It differs from the installer manifest digest, which also includes the release specification. Review new digests before changing the served set. Earlier compatible components retain their startup observation. Do not infer initial byte certification for them.

## Reproduce a refusal

The test first confirms the real installation ledger refuses updates. It temporarily switches the test pool to a copy, changes one field at a time and checks that a stale reader and a fresh worker reject an altered digest. It restores the original schema, checks installer exclusion during a write and repeats a read. No historical ledger is edited.

This test covers the shared verification component. The domain application release, an external graph, object storage, user authorization and a placement head each need their own proof. An installed component grants no workflow or publication rights.

## Scope an executor to approved routes

Build the application, host, both bindings and verification executor. Run `node --import tsx scripts/check-installed-route.mjs --policy`. [The fixture](../scripts/check-route-authority.mjs) constructs the exact request, file layout, public keys and env for a fresh HTTP server. The unprivileged login can consume a credential only through the installed function. In each database inspect the two successful credentials, denied changed identities, restart replay, changed profile, rolled-back use and rejected wake. A signed request outside a grant gets K01 HTTP 401 with `SCOPE_DENIED`. Changed approved bytes return 422 with `SCHEMA_UNSUPPORTED`.

Pass both `KS_KNOWLEDGE_ROUTE_FILE` and `KS_KNOWLEDGE_ROUTE_DIGEST` to the service from trusted configuration. The second is `sha256:` plus the lower-case hex digest of the **exact file bytes**. Supplying only one or invalid content stops startup. Older installations without either setting retain their existing K07 behavior. They have no claim to the additional purpose or revocation checks. Use the pinned mode for the joined path.

[RouteAuthority](../packages/host/src/knowledge-operation/route-authority.ts) defines the strict v1 format. Use explicit tenants. For each configured tenant provide one route matching application, tenant, binding, installation, database name, protocol and component descriptor. Reference a profile and an adapter file by path and exact digest. The paths resolve from the policy directory. Keep the build manifest and dependency lock in the release record as a separate check. A pin on an entry file alone does not attest its transitive imports. Never take paths, URLs or database names from an agent.

For each principal grant one exact operation with its issuer, origin kind, purpose, native contract name/version or null for a direct route, unique grant ID and UTC expiry. Where the contract has no declared purpose the purpose is the operation name. A use decision still has its own policy. Configure a separate local JSON array of revoked grant IDs in `revoked`. Replace it atomically to revoke access. Failures to read the policy, its pins or revocations close access. Revocation is checked at the next boundary, including before commit. It does not undo a completed external write. Rotate a grant by issuing a new reviewed policy and restarting. Do not remove an existing revocation to recover a failed job.

An assessment carries a digest of the original caller, policy and grant in its immutable request. Retry `report.assess` under that same authority with a new transmission and the same request ID to resume. A status-only credential cannot start assessment work. A change of authority requires review. The local test simulates revocation after scheduling and before execution, separately from the paid assessor. An independently running graph drain needs its own worker authority and is outside this test.

## Restricted candidate checks

The v1 content type accepts the subject entity facet. The v2 content type requires topic plus explicit assertion and span pairs. The host checks exact citation coverage, valid UTF-8, the 32,768 byte maximum and both item counts. Registration freezes a failed assertion or unsupported span for scoped review. Admission rechecks the assertion, exact fragment digest and support link. A missing, stale or unrelated fragment prevents reuse. The test retries one accepted capture and requires one stored row. It does not make a human decision.

## Publish a report through the scoped Biotech binding

Use the existing v2.2.0 descriptor when reopening historical records. For a new v2.4.0 installation select `BIOTECH_SCHEMA_RELEASE_V2_4_0` explicitly in the descriptor and admission options. Set `KS_BIOTECH_SCHEMA_RELEASE_DIGEST` to that exact digest for the service. Match the compiled pin, installed graph marker and executor before enabling a drain. The default stays v2.2.0. The executor checks the graph at the native boundary. A delivery also checks the served release before triggering its tenant. A mismatched v3 read cannot settle a dispatch.

Choose the effect key and immutable revision before requesting approval. Use the trusted route for the installation and tenant. For the report proposal supply the returned fields before computing the decision digest.

```ts
const uidSegment = reportUidSegment({
  installationId, tenantId, reportRevisionId: frozen.reportRevisionId, effectKey,
})
const proposal = { ...draft, ...reportPublishFields(frozen), uidSegment }
```

Identical text can have different evidence, authority and custody. In the absence of an explicit segment the native writer derives a report ID from kind and body alone. A v2.4.0 report without this scoped identity fails before admission. Do not rewrite a signed intent or retrofit a previous decision. Create a new revision with a new review when necessary.

Run `node --import tsx scripts/check-graph-release.mjs` in KS. A positive admission leaves a pending receipt. Acknowledgment means that the marker and dispatch agree. For reuse require a separate eligible read for the expected revision, digest and use, then reopen the exact evidence bytes. A revoked decision can leave a valid historical marker. Hold the result if the authority, evidence or expected revision is missing.
