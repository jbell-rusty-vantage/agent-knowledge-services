// Host and independent worker for the section 23 acceptance walk. No supplier credentials.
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
const database = async (connectionString) => {
  if (new URL(connectionString).hostname !== "127.0.0.1") throw Error("LOOPBACK");
  const db = new ComponentDatabase({ connectionString });
  const installed = await bindInstallation(db, { application, binding, installationId, tenants: [tenant] });
  if (installed.database !== config.database || installed.componentVersion !== "2.7.0") throw Error("INSTALLATION");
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
let server;
if (config.mode === "server")
  server = await startExecutorServer({
    host: "127.0.0.1",
    port: config.port ?? 0,
    token: config.privateToken,
    env: { VERIFY_STORE_DIR: join(dir, "executor") },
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
