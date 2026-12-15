import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, mkdirSync, rmSync, symlinkSync, realpathSync } from "node:fs";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createApiRuntime } from "../../apps/api/dist/index.js";
import { startExecutorServer } from "../../apps/verification-executor/dist/index.js";
import {
  checkPairedLocalRelease,
  AIENG_DB_RELEASE_CHECK_VARIABLE,
  KS_APPLICATION_VARIABLE,
  KS_DB_VARIABLE_NAMES,
} from "../../packages/host/dist/config.js";
import { hash } from "../../packages/knowledge-db/dist/path.js";
import {
  application,
  binding,
  issuerPolicy,
  localRoute,
  readerIdentity,
  inputs,
  root,
  read,
  save,
  stopRequested,
  validateConfig,
  checkRelease,
} from "./config.mjs";
import { composeWorkflow, quotaCatalog } from "./host.mjs";
import { checkAllocation, editions } from "./quota.mjs";

function fixture(t) {
  const folder = mkdtempSync(join(tmpdir(), "ks cloud "));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const dir = realpathSync(folder);
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const issuer = { ...issuerPolicy, jwks: { keys: [{ ...publicKey.export({ format: "jwk" }), kid: "test" }] } };
  const task = {
    tenant: randomUUID(),
    installationId: randomUUID(),
    release: "0.15.0",
    storagePort: 49001,
    dbPort: 49002,
    apiPort: 49003,
    ksPort: 49004,
    format: 1,
    project: "disposable-belllabs-1234567890abcdef",
    state: dir,
    roots: { ks: root, db: dir },
    workspace: join(dir, "workspace"),
  };
  mkdirSync(task.workspace);
  save(join(task.workspace, "manifest.json"), {
    build: {
      contract_version: "0.15.0",
      migration_head: "20261120120000",
      workspace_fingerprint: "sha256:05776aaa7d10c43050c5c5f68ceed462f4c0fe5966032e10f775cb877d4f5bed",
    },
  });
  const dsn = (role) => `postgresql://${role}:${randomUUID()}@127.0.0.1:49002/postgres`;
  const database = {
    KS_AIENG_DB_RUNTIME_DSN: dsn("belllabs_runtime"),
    KS_AIENG_DB_COMPONENT_DSN: dsn("belllabs_component"),
    pathDsn: dsn("ks_path_login"),
    KS_AIENG_DB_URL: "http://127.0.0.1:49001",
    KS_AIENG_DB_SECRET_KEY: randomUUID(),
  };
  return { dir, issuer, privateKey, task, database, dsn };
}

test("database registry agrees with loader and both clients have the same skill", () => {
  const contents = (path) => readFileSync(join(root, path), "utf8").replaceAll("\r\n", "\n");
  const names = [...contents("config/env.registry.yaml").matchAll(/^ {2}- name: (\w+)$/gm)].map((m) => m[1]);
  assert.deepEqual(
    names.sort(),
    [...KS_DB_VARIABLE_NAMES, KS_APPLICATION_VARIABLE, AIENG_DB_RELEASE_CHECK_VARIABLE].sort(),
  );
  assert.equal(contents(".agents/skills/ks-cloud/SKILL.md"), contents(".claude/skills/ks-cloud/SKILL.md"));
});

test("exact release and three distinct, loopback-only roles, no redirects via DSN options", async (t) => {
  const { task, issuer, database, dsn } = fixture(t);
  assert.equal(validateConfig(task, issuer, database).db.releaseCheck, "enforce");
  const validate = (override) => validateConfig(task, issuer, { ...database, ...override });
  for (const override of [
    { KS_AIENG_DB_RUNTIME_DSN: dsn("postgres") },
    { KS_AIENG_DB_COMPONENT_DSN: undefined },
    { KS_AIENG_DB_ADMIN_DSN: dsn("postgres") },
    { AIENG_DB_RELEASE_CHECK: "off" },
    { KS_AIENG_DB_SECRET_KEY: "" },
    { KS_AIENG_DB_URL: "https://example.invalid" },
    { pathDsn: `${database.pathDsn}?host=example.invalid` },
  ])
    assert.throws(() => validate(override));
  assert.throws(() => validateConfig({ ...task, release: "0.14.0" }, issuer, database), /KS_RELEASE_MISMATCH/);
  assert.throws(() => validateConfig(task, { ...issuer, actor: "other" }, database), /KS_ISSUER_SCOPE/);
  const privateMaterial = { keys: [{ ...issuer.jwks.keys[0], d: randomUUID() }] };
  assert.throws(() => validateConfig(task, { ...issuer, jwks: privateMaterial }, database), /JWKS_INVALID/);
  assert.throws(() =>
    checkRelease({ verdict: "ok", state: "ahead", release: task.release, check: "enforce", warning: true }),
  );
  for (const value of [
    `${database.KS_AIENG_DB_COMPONENT_DSN}?host=localhost`,
    database.KS_AIENG_DB_COMPONENT_DSN.replace("49002", "49000"),
  ]) {
    await assert.rejects(
      checkPairedLocalRelease(value, { ...database, KS_AIENG_DB_COMPONENT_DSN: value }),
      /PAIRED_LOCAL_RELEASE_TARGET/,
    );
  }
});

