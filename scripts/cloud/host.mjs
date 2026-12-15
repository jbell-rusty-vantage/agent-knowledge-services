import { randomBytes, randomUUID } from "node:crypto";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { createApiRuntime } from "../../apps/api/dist/index.js";
import { startWorker } from "../../apps/worker/dist/index.js";
import { startExecutorServer } from "../../apps/verification-executor/dist/index.js";
import {
  bindInstallation,
  ComponentDatabase,
  PostgresCredentialUseStore,
} from "../../packages/bindings/aiengineer-postgres/dist/index.js";
import { checkPairedLocalRelease, createLocalIdentityResolver } from "../../packages/host/dist/config.js";
import {
  WorkflowService,
  JwksCache,
  KnowledgeCredentialVerifier,
  staticJwksSource,
} from "../../packages/host/dist/knowledge-operation.js";
import { hash } from "../../packages/knowledge-db/dist/path.js";
import {
  application,
  binding,
  schema,
  stopRequested,
  release,
  pathDigest,
  issuerPolicy,
  localRoute,
  checkRelease,
  readerIdentity,
  requireCheck,
  save,
} from "./config.mjs";
import { quotaOperations, seed, sourceProfile, quotaStore } from "./quota.mjs";

const { project, purpose, principal, actor, payer } = issuerPolicy;

export function quotaCatalog({ tenant, installationId }) {
  const profile = hash({
    application,
    installationId,
    binding,
    tenant,
    project,
    release: schema.digest,
    policy: "cloud-quota@1",
  });
  function offer(id, kind, placement, params, name) {
    const output = { name, mediaType: "text/plain", maxBytes: 4096 };
    return {
      id,
      operation: id.split("@")[0],
      kind,
      nested: [],
      placements: [placement],
      params,
      output,
      routes: ["free_only"],
      contract: hash({ id, params, output }),
      capability: "local_knowledge",
    };
  }
  return {
    version: "1.2.0",
    protocol: "ks.knowledge_workflow.v1",
    application,
    binding,
    installation: installationId,
    profile,
    offers: [
      offer("quota_source@1", "read", "input", { path: "path" }, "inventory"),
      offer("quota_lookup@1", "compute", "stage", { question: "string" }, "answer"),
    ],
  };
}

export function composeWorkflow({ task, issuer, path, credentials, reader, store, active }) {
  const catalog = quotaCatalog(task);
  const { tenant, installationId } = task;
  const pin = catalog.profile;
  const grant = {
    scope: hash({ application, project, tenant, principal, purpose }),
    payer,
    active,
    operations: ["catalog", "inventory", "quota_source@1", "quota_lookup@1", "notes"],
    placements: ["input", "stage"],
    actions: ["describe", "prepare", "download", "submit", "status", "usage", "cancel"],
    routes: ["free_only"],
  };
  const allow = (i) =>
    i.tenant === tenant &&
    i.project === project &&
    i.purpose === purpose &&
    i.application === application &&
    i.binding === binding &&
    i.principal === principal &&
    i.sub === actor &&
    i.profile === pin &&
    i.catalog === hash(catalog) &&
    i.route === "free_only" &&
    active();
  const { sources, investigation } = sourceProfile(tenant, store);
  const runtime = {
    tenant,
    application,
    installationId,
    componentDigest: pathDigest,
    pin,
    investigation,
    transaction: (work) =>
      path.transaction({ tenantId: tenant, role: "knowledge_verification_reader", statementTimeoutMs: 10000 }, work),
  };
  const { reads, ...operations } = quotaOperations(runtime, store, sources, allow);
  runtime.reads = reads;
  const workflowService = new WorkflowService({
    catalog,
    runtime,
    credentials,
    ...operations,
    chargeMicros: () => 0,
    grant: (i) => (allow(i) ? grant : undefined),
    verifier: new KnowledgeCredentialVerifier({
      issuer: issuer.issuer,
      audience: issuer.audience,
      jwks: new JwksCache(staticJwksSource(issuer.jwks)),
    }),
  });
  const caller = { tenant, application, project, pin, purpose, origin: { asserted: false }, kind: "service" };
  const worker = { ...caller, id: "quota-worker" };
  const pathService = {
    runtime,
    resolve: createLocalIdentityResolver(JSON.stringify([reader])),
    grants: [
      {
        actor: reader.actor,
        grant: { caller: { ...caller, id: reader.actor.id }, operations: ["retrieve.query"], actions: [], active },
      },
    ],
  };
  return { workflowService, pathService, worker, seed: () => seed(runtime, store, sources, active) };
}

async function boundPool(dsn, task, resources) {
  const pool = new ComponentDatabase({ connectionString: dsn, maximumPoolSize: 3 });
  resources.defer(() => pool.end());
  const installed = await bindInstallation(pool, {
    application,
    binding,
    installationId: task.installationId,
    tenants: [task.tenant],
  });
  requireCheck(
    installed.database === "postgres" &&
      installed.componentVersion === "2.7.0" &&
      installed.releaseDigest === schema.digest,
    "KS_COMPONENT_PIN",
  );
  return pool;
}

