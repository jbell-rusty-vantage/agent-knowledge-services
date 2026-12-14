// Host and independent worker for the section 23 acceptance walk. No supplier credentials.
import { createPrivateKey } from "node:crypto";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import {
  ComponentDatabase,
  bindInstallation,
  PostgresCredentialUseStore,
} from "../packages/bindings/aiengineer-postgres/dist/index.js";
import {
  WorkflowService,
  signWorkflowWake,
  KnowledgeCredentialVerifier,
  JwksCache,
  staticJwksSource,
} from "../packages/host/dist/knowledge-operation.js";
import { startExecutorServer } from "../apps/verification-executor/dist/index.js";
import { hash, stop } from "../packages/knowledge-db/dist/path.js";
import { digestBytes } from "../packages/knowledge-operation-protocol/dist/index.js";

const lines = createInterface({ input: process.stdin });
const iterator = lines[Symbol.asyncIterator]();
const config = JSON.parse((await iterator.next()).value);
const {
  tenant,
  application,
  binding,
  installationId,
  project,
  principal,
  purpose,
  root,
  actor,
  issuer,
  audience,
  payer,
} = config;
let componentPin;
const database = async (connectionString) => {
  if (new URL(connectionString).hostname !== "127.0.0.1") throw Error("LOOPBACK");
  const db = new ComponentDatabase({ connectionString });
  const installed = await bindInstallation(db, { application, binding, installationId, tenants: [tenant] });
  if (installed.database !== config.database || installed.componentVersion !== "2.7.0") throw Error("INSTALLATION");
  if (connectionString === config.registrar) componentPin = installed;
  return db;
};
const store = await database(config.dsn);
const credentials = await database(config.registrar);
const dir = join(root, project);
mkdirSync(dir, { recursive: true });
const active = () => !existsSync(join(dir, "revoked"));
const profile = hash({
  application,
  installationId,
  binding,
  tenant,
  project,
  release: config.digest,
  policy: "fixture@1",
});
const grant = {
  scope: hash({ application, project, tenant, principal, authority: "research" }),
  payer,
  operations: [
    "catalog",
    "inventory",
    "sample_inventory@1",
    "read_sample@1",
    "count_rows@1",
    "propose_count@1",
    "notes",
    "absence@1",
    "unavailable@1",
  ],
  placements: ["stage", "input", "tool"],
  actions: ["describe", "prepare", "submit", "status", "usage", "read", "download", "upload", "cancel"],
  routes: ["free_only", "scripted_cost"],
  active,
};
const allow = (i) =>
  i.project === project &&
  i.tenant === tenant &&
  i.principal === principal &&
  i.purpose === purpose &&
  i.application === application &&
  i.binding === binding &&
  i.sub === actor &&
  i.profile === profile &&
  (!config.runs || config.runs.includes(i.run));
