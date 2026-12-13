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