test("native permissions are opt-in. Changed policy, public key and stale stop are refused", (t) => {
  const config = fixture(t);
  const { task, dir } = config;
  const catalog = quotaCatalog(task);
  const route = localRoute(config, catalog);
  const file = route.env.KS_KNOWLEDGE_ROUTE_FILE;
  const policy = read(file);
  assert.deepEqual(
    policy.routes[0].grants.map((g) => g.operation),
    ["knowledge.describe"],
  );
  assert.equal(localRoute(config, catalog).active(), true);
  assert.throws(
    () => localRoute({ ...config, task: { ...task, nativeProfile: "candidate" } }, catalog),
    /KS_BINDING_CHANGED/,
  );
  save(join(dir, "revoked.json"), ["workflow"]);
  assert.equal(route.active(), false);
  save(file, { ...policy, routes: [] });
  assert.throws(() => route.active());
  assert.throws(() => localRoute(config, catalog), /KS_BINDING_CHANGED/);
  save(join(dir, "public.json"), { keys: [] });
  assert.equal(route.active(), false);
  save(join(dir, "stop.json"), { pid: process.pid, nonce: "old" });
  assert.equal(stopRequested(dir, "current"), false);
  save(join(dir, "stop.json"), { pid: process.pid, nonce: "current" });
  assert.equal(stopRequested(dir, "current"), true);
});

test("explicit candidate and admission grants are distinct, and expired grants stay expired", (t) => {
  const config = fixture(t);
  config.task.nativeProfile = "candidate";
  const catalog = quotaCatalog(config.task);
  const file = localRoute(config, catalog).env.KS_KNOWLEDGE_ROUTE_FILE;
  const grants = read(file).routes[0].grants;
  assert.deepEqual(
    grants.map(({ subject, operation, native }) => [subject, operation, native]),
    [
      ["mc-worker", "knowledge.describe", null],
      ["mc-worker", "receipt.get", null],
      ["mc-worker", "report.register", "evidence-report-candidate/v1"],
      ["mc-publisher", "receipt.get", null],
      ["mc-publisher", "knowledge.apply", "evidence-report-admission/v1"],
    ],
  );
  const expired = fixture(t);
  save(join(expired.dir, "expires.json"), "2025-01-01T00:00:00.000Z");
  assert.throws(() => localRoute(expired, quotaCatalog(expired.task)), /KS_ROUTE_INACTIVE/);
});

function signed(config, fields = {}) {
  const { task, issuer, privateKey } = config;
  const catalog = quotaCatalog(task);
  const typ = "ks-knowledge-workflow+jwt";
  const encoded = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const run = randomUUID();
  const tenant = fields.tenant ?? task.tenant;
  const payload = {
    typ,
    iss: issuer.issuer,
    aud: issuer.audience,
    sub: issuer.actor,
    jti: randomUUID(),
    dispatchId: randomUUID(),
    iat: now,
    nbf: now,
    exp: now + 60,
    tenant,
    application,
    binding,
    protocol: catalog.protocol,
    catalog: hash(catalog),
    profile: catalog.profile,
    project: issuer.project,
    action: "describe",
    operation: "catalog",
    logicalKey: randomUUID(),
    requestHash: hash({}),
    plan: hash("plan"),
    purpose: issuer.purpose,
    address: "quota",
    revision: null,
    route: "free_only",
    principal: issuer.principal,
    origin: {
      kind: "mission_invocation",
      installationId: task.installationId,
      applicationId: application,
      tenantId: tenant,
      issuer: issuer.issuer,
      subject: issuer.actor,
      recoveryAuthorityRef: null,
      invocationId: randomUUID(),
      authenticatedAt: new Date(now * 1000).toISOString().replace(".000Z", "Z"),
      mission: {
        missionId: run,
        runId: run,
        operationId: hash("quota"),
        activationId: null,
        operationAttempt: 1,
        executionGeneration: 1,
        lane: "knowledge",
      },
    },
    ...fields,
  };
  const input = `${encoded({ alg: "EdDSA", kid: "test", typ })}.${encoded(payload)}`;
  return `${input}.${sign(null, Buffer.from(input), privateKey).toString("base64url")}`;
}

