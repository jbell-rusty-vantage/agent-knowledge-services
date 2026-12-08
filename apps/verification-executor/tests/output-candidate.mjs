// Disposable engineering fixture. Caller credentials and issuer material stay in the operator's local runtime.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { createPrivateKey, generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Client } from "pg";
import { reportKindCases, fixtureSupportSet, fixtureBody } from "@aiengineer/knowledge-application/testing";
import { bindEffect, canonicalJson, digestBytes } from "@aiengineer/knowledge-operation-protocol";
import { disposableAdminDsn, install, loadComponent } from "@aiengineer/knowledge-db-contract";
import { startExecutorServer } from "../dist/index.js";

const runtime = resolve(process.env.KS_PROOF_RUNTIME ?? join(tmpdir(), "graph-session1-ks-runtime"));
const issuer = "mission-control",
  audience = "knowledge-services";
const application = "ai-engineer",
  binding = "aiengineer-postgres";
const installation = "2d366c1c-462c-4976-a528-24b93fd45f9d";
const tenant = "6186ecfb-f6ec-4216-8f62-46392e9eb0bb";
const latest = join(runtime, "last-proof.json");
const json = (path) => JSON.parse(readFileSync(path, "utf8"));
const save = (path, obj) => writeFileSync(path, `${JSON.stringify(obj, null, 2)}\n`, { mode: 0o600 });
const now = () => new Date().toISOString().replace(/\.(\d*?)0+Z$/, (_, s) => (s ? `.${s}Z` : "Z"));
const grantedSubject = "s1-independent-judge";
const keyPath = join(runtime, "issuer.jwk");
const publicPath = join(runtime, "jwks.json");
const command = process.argv[2];
const proofPort = Number(process.env.KS_PROOF_PORT ?? 56972);
const base = `http://127.0.0.1:${proofPort}/knowledge-operation/v2`;

