// A driver must authenticate each port call. This suite never supplies a permission or fixes a missing handler.
import assert from "node:assert/strict";

import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import {
  KnowledgeCredentialVerifier,
  JwksCache,
  staticJwksSource,
} from "../packages/host/src/knowledge-operation/auth.ts";
import { CREDENTIAL_TOKEN_TYPE, CredentialClaimsSchema } from "../packages/knowledge-operation-protocol/src/index.ts";
const encode = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");

export function fixtureIdentity({ tenant, application, binding, installationId = randomUUID() }, exactEffect = null) {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const kid = randomUUID(),
    issuer = "fixture",
    audience = "certification";
  const verifier = new KnowledgeCredentialVerifier({
    issuer,
    audience,
    jwks: new JwksCache(
      staticJwksSource({ keys: [{ ...publicKey.export({ format: "jwk" }), kid, alg: "EdDSA", use: "sig" }] }),
    ),
  });
  return async (port) => {
    const now = Math.floor(Date.now() / 1000);
    const typ = CREDENTIAL_TOKEN_TYPE;
    const origin = {
      kind: "standalone",
      tenantId: tenant,
      applicationId: application,
      installationId,
      mission: null,
      recoveryAuthorityRef: null,
      subject: "fixture-caller",
      issuer,
      invocationId: randomUUID(),
      authenticatedAt: new Date(now * 1000).toISOString().replace(".000Z", "Z"),
    };
    const payload = {
      typ,
      iss: issuer,
      aud: audience,
      sub: origin.subject,
      jti: randomUUID(),
      iat: now,
      nbf: now,
      exp: now + 60,
      tenant,
      application,
      binding,
      origin,
      operations: [port === "apply" ? (exactEffect ? "knowledge.apply" : "knowledge.plan_preview") : "knowledge.read"],
      effect: port === "apply" ? exactEffect : null,
      dispatchId: randomUUID(),
      recovery: null,
    };
    CredentialClaimsSchema.parse(payload);
    const input = `${encode({ alg: "EdDSA", kid, typ })}.${encode(payload)}`;
    const token = `${input}.${sign(null, Buffer.from(input), privateKey).toString("base64url")}`;
    const verified = await verifier.verify(token);
    await assert.rejects(verifier.verify(token), (e) => e.reason === "replay");
    return {
      tenant: verified.tenant,
      application: verified.application,
      binding: verified.binding,
      origin: verified.origin,
      grants: verified.operations,
      effect: verified.effect,
    };
  };
}

export const ports = ["officialRead", "recordedRead", "schemaWorkspace", "reportProjection", "rank", "apply"];
const refuses = (fn, code) =>
  assert.rejects(
    async () => fn(),
    (err) => err.code === code || err.message === code,
  );

export async function certifyBinding({ calls, authenticate, api, install, installed, counters }) {
  const observations = {};
  const scopes = new WeakSet();
  const fresh = async (port) => {
    const scope = await authenticate(port);
    assert(!scopes.has(scope), "reuse of authenticated scope");
    scopes.add(scope);
    return scope;
  };
  const matrix = {};
  for (const port of ports) {
    const scope = await fresh(port);
    const input = calls[port];
    assert(api.available(scope).includes(port));
    const result = structuredClone(await api(scope, port, input));
    assert.deepEqual(await api(await fresh(port), port, structuredClone(input)), result);
    observations[port] = result;
    const before = structuredClone(counters());
    const cases = [];
    try {
      for (const field of ["application", "tenant", "binding"]) {
        const foreign = { ...(await fresh(port)), [field]: "other" };
        await refuses(() => api(foreign, port, input), "SCOPE_DENIED");
        await refuses(() => api.available(foreign), "SCOPE_DENIED");
        cases.push(field);
      }
      for (const field of ["applicationId", "tenantId"]) {
        const actor = await fresh(port);
        await refuses(
          () => api({ ...actor, origin: { ...actor.origin, [field]: "other" } }, port, input),
          "SCOPE_DENIED",
        );
        cases.push(`origin.${field}`);
      }
      for (const [field, value, code] of [
        ["schemaHead", "changed", "HEAD_MISMATCH"],
        ["release", "unpaired", "RELEASE_MISMATCH"],
        ["ports", installed.ports.filter((p) => p !== port), "PORT_UNAVAILABLE"],
      ]) {
        const actor = await fresh(port);
        install({ ...installed, [field]: value });
        if (field === "ports") assert(!api.available(actor).includes(port));
        else await refuses(() => api.available(actor), code);
        await refuses(() => api(actor, port, input), code);
        cases.push(field);
        install(installed);
      }
      assert.deepEqual(counters(), before, "work after refusal");
    } finally {
      install(installed);
    }
    matrix[port] = cases;
  }
  assert.equal(Object.keys(observations).length, 6);
  return { observations, matrix };
}