function offer(id, kind, placements, params, name) {
  const output = { name, mediaType: "text/plain", maxBytes: 4096 };
  return {
    id,
    operation: id.split("@")[0],
    kind,
    nested: [],
    placements,
    params,
    output,
    routes: grant.routes,
    contract: hash({ id, params, output }),
    capability: "local_knowledge",
  };
}
const catalog = {
  version: "1.2.0",
  protocol: "ks.knowledge_workflow.v1",
  application,
  binding,
  installation: installationId,
  profile,
  offers: [
    offer("sample_inventory@1", "read", ["input"], { path: "path" }, "inventory"),
    offer("absence@1", "read", ["input"], {}, "inventory"),
    offer("unavailable@1", "read", ["input"], {}, "inventory"),
    offer("count_rows@1", "compute", ["stage"], { question: "string" }, "answer"),
    offer("read_sample@1", "read", ["tool"], {}, "inventory"),
    offer("propose_count@1", "propose", ["tool"], { count: "integer" }, "candidate"),
  ],
};
const allowedPaths = new Set(["notes/source.txt", "results/answer.txt", "results/candidate.txt"]);
const localPath = (file) => join(dir, hash([file.path, file.digest]).slice(7));
const files = {
  async put(i, file, bytes) {
    if (
      !allow(i) ||
      file.path !== "notes/source.txt" ||
      file.terms !== "project" ||
      file.bytes !== bytes.length ||
      file.digest !== digestBytes(bytes)
    )
      stop("SCOPE_DENIED", "custody");
    const dest = localPath(file);
    if (!existsSync(dest)) writeFileSync(dest, bytes, { flag: "wx" });
    if (digestBytes(readFileSync(dest)) !== file.digest) stop("INPUT_LOST", "custody");
  },
  async get(i, file) {
    const path = localPath(file);
    if (!allow(i) || !allowedPaths.has(file.path) || !existsSync(path) || existsSync(join(dir, "restricted")))
      stop("INPUT_LOST", "custody");
    return readFileSync(path);
  },
};
const runtime = {
  tenant,
  application,
  installationId,
  componentDigest: config.digest,
  pin: profile,
  transaction: (work) =>
    store.transaction({ tenantId: tenant, role: "knowledge_verification_reader", statementTimeoutMs: 5000 }, work),
};
const profileService = {
  catalog,
  runtime,
  credentials: new PostgresCredentialUseStore(credentials),
  verifier: new KnowledgeCredentialVerifier({ issuer, audience, jwks: new JwksCache(staticJwksSource(config.jwks)) }),
  files,
  grant: (i) => (allow(i) ? grant : undefined),
  chargeMicros: (route) => (route === "free_only" ? 0 : 20000),
  async snapshot(_j, inputs) {
    const state = JSON.parse(readFileSync(join(dir, "state.json"), "utf8"));
    const items = {};
    for (const item of inputs) {
      if (item.offer === "absence@1") items[item.binding] = { state: "abstained", reason: "no_rows" };
      else if (item.offer === "unavailable@1") items[item.binding] = { state: "missing", reason: "no_capture" };
      else {
        if (item.params.path !== state.file.path) stop("SCOPE_DENIED", "path");
        if (!existsSync(localPath(state.file))) stop("INPUT_LOST", "custody");
        items[item.binding] = { state: "held", file: state.file, revision: state.revision };
      }
    }
    return { head: state.head, watermark: state.watermark, items };
  },
  async compute(_j, operation, request, snapshot, _semantic) {
    const source = Object.values(snapshot.items).find((i) => i.state === "held");
    if (!source) return { state: "abstained", reason: "no_rows" };
    if (operation.id === "read_sample@1") return { state: "completed", level: "sealed", file: source.file };
    const text = readFileSync(localPath(source.file), "utf8");
    const count = text.match(/^The public sample contains (four|five) rows\.$/)?.[1];
    if (!count) return { state: "refused", reason: "required_level_unmet" };
    if (operation.id === "propose_count@1" && request.params.count !== (count === "four" ? 4 : 5))
      return { state: "refused", reason: "contradiction" };
    const answer =
      operation.id === "propose_count@1"
        ? `Record the sample row count as ${count}.`
        : count === "four"
          ? "Four."
          : "Five.";
    const bytes = Buffer.from(answer);
    const file = {
      path: operation.id === "propose_count@1" ? "results/candidate.txt" : "results/answer.txt",
      bytes: bytes.length,
      digest: digestBytes(bytes),
      classification: "internal",
      mediaType: "text/plain",
      terms: "project",
    };
    writeFileSync(localPath(file), bytes);
    return { state: "completed", file, level: "exact" };
  },
};
// Optional lab corpus. Keep object credentials in a separate, loopback-only
// custody process. Readers receive a signed workflow identity, never a URL.
if (config.edition) {
  const { endpoint, secret, run, plan, files: inventory, readers } = config.edition;
  if (
    !/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(endpoint) ||
    !/^[0-9a-f]{64}$/.test(secret) ||
    !/^sha256:[0-9a-f]{64}$/.test(plan) ||
    !run ||
    !inventory.length ||
    !readers.length ||
    new Set([principal, ...readers.map((r) => r.principal)]).size !== readers.length + 1 ||
    new Set([actor, ...readers.map((r) => r.subject)]).size !== readers.length + 1
  )
    throw Error("INVALID_EDITION");
  const scope = (i) =>
    allow({ ...i, principal, sub: actor }) &&
    i.run === run &&
    i.plan === plan &&
    i.address === "research" &&
    i.attempt === 1 &&
    i.generation === 1 &&
    i.revision === null &&
    i.route === "free_only" &&
    i.operation === "notes";
  const reader = (i) => readers.find((r) => r.principal === i.principal && r.subject === i.sub);
  const access = (i) => {
    if (!scope(i)) return;
    const owner = allow(i);
    const r = reader(i);
    if (!owner && !r) return;
    return {
      payer,
      scope: hash([project, run, plan, i.principal, i.sub, inventory, r?.digests ?? []]),
      actions: owner ? ["download", "upload"] : ["download"],
      routes: ["free_only"],
      operations: ["notes"],
      placements: ["tool"],
      active: () => active() && !existsSync(join(dir, "revoked-" + hash(i.principal).slice(7))),
    };
  };
  async function transfer(i, file, body) {
    const action = body === undefined ? "download" : "upload";
    const g = access(i);
    if (
      !g?.active() ||
      !g.actions.includes(action) ||
      !inventory.some((item) => hash(item) === hash(file)) ||
      (!allow(i) && !reader(i)?.digests.includes(file.digest)) ||
      (body !== undefined && (digestBytes(body) !== file.digest || body.length !== file.bytes))
    )
      stop("SCOPE_DENIED", "edition");
    const reply = await fetch(endpoint + "/" + file.digest.slice(7), {
      method: body === undefined ? "GET" : "PUT",
      headers: { authorization: "Bearer " + secret },
      body,
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (!reply.ok || reply.headers.get("content-length") !== String(file.bytes))
      stop("INPUT_LOST", "edition");
    const bytes = Buffer.from(await reply.arrayBuffer());
    if (bytes.length !== file.bytes || digestBytes(bytes) !== file.digest) stop("INPUT_LOST", "edition");
    if (!g.active()) stop("SCOPE_DENIED", "revoked");
    return bytes;
  }
  profileService.grant = access;
  profileService.files = {
    put: async (i, file, body) => {
      await transfer(i, file, body);
    },
    get: (i, file) => transfer(i, file),
  };
}
if (config.wake && config.mode === "worker") {
  const { url, key, audience } = config.wake;
  if (!/^http:\/\/127\.0\.0\.1:\d+\/v1\/knowledge-wake$/.test(url)) throw Error("LOOPBACK");
  const privateKey = createPrivateKey({ key, format: "jwk" });
  profileService.wake = async (message) => {
    const envelope = signWorkflowWake(message, { issuer, audience, key: privateKey, kid: key.kid });
    const send = async (value) =>
      (
        await fetch(url, {
          method: "POST",
          body: value,
          redirect: "error",
          signal: AbortSignal.timeout(2500),
        })
      ).status;
    try {
      const rejected = await send(`${envelope.slice(0, -8)}invalid!`);
      const accepted = await send(envelope);
      const replay = await send(envelope);
      writeFileSync(
        join(dir, `wake-${message.operation}.json`),
        JSON.stringify({ event: message.event, rejected, accepted, replay }),
      );
    } catch {
      writeFileSync(join(dir, `wake-${message.operation}.json`), JSON.stringify({ unavailable: true }));
    }
  };
}
const service = new WorkflowService(profileService);
const worker = {
  tenant,
  application,
  project,
  id: "workflow-worker",
  pin: profile,
  purpose,
  origin: { asserted: false },
  kind: "service",
};
// Acknowledgement fault after commit. The fixture supervisor can now restart
// the scheduler while the worker holds no plan or result.
if (config.mode === "server" && config.dropPreparation) {
  const request = service.request.bind(service);
  const lost = join(dir, "prepared-without-reply.json");
  service.request = async (...args) => {
    const reply = await request(...args);
    if (reply.status === 200 && reply.value?.packetId && !existsSync(lost)) {
      writeFileSync(lost, JSON.stringify(reply.value), { flag: "wx" });
      await new Promise((resolve) => setTimeout(resolve, 3000));
      return { status: 503, value: { code: "KS_UNAVAILABLE" } };
    }
    return reply;
  };
}

import { fileURLToPath } from "node:url";
async function candidateEnv() {
  if (!config.candidate) return {};
  if (application !== "ai-engineer" || binding !== "aiengineer-postgres") throw Error("CANDIDATE_BINDING");
  const target = { application, binding, installationId, tenants: [tenant] };
  const pin = componentPin;
  const save = (name, obj) => {
    const file = join(dir, name);
    writeFileSync(file, JSON.stringify(obj));
    return { file, digest: digestBytes(readFileSync(file)) };
  };
  const adapter = new URL("../packages/bindings/aiengineer-postgres/dist/index.js", import.meta.url);
  const route = {
    tenant,
    application,
    binding,
    installationId,
    database: pin.database,
    protocol: "ks.knowledge_operation.v2",
    adapter: { file: fileURLToPath(adapter), digest: digestBytes(readFileSync(adapter)) },
    profile: save("candidate-profile.json", { profile, application, binding, project, principal }),
    component: {
      name: `knowledge-verification-${pin.componentVersion}`,
      version: "knowledge-verification.v2",
      digest: pin.releaseDigest,
    },
    grants: [
      ["receipt.get", null],
      ["report.register", "research-report/v2"],
      ["report.register", "evidence-report-candidate/v1"],
      ["receipt.get", null, "mc-publisher"],
      ["knowledge.apply", "evidence-report-admission/v1", "mc-publisher"],
      ["knowledge.read", null, "independent-reader"],
    ].map(([operation, native, subject], index) => ({
      id: `case-${index}`,
      subject: subject ?? actor,
      issuer,
      kind: "mission_invocation",
      operation,
      purpose: operation,
      native,
      expiresAt: new Date(Date.now() + 900000).toISOString(),
    })),
  };
  save("candidate-schema.json", route.component);
  if (!existsSync(join(dir, "revoked.json"))) save("revoked.json", []);
  const policy = save("candidate-policy.json", { version: 1, revoked: "revoked.json", routes: [route] });
  return {
    KS_KNOWLEDGE_ISSUER: issuer,
    KS_KNOWLEDGE_AUDIENCE: audience,
    KS_KNOWLEDGE_JWKS_FILE: save("candidate-public.json", config.jwks).file,
    KS_KNOWLEDGE_BINDINGS_JSON: JSON.stringify([{ ...target, databaseUrlEnv: "KS_AIENG_DB_COMPONENT_DSN" }]),
    KS_KNOWLEDGE_ROUTE_FILE: policy.file,
    KS_KNOWLEDGE_ROUTE_DIGEST: policy.digest,
    KS_AIENG_DB_COMPONENT_DSN: config.registrar,
    AIENG_DB_RELEASE_CHECK: "enforce",
  };
}

let server;
if (config.mode === "server")
  server = await startExecutorServer({
    host: "127.0.0.1",
    port: config.port ?? 0,
    token: config.privateToken,
    env: { VERIFY_STORE_DIR: join(dir, "executor"), ...(await candidateEnv()) },
    workflowService: service,
  });
const emit = (value) => process.stdout.write(`${JSON.stringify(value)}\n`);
emit({ ready: true, url: server?.url, catalog, pin: service.pin, mode: config.mode });
let running = true;
async function work() {
  while (running) {
    if (active() && !existsSync(join(dir, "paused"))) await service.workOne(worker, active);
    await new Promise((r) => setTimeout(r, 100));
  }
}
const task = config.mode === "worker" ? work() : null;
await iterator.next();
running = false;
await task;
await server?.close();
await store.end();
await credentials.end();
lines.close();
process.stdin.destroy();
