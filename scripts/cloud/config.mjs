// The disposable profile admits a single installation and a single local issuer.
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, lstatSync, readFileSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { join, isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadKsDatabaseConfig } from "../../packages/host/dist/config.js";
import { parseJwks, RouteAuthority } from "../../packages/host/dist/knowledge-operation.js";
import { digestBytes, digestCanonical as hash } from "../../packages/knowledge-operation-protocol/dist/index.js";

export const application = "ai-engineer";
export const binding = "aiengineer-postgres";
export const release = "0.15.0";
export const schema = {
  name: "knowledge-verification-2.7.0",
  version: "knowledge-verification.v2",
  digest: "sha256:89d41a14a0a5a544039c5b566a406de506a5e8008f7c283cdf2272dc3f44c340",
};
export const pathDigest = "sha256:80ac32d50e6d3620087f41fcd92c81d4ff667a6466a9ca1c591cd02ea1801b75";
export const issuerPolicy = {
  issuer: "belllabs-mc",
  audience: "knowledge-ai-engineer",
  actor: "mc-worker",
  principal: "cloud-author",
  project: "cloud-quota",
  purpose: "quota",
  payer: "quota-test",
};
export const root = fileURLToPath(new URL("../../", import.meta.url));
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[47][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const read = (path) => JSON.parse(readFileSync(path, "utf8"));
export function stopRequested(dir, nonce) {
  const path = join(dir, "stop.json");
  if (!existsSync(path)) return false;
  try {
    const request = privateJson(path);
    return request.pid === process.pid && request.nonce === nonce;
  } catch {
    // Another process may still be writing this request.
    return false;
  }
}
export function requireCheck(condition, code) {
  if (!condition) throw new Refusal(code);
}
export class Refusal extends Error {}

export function save(path, value) {
  if (lstatSync(path, { throwIfNoEntry: false })) privateEntry(path, false);
  const temp = `${path}.${randomUUID()}`;
  writeFileSync(temp, JSON.stringify(value), { mode: 0o600, flag: "wx" });
  renameSync(temp, path);
}
function retained(path, initial) {
  if (!existsSync(path)) writeFileSync(path, JSON.stringify(initial), { mode: 0o600, flag: "wx" });
  return privateJson(path);
}
function pin(dir, name, value) {
  const path = join(dir, name);
  requireCheck(hash(retained(path, value)) === hash(value), "KS_BINDING_CHANGED");
  return { file: name, digest: digestBytes(Buffer.from(JSON.stringify(value))) };
}
export function checkRelease(report) {
  requireCheck(
    report?.release === release &&
      report.check === "enforce" &&
      report.state === "current" &&
      report.verdict === "ok" &&
      !report.warning,
    "KS_RELEASE_MISMATCH",
  );
}

export function validateConfig(task, issuer, database) {
  const allowed = [
    "KS_AIENG_DB_RUNTIME_DSN",
    "KS_AIENG_DB_COMPONENT_DSN",
    "pathDsn",
    "KS_AIENG_DB_URL",
    "KS_AIENG_DB_SECRET_KEY",
  ];
  requireCheck(
    Object.keys(database).every((name) => allowed.includes(name)),
    "KS_LOCAL_ONLY",
  );
  const { tenant, installationId, dbPort, ksPort, apiPort, storagePort, workspace } = task;
  requireCheck(uuid.test(tenant) && uuid.test(installationId) && tenant !== installationId, "KS_INSTALLATION");
  requireCheck(task.release === release, "KS_RELEASE_MISMATCH");
  requireCheck(task.nativeProfile === undefined || task.nativeProfile === "candidate", "KS_PROFILE");
  const ports = [dbPort, ksPort, apiPort, storagePort];
  requireCheck(
    ports.every((p) => Number.isInteger(p) && p >= 1024 && p <= 65535) && new Set(ports).size === ports.length,
    "KS_PORTS",
  );
  requireCheck(isAbsolute(workspace), "KS_WORKSPACE");
  const build = read(join(workspace, "manifest.json")).build;
  requireCheck(
    build.contract_version === release &&
      build.migration_head === "20261120120000" &&
      build.workspace_fingerprint === "sha256:05776aaa7d10c43050c5c5f68ceed462f4c0fe5966032e10f775cb877d4f5bed",
    "KS_WORKSPACE",
  );
  requireCheck(
    digestBytes(
      Buffer.from(readFileSync(join(root, "fixtures/knowledge-path/install.sql"), "utf8").replaceAll("\r\n", "\n")),
    ) === pathDigest,
    "KS_JOURNAL_PIN",
  );
  const { jwks, ...authority } = issuer;
  requireCheck(hash(authority) === hash(issuerPolicy), "KS_ISSUER_SCOPE");
  requireCheck(parseJwks(jwks).size === 1 && jwks.keys[0].kty === "OKP", "KS_ISSUER_KEY");
  const db = loadKsDatabaseConfig(database);
  requireCheck(!db.application && !db.projectRef && !db.adminDsn && db.releaseCheck === "enforce", "KS_LOCAL_ONLY");
  requireCheck(db.secretKey && db.url === `http://127.0.0.1:${storagePort}`, "KS_STORAGE");
  for (const [value, role] of [
    [db.runtimeDsn, "belllabs_runtime"],
    [db.componentDsn, "belllabs_component"],
    [database.pathDsn, "ks_path_login"],
  ]) {
    requireCheck(value, "KS_DATABASE_CREDENTIALS");
    const url = new URL(value);
    requireCheck(
      ["postgres:", "postgresql:"].includes(url.protocol) &&
        url.hostname === "127.0.0.1" &&
        url.port === String(dbPort) &&
        url.pathname === "/postgres" &&
        !url.search &&
        !url.hash &&
        url.username === role &&
        url.password,
      "KS_DATABASE_TARGET",
    );
  }
  return { db, pathDsn: database.pathDsn };
}
function privateEntry(path, directory) {
  const info = lstatSync(path);
  requireCheck(directory ? info.isDirectory() : info.isFile() && info.nlink === 1, "KS_STATE");
  if (process.platform !== "win32") {
    requireCheck(info.uid === process.getuid() && (info.mode & 0o077) === 0, "KS_STATE_PERMISSIONS");
  }
}
export function privateJson(path) {
  privateEntry(path, false);
  return read(path);
}
export function taskAt(state) {
  requireCheck(
    isAbsolute(state) && relative(state, realpathSync(state)) === "" && relative(state, root) !== "",
    "KS_STATE",
  );
  for (const path of [state, join(state, "ks"), join(state, "mc")]) privateEntry(path, true);
  const task = privateJson(join(state, "task.json"));
  requireCheck(
    task.format === 1 &&
      /^disposable-belllabs-[0-9a-f]{16}$/.test(task.project) &&
      resolve(task.state) === resolve(state) &&
      resolve(task.roots.ks) === resolve(root) &&
      resolve(task.workspace) === resolve(task.roots.db, "workspace"),
    "KS_TASK_MISMATCH",
  );
  return task;
}
export function inputs(state) {
  const dir = join(state, "ks");
  const task = taskAt(state);
  for (const name of ["custody", "artifacts"]) {
    const path = join(dir, name);
    if (lstatSync(path, { throwIfNoEntry: false })) privateEntry(path, true);
  }
  const issuer = privateJson(join(state, "mc", "issuer.json"));
  const credentials = validateConfig(task, issuer, privateJson(join(dir, "database.json")));
  return { ...credentials, dir, issuer, task };
}

export function readerIdentity(tenantId) {
  return {
    token: randomBytes(32).toString("hex"),
    actor: { id: randomUUID(), kind: "service", serviceIdentity: "retrieval_executor" },
    grants: [{ tenantId, scopes: ["knowledge.read"] }],
  };
}

export function localRoute({ task, dir, issuer }, catalog) {
  const { tenant, installationId } = task;
  const target = { application, binding, installationId };
  const policy = pin(dir, "profile.json", { ...target, tenant, issuer, catalog });
  const jwks = pin(dir, "public.json", issuer.jwks);
  const revoked = "revoked.json";
  retained(join(dir, revoked), []);
  // These credentials never authorize the path reader or the workflow route.
  const grants = [["knowledge.describe", null, issuer.actor]];
  if (task.nativeProfile === "candidate") {
    grants.push(
      ["receipt.get", null, issuer.actor],
      ["report.register", "evidence-report-candidate/v1", issuer.actor],
      ["receipt.get", null, "mc-publisher"],
      ["knowledge.apply", "evidence-report-admission/v1", "mc-publisher"],
      ["knowledge.read", null, "independent-reader"],
    );
  }
  const expiresAt = retained(join(dir, "expires.json"), new Date(Date.now() + 24 * 3600000).toISOString());
  const route = {
    tenant,
    ...target,
    database: "postgres",
    protocol: "ks.knowledge_operation.v2",
    adapter: {
      file: join(root, "packages/bindings/aiengineer-postgres/dist/index.js"),
      digest: "sha256:cc20752ee242ee38c63aff2f7942b1e9a43c3acacc9bd5e4631771a8ecc062b1",
    },
    component: schema,
    profile: policy,
    grants: grants.map(([operation, native, subject], index) => ({
      id: `cloud-${index}`,
      subject,
      issuer: issuer.issuer,
      kind: "mission_invocation",
      operation,
      purpose: operation,
      native,
      expiresAt,
    })),
  };
  const descriptor = pin(dir, "route.json", { version: 1, revoked, routes: [route] });
  const file = join(dir, descriptor.file);
  const active = () => {
    if (!Number.isFinite(Date.parse(expiresAt)) || Date.parse(expiresAt) <= Date.now()) return false;
    for (const name of [descriptor.file, jwks.file, policy.file, revoked]) privateEntry(join(dir, name), false);
    if (digestBytes(readFileSync(join(dir, jwks.file))) !== jwks.digest) return false;
    new RouteAuthority(file, descriptor.digest);
    return !read(join(dir, revoked)).includes("workflow");
  };
  requireCheck(active(), "KS_ROUTE_INACTIVE");
  return {
    active,
    env: {
      KS_KNOWLEDGE_ISSUER: issuer.issuer,
      KS_KNOWLEDGE_AUDIENCE: issuer.audience,
      KS_KNOWLEDGE_JWKS_FILE: join(dir, jwks.file),
      KS_KNOWLEDGE_BINDINGS_JSON: JSON.stringify([
        { ...target, tenants: [tenant], databaseUrlEnv: "KS_AIENG_DB_COMPONENT_DSN" },
      ]),
      KS_KNOWLEDGE_ROUTE_FILE: file,
      KS_KNOWLEDGE_ROUTE_DIGEST: descriptor.digest,
    },
  };
}
