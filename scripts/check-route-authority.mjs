// Called only by the fresh installation proof. Reuse the shipped HTTP executor and its real credential ledger.
import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { startExecutorServer } from "../apps/verification-executor/dist/index.js";
import { ComponentDatabase, bindInstallation } from "../packages/bindings/aiengineer-postgres/src/index.ts";
import { RouteAuthority } from "../packages/host/src/knowledge-operation/route-authority.ts";
import {
  digestBytes,
  CredentialClaimsSchema,
  CREDENTIAL_TOKEN_TYPE,
} from "../packages/knowledge-operation-protocol/src/index.ts";

const encode = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");
const issuer = "local-mc";
const audience = "ks-lab";

export async function checkAuthority({ owner, connectionString, expected, pin, database }) {
  const { application, binding, installationId, tenants } = expected,
    tenant = tenants[0];
  const ai = application === "ai-engineer";
  const root = resolve("../../.artifacts/tmp/ks-route-check");
  mkdirSync(root, { recursive: true });
  const dir = mkdtempSync(join(root, "proof-"));
  const save = (file, value) => {
    const path = join(dir, file);
    writeFileSync(path, JSON.stringify(value));
    return { file: path, digest: digestBytes(readFileSync(path)) };
  };
  const subject = "worker";
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const kid = randomUUID();
  const jwks = save("public.json", {
    keys: [{ ...publicKey.export({ format: "jwk" }), kid, alg: "EdDSA", use: "sig" }],
  });
  const profile = save("profile.json", { application, binding, version: 1, use: "engineering-check" });
  const adapterPath = resolve("packages/bindings", binding, "dist/index.js");
  save("revoked.json", []);
  const grant = {
    id: "inspect",
    issuer,
    subject,
    kind: "standalone",
    operation: "knowledge.describe",
    purpose: "knowledge.describe",
    native: null,
    expiresAt: "2099-01-01T00:00:00Z",
  };
  const route = {
    tenant,
    application,
    binding,
    installationId,
    database,
    protocol: "ks.knowledge_operation.v2",
    profile,
    adapter: { file: adapterPath, digest: digestBytes(readFileSync(adapterPath)) },
    component: {
      name: `knowledge-verification-${pin.componentVersion}`,
      version: "knowledge-verification.v2",
      digest: pin.releaseDigest,
    },
    grants: [
      grant,
      {
        ...grant,
        id: "read",
        operation: "knowledge.read",
        purpose: "dependent_input",
        native: "selected-report-read/v2",
      },
    ],
  };
  const policy = save("policy.json", { version: 1, revoked: "revoked.json", routes: [route] });
  const variable = ai ? "KS_AIENG_DB_COMPONENT_DSN" : "KS_BIOTECH_DB_COMPONENT_DSN";
  const env = {
    KS_KNOWLEDGE_ISSUER: issuer,
    KS_KNOWLEDGE_AUDIENCE: audience,
    KS_KNOWLEDGE_JWKS_FILE: jwks.file,
    KS_KNOWLEDGE_BINDINGS_JSON: JSON.stringify([{ ...expected, databaseUrlEnv: variable }]),
    KS_KNOWLEDGE_ROUTE_FILE: policy.file,
    KS_KNOWLEDGE_ROUTE_DIGEST: policy.digest,
    [variable]: connectionString,
    VERIFY_STORE_DIR: join(dir, "custody"),
    AIENG_DB_RELEASE_CHECK: "enforce",
  };
  const origin = {
    kind: "standalone",
    subject,
    issuer,
    applicationId: application,
    tenantId: tenant,
    installationId,
    mission: null,
    recoveryAuthorityRef: null,
    invocationId: randomUUID(),
    authenticatedAt: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
  };
  function credential(delta = {}) {
    const now = Math.floor(Date.now() / 1000);
    const actor = { ...origin, invocationId: randomUUID(), ...delta };
    const claims = CredentialClaimsSchema.parse({
      typ: CREDENTIAL_TOKEN_TYPE,
      iss: issuer,
      aud: audience,
      sub: actor.subject,
      jti: randomUUID(),
      iat: now,
      nbf: now,
      exp: now + 120,
      tenant: actor.tenantId,
      application: actor.applicationId,
      binding,
      origin: actor,
      operations: ["knowledge.describe"],
      effect: null,
      dispatchId: randomUUID(),
      recovery: null,
    });
    const input = `${encode({ alg: "EdDSA", kid, typ: CREDENTIAL_TOKEN_TYPE })}.${encode(claims)}`;
    return `${input}.${sign(null, Buffer.from(input), privateKey).toString("base64url")}`;
  }
  const start = () => startExecutorServer({ env, port: 0, host: "127.0.0.1", token: randomUUID() });
  let server = await start();
  const count = async () =>
    Number(
      (
        await owner.query("select count(*) as n from knowledge_verification.credential_use where tenant_id=$1", [
          tenant,
        ])
      ).rows[0].n,
    );
  const request = async (token, status, code) => {
    const response = await fetch(`${server.url}/knowledge-operation/v2/describe`, {
      headers: { authorization: `Bearer ${token}` },
    });
    const body = await response.json();
    assert.equal(response.status, status, body.code);
    if (code) assert.equal(body.code, code);
    else if (status === 200) assert.deepEqual(body.pinnedSchema, route.component);
  };
  const first = credential();
  const initial = await count();
  try {
    if (ai) assert.equal(server.knowledgeOperation.databaseRelease.verdict, "not_applicable");
    await request(first, 200);
    await server.close();
    server = await start();
    await request(first, 401, "SCOPE_DENIED");
    for (const delta of [
      { subject: "foreign" },
      { issuer: "other" },
      { installationId: randomUUID() },
      { tenantId: randomUUID() },
      { applicationId: "other" },
    ]) {
      await request(credential(delta), 401, "SCOPE_DENIED");
    }
    save("revoked.json", ["inspect"]);
    await request(credential(), 401, "SCOPE_DENIED");
    save("revoked.json", []);
    save("profile.json", { application, binding, version: 1, use: "changed" });
    await request(credential(), 422, "SCHEMA_UNSUPPORTED");
    save("profile.json", { application, binding, version: 1, use: "engineering-check" });
    assert.equal(await count(), initial + 1);
    await request(credential(), 200);
    assert.equal(await count(), initial + 2);
  } finally {
    await server.close();
  }
  const gate = RouteAuthority.fromEnv(env);
  const guard = gate.guardFor(expected);
  const scope = { tenant, application, binding, origin, grants: ["knowledge.read"] };
  const read = (purpose, work) =>
    gate.run(
      scope,
      "knowledge.read",
      { input: { nativeContract: { name: "selected-report-read", version: "v2" }, inlinePayload: { purpose } } },
      route.component,
      work,
    );
  const denied = (e) => e.error?.code === "SCOPE_DENIED";
  await assert.rejects(
    read("marketing", async () => assert.fail("untrusted purpose")),
    denied,
  );
  await assert.rejects(
    read("dependent_input", async () => guard(tenant, "other", pin.componentVersion, pin.releaseDigest)),
    denied,
  );
  const db = new ComponentDatabase({ connectionString });
  try {
    await bindInstallation(db, { ...expected, transactionGuard: guard });
    const transaction = (fn) => db.transaction({ tenantId: tenant, role: "knowledge_verification_writer" }, fn);
    await assert.rejects(
      transaction(() => assert.fail("missing actor")),
      denied,
    );
    await assert.rejects(
      read("dependent_input", () =>
        transaction(async (client) => {
          await client.query(
            "select knowledge_verification.consume_credential($1,'local-mc',$2,$3,now()+interval '60 seconds',now())",
            [tenant, randomUUID(), randomUUID()],
          );
          save("revoked.json", ["read"]);
        }),
      ),
      denied,
    );
    assert.equal(await count(), initial + 2);
    save("revoked.json", []);
    await assert.rejects(
      read("dependent_input", async () => {
        const stamp = gate.stamp();
        assert.match(stamp, /^sha256:/);
        await new Promise((r) => setImmediate(r));
        save("revoked.json", ["read"]);
        gate.recheck();
        assert.fail("revoked worker resumed");
      }),
      denied,
    );
  } finally {
    await db.end();
  }
  console.log(
    JSON.stringify({
      application,
      policy: "v1",
      restartReplay: "refused",
      wrongPurpose: "refused",
      profileSwap: "refused",
      revokedTransaction: "rolled back",
      revokedWake: "refused",
      authorizedCredentials: 2,
    }),
  );
}