function makeOrigin(subject, coords) {
  return {
    kind: "mission_invocation",
    installationId: installation,
    applicationId: application,
    tenantId: tenant,
    issuer,
    subject,
    mission: {
      missionId: coords.run,
      runId: coords.run,
      activationId: null,
      operationId: coords.address,
      operationAttempt: coords.attempt,
      executionGeneration: 1,
      lane: "deep_agents",
    },
    recoveryAuthorityRef: null,
    invocationId: `inv-${randomUUID()}`,
    authenticatedAt: now(),
  };
}
function issue(origin, op, dispatchId, { effect = null, evaluation } = {}) {
  const jwk = json(keyPath),
    typ = "ks-knowledge-operation+jwt",
    iat = Math.floor(Date.now() / 1000);
  const claims = {
    typ,
    iss: issuer,
    aud: audience,
    sub: origin.subject,
    jti: randomUUID(),
    iat,
    nbf: iat,
    exp: iat + 300,
    tenant,
    application,
    binding,
    origin,
    operations: [op],
    effect: effect ? { effectKey: effect.effectKey, boundEffectDigest: effect.boundEffectDigest } : null,
    dispatchId,
    recovery: null,
    ...(evaluation ? { evaluation } : {}),
  };
  const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");
  const unsigned = `${b64({ alg: "EdDSA", kid: jwk.kid, typ })}.${b64(claims)}`;
  return (
    unsigned +
    "." +
    sign(null, Buffer.from(unsigned), createPrivateKey({ key: jwk, format: "jwk" })).toString("base64url")
  );
}
function envelope(origin, key, payload, contract) {
  const bytes = Buffer.from(canonicalJson(payload));
  return {
    protocolVersion: "ks.knowledge_operation.v2",
    requestId: `request-${key}`,
    dispatchId: randomUUID(),
    tenant,
    application,
    binding,
    operation: "report.register",
    effect: bindEffect({ effectKey: key, nativePayload: bytes, originatingOrigin: origin }),
    target: { handle: null, effectKey: null },
    cancelRequestId: null,
    input: {
      nativeContract: contract,
      payloadDigest: digestBytes(bytes),
      payloadBytes: bytes.length,
      payloadRef: null,
      inlinePayload: payload,
      upstream: [],
    },
    governors: {
      deadline: new Date(Date.now() + 240000).toISOString().replace(/\.\d+Z$/, "Z"),
      maxItems: 128,
      partialResults: "forbid",
      budget: { calls: 0, tokens: 0, costUsd: "0" },
    },
    requiredCapabilities: [],
    pinnedSchema: null,
    issuedAt: now(),
  };
}
async function api(path, token, body) {
  const response = await fetch(base + path, {
    method: body ? "POST" : "GET",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const bytes = Buffer.from(await response.arrayBuffer());
  const value = response.headers.get("content-type")?.includes("json") ? JSON.parse(bytes) : bytes;
  return { status: response.status, value };
}
function expect(r, status = 200) {
  if (r.status !== status) throw Error(`Expected ${status} got ${r.status}: ${JSON.stringify(r.value)}`);
  return r.value;
}
async function submit(origin, env) {
  return expect(await api("/invoke", issue(origin, env.operation, env.dispatchId, { effect: env.effect }), env));
}
function grantName(id) {
  return `judge/${id}`;
}
function mint(ref, subject, coords) {
  const evaluation = { role: "judge", credentialRef: grantName(ref.id), provider: "fixture", family: "fixture" };
  return issue(makeOrigin(subject, coords), "knowledge.read", randomUUID(), { evaluation });
}
async function freshOpen(ref, subject, coords, profile) {
  const token = mint(ref, subject, coords);
  const result = await new Promise((resolve, reject) => {
    const proc = spawn(process.execPath, [fileURLToPath(import.meta.url), "open"], {
      windowsHide: true,
      env: {
        ...Object.fromEntries(
          ["PATH", "SystemRoot", "TEMP", "TMP"].filter((k) => process.env[k]).map((k) => [k, process.env[k]]),
        ),
        KS_CANDIDATE_PROFILE: profile,
      },
      stdio: ["pipe", "pipe", "inherit"],
    });
    let out = "";
    proc.stdout.on("data", (chunk) => (out += chunk));
    proc.on("error", reject);
    proc.on("close", (code) => (code === 0 ? resolve(JSON.parse(out)) : reject(Error(`reader exit ${code}`))));
    proc.stdin.end(JSON.stringify({ token, ref }));
  });
  return result;
}
async function host(port = proofPort) {
  const opts = {
    env: {
      VERIFY_STORE_DIR: join(runtime, "artifact-cache"),
      KS_KNOWLEDGE_ISSUER: issuer,
      KS_KNOWLEDGE_AUDIENCE: audience,
      KS_KNOWLEDGE_JWKS_FILE: publicPath,
      KS_AIENG_DB_COMPONENT_DSN: process.env.KS_AIENG_DB_COMPONENT_DSN,
      KS_KNOWLEDGE_BINDINGS_JSON: JSON.stringify([
        {
          application,
          binding,
          installationId: installation,
          tenants: [tenant],
          databaseUrlEnv: "KS_AIENG_DB_COMPONENT_DSN",
        },
      ]),
    },
    port,
    host: "127.0.0.1",
  };
  return startExecutorServer(opts);
}
// The proxy forwards the actual K01 call and can lose one successful response before MC receives any bytes.
// Record only public correlation fields and the service's response classification.
async function loseOneAcknowledgment() {
  const events = [];
  const trace = join(runtime, "acknowledgment-loss.json");
  let lostKey;
  const server = createServer(async (req, res) => {
    try {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const bytes = Buffer.concat(chunks);
      const credential = req.headers.authorization?.split(" ")[1]?.split(".")[1];
      const claims = credential ? JSON.parse(Buffer.from(credential, "base64url")) : {};
      const request = bytes.length ? JSON.parse(bytes) : null;
      const result = await fetch(`http://127.0.0.1:${proofPort + 1}${req.url}`, {
        method: req.method,
        headers: { authorization: req.headers.authorization, "content-type": "application/json" },
        ...(bytes.length ? { body: bytes } : {}),
      });
      const reply = Buffer.from(await result.arrayBuffer());
      const key = claims.effect?.effectKey;
      if (
        !lostKey &&
        result.status === 200 &&
        request?.operation === "report.register" &&
        request.effect.originatingOrigin.mission.operationId === "investigate"
      ) {
        const receipt = JSON.parse(reply);
        lostKey = key;
        events.push({
          action: "discarded_committed_response",
          effectKey: key,
          credentialId: claims.jti,
          dispatch: claims.dispatchId,
          revision: receipt.details.servedRevision,
          digest: receipt.digest,
        });
        save(trace, events);
        res.destroy();
        return;
      }
      if (lostKey && key === lostKey && req.method === "GET" && req.url.includes("/receipts/")) {
        const lookup = JSON.parse(reply);
        events.push({
          action: "looked_up_after_loss",
          effectKey: key,
          credentialId: claims.jti,
          dispatch: claims.dispatchId,
          disposition: lookup.disposition,
          digest: lookup.receipt?.digest,
        });
        save(trace, events);
      }
      res.writeHead(result.status, {
        "content-type": result.headers.get("content-type") ?? "application/octet-stream",
      });
      res.end(reply);
    } catch {
      res.destroy();
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(proofPort, "127.0.0.1", resolve);
  });
  return server;
}
async function provisionGrant(db, ref) {
  await db.query(
    "insert into knowledge_verification.output_candidate_reader(tenant_id,candidate_id,subject,credential_ref) values($1,$2,$3,$4) on conflict do nothing",
    [tenant, ref.id, grantedSubject, grantName(ref.id)],
  );
}
async function confirm(source, admin) {
  if (source.source !== "read_output_revision" || !source.revision || !source.acceptance_position) {
    throw Error("Expected an accepted MC read_output_revision response and its reopened body");
  }
  const coords = { run: source.run, address: source.address, attempt: source.attempt };
  const origin = makeOrigin("s1-worker", coords);
  const key = `${source.revision}/effect:rs1-candidate@1`;
  const payload = {
    contentType: "ai-engineer:evidence_report@1",
    outputRevision: source.revision,
    body: source.body,
    facets: source.stated.facets,
    assertions: source.stated.assertions,
  };
  const env = envelope(origin, key, payload, { name: "evidence-report-candidate", version: "v1" });
  const lookup = async () =>
    expect(
      await api(
        `/receipts/${encodeURIComponent(key)}`,
        issue(origin, "receipt.get", randomUUID(), { effect: env.effect }),
      ),
    );
  let found = await lookup();
  for (let i = 0; i < 24 && found.disposition === "not_found"; i++) {
    await new Promise((done) => setTimeout(done, 2000));
    found = await lookup();
  }
  assert.equal(found.disposition, "found", "Expected KS receipt for the MC worker's original intent");
  const candidate = found.receipt,
    ref = candidate.nativeReceiptRef;
  assert.equal(ref.digest, source.hash);
  assert.equal(candidate.effect.originatingOrigin.mission.runId, coords.run);
  assert.equal(candidate.effect.originatingOrigin.mission.operationId, coords.address);
  assert.equal(candidate.effect.originatingOrigin.mission.operationAttempt, coords.attempt);
  assert.equal(candidate.details.servedRevision, source.revision);
  const retry = await submit(origin, { ...env, dispatchId: randomUUID() });
  assert.deepEqual(retry, candidate);
  const client = new Client({ connectionString: admin });
  await client.connect();
  try {
    await provisionGrant(client, ref);
  } finally {
    await client.end();
  }
  const reader = await freshOpen(ref, grantedSubject, coords, "s1-judge");
  assert.equal(reader.body, source.body);
  assert.equal(reader.digest, source.hash);
  const denied = await freshOpen(ref, "s1-ungranted", coords, "s1-ungranted");
  assert.equal(denied.status, 401);
  const ok = source.address === "investigate";
  assert.equal(candidate.details.postconditions[0].ok, ok);
  const confirmed = {
    source: "real MC accepted revision and real KS candidate",
    coords,
    mc: source,
    candidate,
    grant: grantName(ref.id),
    retryReceipt: retry.digest,
    reader,
    denied,
    externalSpendUsd: 0,
  };
  if (ok) save(latest, confirmed);
  console.log(JSON.stringify(confirmed, null, 2));
}
async function seedEvidence() {
  const seedPath = join(runtime, "rs1-evidence-requests-v3.json");
  let requests;
  if (existsSync(seedPath)) requests = json(seedPath);
  else {
    const origin = makeOrigin("rs1-domain-seeder", { run: "rs1-domain-fixture", address: "seed", attempt: 1 });
    const fixture = reportKindCases(tenant, binding, origin)[0];
    requests = ["X supported by a", "X supported independently", "X disputed by b"].map((sentence, index) => {
      const n = index + 1,
        digest = digestBytes(Buffer.from(sentence));
      const assertion = {
        ...fixture.assertions[0],
        id: "E" + n,
        logicalId: "rs1-claim-" + n,
        proposition: sentence,
        value: { type: "text", value: sentence },
        subject: "sdk",
      };
      const prior = fixture.fragments[0];
      const fragment = {
        ...prior,
        id: "S" + n,
        sourceVersion: "rs1-source-" + n,
        representation: { ...prior.representation, id: "rs1-representation-" + n, digest },
        capture: { ...prior.capture, id: "rs1-source-" + n, digest },
        selector: { ...prior.selector, value: sentence },
        selectedDigest: digest,
        selectedSize: Buffer.byteLength(sentence),
      };
      const payload = {
        task: fixture.task,
        assertions: [assertion],
        fragments: [fragment],
        supportSets: [{ ...fixtureSupportSet(tenant, binding, assertion, fragment), id: "rs1-support-" + n }],
        report: {
          reportId: "rs1-evidence-" + n,
          revision: 1,
          kind: "evidence_report",
          structuredBody: fixtureBody(assertion, fragment),
        },
      };
      return {
        origin,
        request: envelope(origin, "rs1-native-evidence-v3-" + n, payload, { name: "research-report", version: "v2" }),
      };
    });
    save(seedPath, requests);
  }
  const receipts = [];
  for (const { origin, request } of requests) {
    const fresh = envelope(origin, request.effect.effectKey, request.input.inlinePayload, request.input.nativeContract);
    receipts.push(await submit(origin, fresh));
  }
  save(join(runtime, "rs1-evidence-receipts.json"), receipts);
}
async function main() {
  if (command === "open") {
    const chunks = [];
    for await (const chunk of process.stdin) chunks.push(chunk);
    const { token, ref } = JSON.parse(Buffer.concat(chunks));
    const r = await api(`/artifacts/${encodeURIComponent(ref.id)}?digest=${encodeURIComponent(ref.digest)}`, token);
    console.log(
      JSON.stringify({
        profile: process.env.KS_CANDIDATE_PROFILE,
        status: r.status,
        ...(r.status === 200
          ? { bytes: r.value.length, digest: digestBytes(r.value), body: r.value.toString("utf8") }
          : { reason: r.value.code }),
      }),
    );
    return;
  }
  if (command === "historical") {
    const seed = json(join(runtime, "assertion-seed.json"));
    const origin = makeOrigin("s1-producer", {
      run: seed.effect.originatingOrigin.mission.runId,
      address: "investigate",
      attempt: 1,
    });
    const lookup = expect(
      await api(
        `/receipts/${seed.effect.effectKey}`,
        issue(origin, "receipt.get", randomUUID(), { effect: seed.effect }),
      ),
    );
    assert.equal(lookup.receipt.digest, seed.receiptDigest);
    const ref = lookup.receipt.affectedRefs[1];
    const body = expect(
      await api(
        `/artifacts/${encodeURIComponent(ref.id)}?digest=${encodeURIComponent(ref.digest)}`,
        issue(origin, "knowledge.read", randomUUID()),
      ),
    );
    assert.equal(digestBytes(body), ref.digest);
    console.log(
      JSON.stringify(
        {
          report: seed.ref,
          receipt: seed.receiptDigest,
          body: ref,
          reopenedBytes: body.byteLength,
          reopenedDigest: digestBytes(body),
        },
        null,
        2,
      ),
    );
    return;
  }
  if (["reopen-live", "denied-live", "surfaces"].includes(command)) {
    const result = json(process.argv[3] ?? latest);
    const candidate = result.candidate;
    if (command === "surfaces") {
      const remote = process.env.KS_PROOF_EXECUTOR_URL ?? base.replace("/knowledge-operation/v2", "");
      const key = candidate.effect.effectKey;
      const credential = () =>
        issue(makeOrigin("s1-worker", result.coords), "receipt.get", randomUUID(), { effect: candidate.effect });
      const mcp = new McpClient({ name: "graph-session1-reader", version: "1" });
      await mcp.connect(
        new StreamableHTTPClientTransport(new URL(`${remote}/mcp`), {
          requestInit: { headers: { "x-knowledge-operation-credential": credential() } },
        }),
      );
      let mcpReceipt;
      try {
        const tools = await mcp.listTools();
        assert(tools.tools.some((tool) => tool.name === "knowledge_receipt_get"));
        const response = await mcp.callTool({ name: "knowledge_receipt_get", arguments: { effectKey: key } });
        assert(!response.isError);
        mcpReceipt = JSON.parse(response.content[0].text);
      } finally {
        await mcp.close();
      }
      const commandFile = fileURLToPath(new URL("../dist/index.js", import.meta.url));
      const cliReceipt = await new Promise((done, fail) => {
        const cli = spawn(process.execPath, [commandFile, "receipt-get", key, "--remote", remote], {
          windowsHide: true,
          env: {
            ...Object.fromEntries(
              ["PATH", "SystemRoot", "TEMP", "TMP"].filter((k) => process.env[k]).map((k) => [k, process.env[k]]),
            ),
            KS_KNOWLEDGE_OPERATION_CREDENTIAL: credential(),
          },
          stdio: ["ignore", "pipe", "inherit"],
        });
        let body = "";
        cli.stdout.on("data", (part) => (body += part));
        cli.on("error", fail);
        cli.on("close", (code) => (code === 0 ? done(JSON.parse(body)) : fail(Error(`CLI failed with ${code}`))));
      });
      assert.deepEqual(mcpReceipt.receipt, candidate);
      assert.deepEqual(cliReceipt.receipt, candidate);
      console.log(
        JSON.stringify(
          { key, http: candidate.digest, mcp: mcpReceipt.receipt.digest, cli: cliReceipt.receipt.digest },
          null,
          2,
        ),
      );
      return;
    }
    const granted = command === "reopen-live";
    const opened = await freshOpen(
      candidate.nativeReceiptRef,
      granted ? grantedSubject : "s1-ungranted",
      result.coords,
      granted ? "s1-judge" : "s1-ungranted",
    );
    if (granted) assert.equal(opened.digest, candidate.nativeReceiptRef.digest);
    else assert.equal(opened.status, 401);
    console.log(JSON.stringify(opened, null, 2));
    return;
  }
  mkdirSync(runtime, { recursive: true, mode: 0o700 });
  if (!existsSync(keyPath)) {
    const pair = generateKeyPairSync("ed25519");
    const kid = "s1-loopback";
    save(keyPath, { ...pair.privateKey.export({ format: "jwk" }), kid, alg: "EdDSA" });
    save(publicPath, { keys: [{ ...pair.publicKey.export({ format: "jwk" }), kid, alg: "EdDSA", use: "sig" }] });
  }
  if (command === "check-rs1") {
    const dest = process.argv[3];
    mkdirSync(dest, { recursive: true });
    const origin = makeOrigin("rs1-deliverer", { run: randomUUID(), address: "admit", attempt: 1 });
    const claims = [
      { claim: "X", position: "disputes", support: 1, evidence_ids: ["E3"] },
      { claim: "X", position: "supports", support: 2, evidence_ids: ["E1", "E2"] },
    ];
    const evidence = ["1", "2", "3"].map((n) => ({ assertion: "E" + n, span: "S" + n }));
    const input = {
      outputRevision: randomUUID(),
      contentType: "ai-engineer:evidence_report@2",
      body: "RS1 independent " + randomUUID(),
      facets: { topic: "sdk" },
      assertions: evidence.map((x) => x.assertion),
      evidence,
    };
    const reg = envelope(origin, randomUUID(), input, { name: "evidence-report-candidate", version: "v1" });
    save(join(dest, "candidate.json"), await submit(origin, reg));
    const admission = {
      candidateRevision: input.outputRevision,
      outputRevision: randomUUID(),
      bodyDigest: digestBytes(Buffer.from(input.body)),
      claimsRevision: randomUUID(),
      claims,
      evidence,
    };
    const apply = {
      ...envelope(origin, randomUUID(), admission, { name: "evidence-report-admission", version: "v1" }),
      operation: "knowledge.apply",
    };
    const receipt = await submit(origin, apply);
    assert.equal(receipt.nativeReceiptRef.digest, admission.bodyDigest);
    save(join(dest, "admission.json"), receipt);
    const get = expect(
      await api(
        "/receipts/" + apply.effect.effectKey,
        issue(origin, "receipt.get", randomUUID(), { effect: apply.effect }),
      ),
    );
    assert.deepEqual(get.receipt, receipt);
    assert.deepEqual(await submit(origin, { ...apply, dispatchId: randomUUID() }), receipt);
    const bad = {
      ...admission,
      outputRevision: randomUUID(),
      evidence: [...evidence.slice(0, 2), { assertion: "E3", span: "absent" }],
    };
    const badCandidate = { ...input, evidence: bad.evidence, outputRevision: randomUUID() };
    const registeredBad = await submit(origin, envelope(origin, randomUUID(), badCandidate, reg.input.nativeContract));
    save(join(dest, "candidate-with-missing-span.json"), registeredBad);
    bad.candidateRevision = badCandidate.outputRevision;
    const invalid = {
      ...envelope(origin, randomUUID(), bad, apply.input.nativeContract),
      operation: "knowledge.apply",
    };
    const refusal = await api(
      "/invoke",
      issue(origin, "knowledge.apply", invalid.dispatchId, { effect: invalid.effect }),
      invalid,
    );
    assert.equal(refusal.value.code, "EXACT_REVISION_UNAVAILABLE");
    save(join(dest, "refusal.json"), refusal.value);
    const unpromoted = await api(
      `/artifacts/capture-${bad.outputRevision}?digest=${encodeURIComponent(bad.bodyDigest)}`,
      issue(origin, "knowledge.read", randomUUID()),
    );
    assert.equal(unpromoted.value.code, "EXACT_REVISION_UNAVAILABLE");
    save(join(dest, "no-capture.json"), unpromoted.value);
    save(join(dest, "oracle.json"), {
      source: input.body,
      claims,
      originalEvidence: evidence,
      probe: get,
      replay: receipt.digest,
    });
    return;
  }
  if (command === "seed-rs1") {
    await seedEvidence();
    return;
  }
  if (command === "read-capture") {
    const receipt = json(process.argv[3]),
      origin = makeOrigin("rs1-domain-reader", { run: "independent-read", address: "read", attempt: 1 });
    const observations = [];
    for (const ref of receipt.affectedRefs) {
      const opened = await api(
        `/artifacts/${encodeURIComponent(ref.id)}?digest=${encodeURIComponent(ref.digest)}`,
        issue(origin, "knowledge.read", randomUUID()),
      );
      assert.equal(opened.status, 200);
      const bytes = Buffer.isBuffer(opened.value) ? opened.value : Buffer.from(canonicalJson(opened.value));
      assert.equal(digestBytes(bytes), ref.digest);
      observations.push({ id: ref.id, digest: ref.digest, body: bytes.toString("utf8") });
    }
    console.log(JSON.stringify(observations, null, 2));
    return;
  }
  const serving = command === "serve" || command === "serve-loss";
  const conn = serving ? null : disposableAdminDsn();
  if (!process.env.KS_AIENG_DB_COMPONENT_DSN || (!serving && !conn))
    throw Error("Set the component login and, for fixture provisioning, the local administrative login");
  if (command === "confirm") {
    await confirm(json(process.argv[3]), conn);
    return;
  }
  const loss = command === "serve-loss";
  let running = await host(loss ? proofPort + 1 : proofPort);
  const proxy = loss ? await loseOneAcknowledgment() : null;
  try {
    if (command === "serve" || loss) {
      const pin = expect(
        await api(
          "/describe",
          issue(
            makeOrigin("s1-authority", { run: "s1-provision", address: "binding", attempt: 1 }),
            "knowledge.describe",
            randomUUID(),
          ),
        ),
      ).pinnedSchema;
      if (pin.name !== "knowledge-verification-2.7.0") throw Error("Install the candidate migration before serving");
      save(join(runtime, "worker-binding.json"), {
        url: base.replace("/knowledge-operation/v2", ""),
        mc_tenant: process.env.KS_PROOF_MC_TENANT,
        mc_application: "ai-engineer",
        ks_tenant: tenant,
        ks_application: application,
        ks_installation: installation,
        binding,
        issuer,
        audience,
        subject: "s1-worker",
        issuer_key_file: keyPath,
        target: "effect:rs1-candidate@1",
        content_type: "ai-engineer:evidence_report@1",
        content_types: ["ai-engineer:evidence_report@1", "ai-engineer:evidence_report@2"],
        max_bytes: 32768,
        pinned_schema: pin,
        native_contract: { name: "evidence-report-candidate", version: "v1" },
      });
      save(join(runtime, "admission-binding.json"), {
        ...json(join(runtime, "worker-binding.json")),
        subject: "rs1-deliverer",
        content_type: "ai-engineer:evidence_report@2",
        target: "effect:rs1-claims@1",
        native_contract: { name: "evidence-report-admission", version: "v1" },
      });
      console.log("KS candidate and admission host listening on loopback");
      await new Promise((done) => {
        process.once("SIGTERM", done);
        process.once("SIGINT", done);
      });
      return;
    }
    if (command === "reopen") {
      const e = json(latest);
      const opened = await freshOpen(e.candidate.nativeReceiptRef, grantedSubject, e.coords, "s1-judge");
      assert.equal(opened.digest, e.candidate.nativeReceiptRef.digest);
      console.log(JSON.stringify(opened, null, 2));
      return;
    }
    if (command !== "prove") throw Error("Use prove [accepted-MC-output.json] or reopen");
    const supplied = process.argv[3] ? json(process.argv[3]) : null;
    const coords = supplied
      ? { run: supplied.run, address: supplied.address, attempt: supplied.attempt }
      : { run: `ks-isolated-${randomUUID()}`, address: "investigate", attempt: 1 };
    const origin = makeOrigin("s1-producer", coords),
      sample = supplied?.body ?? `Evidence read ${randomUUID()}\n`;
    const observe = async () => expect(await api("/describe", issue(origin, "knowledge.describe", randomUUID())));
    const before = await observe();
    const seedFile = join(runtime, "assertion-seed.json");
    let seed;
    if (existsSync(seedFile)) seed = json(seedFile);
    else {
      const fixture = reportKindCases(tenant, binding, origin).find((f) => f.kindId === "evidence_report");
      const payload = {
        task: fixture.task,
        fragments: fixture.fragments,
        assertions: fixture.assertions,
        supportSets: fixture.supportSets,
        report: {
          reportId: "s1-assertion-catalog",
          revision: 1,
          kind: "evidence_report",
          structuredBody: fixture.body,
        },
      };
      const original = envelope(origin, "s1-assertion-seed", JSON.parse(JSON.stringify(payload)), {
        name: "research-report",
        version: "v2",
      });
      const receipt = await submit(origin, original);
      seed = {
        assertion: fixture.assertions[0].id,
        ref: receipt.nativeReceiptRef,
        effect: original.effect,
        receiptDigest: receipt.digest,
      };
      save(seedFile, seed);
    }
    await running.close();
    running = null;
    const upgrade = await install(loadComponent(), {
      adminDsn: conn,
      installationId: installation,
      applicationId: application,
      binding,
    });
    running = await host();
    const after = await observe();
    const historical = expect(
      await api(
        `/receipts/${seed.effect.effectKey}`,
        issue(origin, "receipt.get", randomUUID(), { effect: seed.effect }),
      ),
    );
    assert.equal(historical.receipt.digest, seed.receiptDigest);
    const db = new Client({ connectionString: conn });
    await db.connect();
    try {
      const revision = supplied?.revision ?? randomUUID();
      const input = {
        contentType: "ai-engineer:evidence_report@1",
        outputRevision: revision,
        body: sample,
        facets: { subject_entity: "sdk" },
        assertions: [seed.assertion],
      };
      const key = supplied?.registrationKey ?? `register-${revision}`;
      const reg = envelope(origin, key, input, { name: "evidence-report-candidate", version: "v1" });
      const req = await fetch(`${base}/invoke`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${issue(origin, reg.operation, reg.dispatchId, { effect: reg.effect })}`,
        },
        body: JSON.stringify(reg),
      });
      assert.equal(req.status, 200, req.status === 200 ? undefined : await req.text());
      // The consumer drops the response at headers. Recovery only has its original key, effect digest and grant.
      await req.body.cancel();
      const lookup = expect(
        await api(
          `/receipts/${encodeURIComponent(key)}`,
          issue(origin, "receipt.get", randomUUID(), { effect: reg.effect }),
        ),
      );
      assert.equal(lookup.disposition, "found");
      const candidate = lookup.receipt;
      assert.equal(candidate.details.postconditions[0].ok, true);
      const retry = await submit(origin, { ...reg, dispatchId: randomUUID() });
      assert.deepEqual(retry, candidate);
      const ref = candidate.nativeReceiptRef;
      await provisionGrant(db, ref);
      const opened = await freshOpen(ref, grantedSubject, coords, "s1-judge");
      assert.equal(opened.body, sample);
      const denied = await freshOpen(ref, "s1-ungranted", coords, "s1-ungranted");
      assert.equal(denied.status, 401);
      const failedRevision = randomUUID(),
        bad = envelope(
          origin,
          `register-${failedRevision}`,
          { ...input, outputRevision: failedRevision, assertions: [`unheld-${randomUUID()}`] },
          reg.input.nativeContract,
        );
      const domain = await submit(origin, bad);
      assert.equal(domain.details.postconditions[0].ok, false);
      const e = {
        source: supplied ? "supplied MC revision" : "isolated KS fixture coordinates",
        coords,
        externalSpendUsd: 0,
        before: before.pinnedSchema,
        after: after.pinnedSchema,
        upgrade,
        historicalReceipt: seed.receiptDigest,
        heldAssertion: seed.assertion,
        candidate,
        retryReceipt: retry.digest,
        reader: opened,
        denied,
        failedDomain: domain,
      };
      save(latest, e);
      console.log(JSON.stringify(e, null, 2));
    } finally {
      await db.end();
    }
  } finally {
    proxy?.close();
    if (running) await running.close();
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