test("real HTTP signed workflow discovery, replay, wrong tenant, protocol and changed pin", async (t) => {
  const config = fixture(t);
  const { task, dir } = config;
  let used = 0;
  const reader = readerIdentity(task.tenant);
  const { workflowService, pathService } = composeWorkflow({
    ...config,
    reader,
    active: () => true,
    credentials: {
      consume: async () => {
        used++;
        return "consumed";
      },
    },
  });
  const server = await startExecutorServer({
    host: "127.0.0.1",
    port: 0,
    env: { VERIFY_STORE_DIR: join(dir, "custody"), VERIFY_TENANT_ID: task.tenant },
    workflowService,
    pathService,
  });
  t.after(() => server.close());
  const request = (token) =>
    fetch(`${server.url}/knowledge-operation/v2/workflow`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      body: "{}",
      signal: AbortSignal.timeout(4000),
    });
  const token = signed(config);
  const accepted = await request(token);
  assert.equal(accepted.status, 200);
  assert.deepEqual(await accepted.json(), { pin: hash(quotaCatalog(task)), offers: quotaCatalog(task).offers });
  assert.equal((await request(token)).status, 401);
  assert.equal((await request(reader.token)).status, 401);
  assert.equal((await request(signed(config, { typ: "ks-knowledge-operation+jwt" }))).status, 401);
  for (const change of [
    { tenant: randomUUID() },
    { project: "other" },
    { route: "paid" },
    { catalog: hash("stale") },
    { profile: hash("wrong") },
  ]) {
    const denied = await request(signed(config, change));
    assert.equal(denied.status, 403);
    assert.equal((await denied.json()).code, "SCOPE_DENIED");
  }
  assert.equal(used, 1);
  assert.equal(editions().length, 2);
});

test("each edition limits concurrent requests to a single project allowance", () => {
  for (const { id, quote } of editions()) {
    const limit = id === "quota-apr" ? 60 : 120;
    const read = (first, second) => checkAllocation({ text: quote, capture: id }, { first, second });
    assert.deepEqual(read(limit / 2, limit / 2), { capture: id, capacity: limit, remaining: 0 });
    assert.throws(() => read(limit, limit), /SCOPE_DENIED shared_quota/);
    for (const rpm of [null, -1, 1.5, "60", Number.MAX_SAFE_INTEGER + 1])
      assert.throws(() => read(rpm, 1), /INVALID_CONTRACT/);
  }
});

test("API status access is scoped by tenant and action", async (t) => {
  const tenant = randomUUID();
  const reader = readerIdentity(tenant);
  const status = { ...readerIdentity(tenant), grants: [{ tenantId: tenant, scopes: ["system.read"] }] };
  const runtime = await createApiRuntime({
    NODE_ENV: "test",
    KNOWLEDGE_API_IDENTITIES: JSON.stringify([status, reader]),
  });
  t.after(() => runtime.close());
  for (const [token, id, expected] of [
    [status.token, tenant, 200],
    [reader.token, tenant, 403],
    [status.token, randomUUID(), 403],
    [undefined, tenant, 401],
  ]) {
    const reply = await runtime.server.inject({
      method: "GET",
      url: "/v1/system",
      headers: { "x-tenant-id": id, ...(token ? { authorization: `Bearer ${token}` } : {}) },
    });
    assert.equal(reply.statusCode, expected);
  }
});

test("a link into a different directory cannot serve as task custody", (t) => {
  const { dir, task } = fixture(t);
  for (const name of ["mc", "ks"]) mkdirSync(join(dir, name), { mode: 0o700 });
  save(join(dir, "task.json"), task);
  symlinkSync(task.workspace, join(dir, "ks", "custody"), process.platform === "win32" ? "junction" : "dir");
  assert.throws(() => inputs(dir), /KS_STATE/);
});

test("invalid state does not leak credentials in process output", (t) => {
  const { dir, issuer, task, database } = fixture(t);
  for (const name of ["mc", "ks"]) mkdirSync(join(dir, name), { mode: 0o700 });
  save(join(dir, "task.json"), { ...task, project: "persistent" });
  assert.throws(() => inputs(dir), /KS_TASK_MISMATCH/);
  save(join(dir, "task.json"), task);
  save(join(dir, "mc", "issuer.json"), issuer);
  save(join(dir, "ks", "database.json"), database);
  assert.equal(inputs(dir).task.tenant, task.tenant);
  const sentinel = randomUUID();
  save(join(dir, "ks", "database.json"), { ...database, KS_AIENG_DB_COMPONENT_DSN: sentinel });
  assert.throws(
    () =>
      execFileSync(process.execPath, ["scripts/cloud.mjs", "serve", "--state", dir], { stdio: "pipe", timeout: 15000 }),
    (error) => {
      assert.equal(error.status, 1);
      assert.equal((error.stdout.toString() + error.stderr.toString()).includes(sentinel), false);
      assert.equal(JSON.parse(error.stderr.toString()).phase, "private-state");
      return true;
    },
  );
});