// Keep the three database roles distinct. No ambient provider or hosted settings
// are merged into these composition roots. Disposal unwinds in reverse order.
export async function serve(config, signal, phase) {
  const { task, issuer, db, dir, pathDsn } = config;
  const { tenant, installationId, apiPort, ksPort, workspace, nativeProfile } = task;
  const resources = new AsyncDisposableStack();
  try {
    phase("route");
    const catalog = quotaCatalog(task);
    const route = localRoute(config, catalog);
    const common = {
      NODE_ENV: "development",
      // The legacy CANONICAL_LOCAL_ONLY mode hard-codes 54322. validateConfig
      // already requires 127.0.0.1 and the exact disposable task port on every DSN.
      AIENG_DB_RELEASE_CHECK: "enforce",
      KS_AIENG_DB_RUNTIME_DSN: db.runtimeDsn,
      KS_AIENG_DB_URL: db.url,
      KS_AIENG_DB_SECRET_KEY: db.secretKey,
      SUPABASE_STORAGE_BUCKET: "source-captures",
    };
    const executorEnv = {
      ...common,
      ...route.env,
      KS_AIENG_DB_COMPONENT_DSN: db.componentDsn,
      VERIFY_TENANT_ID: tenant,
      KNOWLEDGE_TENANT_ID: tenant,
      VERIFY_STORE_DIR: join(dir, "custody"),
      KNOWLEDGE_ARTIFACT_DIR: join(dir, "artifacts"),
      SCHEMA_WORKSPACE_DIR: workspace,
    };
    phase("release");
    checkRelease(await checkPairedLocalRelease(db.componentDsn, executorEnv));
    phase("installation");
    const path = await boundPool(pathDsn, task, resources);
    const component = await boundPool(db.componentDsn, task, resources);
    const reader = readerIdentity(tenant);
    const status = { ...readerIdentity(tenant), grants: [{ tenantId: tenant, scopes: ["system.read"] }] };
    const { workflowService, pathService, worker, seed } = composeWorkflow({
      task,
      issuer,
      path,
      credentials: new PostgresCredentialUseStore(component),
      reader,
      store: quotaStore(db),
      active: route.active,
    });
    phase("seed");
    await seed();
    phase("api");
    const apiUrl = `http://127.0.0.1:${apiPort}`;
    const api = await createApiRuntime({
      ...common,
      HOST: "127.0.0.1",
      PORT: String(apiPort),
      KNOWLEDGE_API_URL: apiUrl,
      KNOWLEDGE_API_IDENTITIES: JSON.stringify([status]),
      KNOWLEDGE_RETRIEVAL_ARTIFACT_BUCKETS: "source-captures",
    });
    resources.defer(() => api.close());
    await api.server.listen({ host: "127.0.0.1", port: apiPort });
    phase("durable-worker");
    let activityFailed = false;
    const durable = await startWorker(
      {
        ...common,
        KNOWLEDGE_PERSISTENCE_MODE: "postgres",
        WORKER_TENANT_ID: tenant,
        WORKER_ID: `cloud-${installationId}`,
        ACQUISITION_ALLOWED_HOSTS: "local.invalid",
      },
      {
        onActivityError: () => {
          activityFailed = true;
        },
      },
    );
    resources.defer(() => durable.stop());
    requireCheck(durable.mode === "postgres", "KS_WORKER");
    phase("executor");
    const server = await startExecutorServer({
      host: "127.0.0.1",
      port: ksPort,
      token: randomBytes(32).toString("hex"),
      env: executorEnv,
      workflowService,
      pathService,
      pairedLocalRelease: true,
    });
    resources.defer(() => server.close());
    checkRelease(server.knowledge?.databaseRelease);
    checkRelease(server.knowledgeOperation?.databaseRelease);
    requireCheck(
      server.knowledgeOperation.backends.length === 1 &&
        server.knowledgeOperation.backends[0].unsupportedReason === null,
      "KS_BACKEND",
    );
    requireCheck(
      server.knowledge.workspace.migrationHead === "20261120120000" &&
        server.knowledge.config.defaultTenantId === tenant,
      "KS_WORKSPACE",
    );
    phase("workflow-worker");
    await workflowService.workOne(worker, route.active);
    const nonce = randomUUID();
    save(join(dir, "access.json"), { reader: reader.token, status: status.token });
    save(join(dir, "ready.json"), {
      url: server.url,
      apiUrl,
      pid: process.pid,
      nonce,
      application,
      binding,
      tenant,
      installationId,
      schema,
      release,
      check: "enforce",
      profile: catalog.profile,
      catalog,
      pin: workflowService.pin,
      ...(nativeProfile ? { nativeProfile } : {}),
    });
    while (!signal.aborted) {
      await wait(250);
      if (stopRequested(dir, nonce)) break;
      requireCheck(!activityFailed, "KS_DURABLE_WORKER_FAILED");
      if (!signal.aborted) await workflowService.workOne(worker, route.active);
    }
  } finally {
    await resources.disposeAsync();
  }
}
