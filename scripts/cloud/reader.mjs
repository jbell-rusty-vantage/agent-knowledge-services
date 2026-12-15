// Independent HTTP client. Only the status and read grants are available.
// It never opens the database, issuer key, storage credentials or producer files.
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { digestBytes, digestCanonical as hash } from "../../packages/knowledge-operation-protocol/dist/index.js";
import {
  application,
  binding,
  checkRelease,
  privateJson,
  release,
  requireCheck,
  save,
  schema,
  taskAt,
} from "./config.mjs";
import { editions } from "./quota.mjs";

export async function inspect(state, verify, phase) {
  const task = taskAt(state);
  const dir = join(state, "ks");
  const ready = privateJson(join(dir, "ready.json"));
  const { status, reader } = privateJson(join(dir, "access.json"));
  const { apiUrl, url, tenant } = ready;
  requireCheck(
    status &&
      reader &&
      status !== reader &&
      tenant === task.tenant &&
      ready.installationId === task.installationId &&
      ready.application === application &&
      ready.binding === binding &&
      ready.release === release &&
      task.release === release &&
      ready.check === "enforce" &&
      ready.pin === hash(ready.catalog) &&
      ready.profile === ready.catalog.profile &&
      ready.nativeProfile === task.nativeProfile &&
      hash(ready.schema) === hash(schema) &&
      Number.isInteger(task.apiPort) &&
      Number.isInteger(task.ksPort) &&
      apiUrl === `http://127.0.0.1:${task.apiPort}` &&
      url === `http://127.0.0.1:${task.ksPort}`,
    "KS_READY_MISMATCH",
  );
  async function call(endpoint, code, token, body, tenantId = tenant) {
    const reply = await fetch(endpoint, {
      method: body === undefined ? "GET" : "POST",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      headers: {
        "x-tenant-id": tenantId,
        "x-request-id": randomUUID(),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(body ? { "content-type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    requireCheck(reply.status === code, `KS_HTTP_${reply.status}_EXPECTED_${code}`);
    return reply.json();
  }
  phase("api");
  await call(`${apiUrl}/readiness`, 200);
  checkRelease((await call(`${apiUrl}/v1/system`, 200, status)).databaseRelease);
  phase("executor");
  await call(`${url}/health`, 200);
  const permitted = await call(`${url}/knowledge/operations`, 200, reader);
  requireCheck(
    permitted.pin === ready.profile &&
      permitted.operations.length === 1 &&
      permitted.operations[0].id === "retrieve.query",
    "KS_READER_SCOPE",
  );
  async function query(name, params) {
    const response = await call(`${url}/knowledge/db_read_intent`, 200, reader, { application, name, params });
    requireCheck(
      response.name === name && response.rows.length === 1 && response.counts.rows === 1,
      "KS_READBACK_ROWS",
    );
    return Object.fromEntries(response.columns.map((key, index) => [key, response.rows[0][index]]));
  }
  phase("quota");
  const earlier = await query("quota.history", { known: "2026-05-02" });
  const current = await query("quota.history", { known: "2026-05-04" });
  for (const [row, id, rpm] of [
    [earlier, "quota-apr", 60],
    [current, "quota-may", 120],
  ]) {
    const source = editions().find((s) => s.id === id);
    const bytes = Buffer.from(source.capture);
    requireCheck(
      row.edition === id &&
        row.text === source.quote &&
        row.text.includes(`${rpm} requests per minute`) &&
        row.ref === digestBytes(bytes) &&
        row.text === bytes.subarray(row.start, row.end).toString("utf8") &&
        row.capture &&
        row.verification,
      "KS_QUOTE_MISMATCH",
    );
  }
  requireCheck(
    earlier.capture !== current.capture && current.text.includes("Parallel agents share this pool."),
    "KS_SHARED_QUOTA",
  );
  if (!verify) return { ready: true, release, check: "enforce" };
  const allocation = await query("quota.allocation", { known: "2026-05-04", first: 60, second: 60 });
  requireCheck(
    allocation.capture === current.capture && allocation.capacity === 120 && allocation.remaining === 0,
    "KS_POOL",
  );
  phase("refusals");
  const doubled = await call(`${url}/knowledge/db_read_intent`, 403, reader, {
    application,
    name: "quota.allocation",
    params: { known: "2026-05-04", first: 120, second: 120 },
  });
  requireCheck(doubled.code === "SCOPE_DENIED" && doubled.reason === "shared_quota", "KS_DOUBLE_ALLOCATION");
  const wrongTenant = randomUUID();
  await call(`${apiUrl}/v1/system`, 401);
  await call(`${apiUrl}/v1/system`, 403, status, undefined, wrongTenant);
  await call(`${url}/knowledge/operations`, 403, reader, undefined, wrongTenant);
  await call(`${url}/knowledge/ingest_submit`, 403, reader, {});
  await call(`${url}/knowledge/db_read_intent`, 409, reader, {
    application,
    name: "quota.history",
    params: { known: "2026-05-04" },
    head: "stale",
  });
  await call(`${url}/knowledge-operation/v2/workflow`, 401, reader, {});
  await call(`${url}/knowledge-operation/v2/describe`, 401, reader);
  phase("receipt");
  const report = join(state, "mc", "verified.json");
  requireCheck(existsSync(report), "KS_MC_RECEIPT_REQUIRED");
  const { runId, answerDigest, operationId, receipt: mcReceipt, route, synthetic } = privateJson(report);
  requireCheck(synthetic === true && route === "free_only", "KS_SYNTHETIC_ONLY");
  const receipt = await query("quota.receipt", { run: runId });
  const recovered = await query("quota.receipt", { run: runId });
  requireCheck(
    hash(receipt) === hash(recovered) &&
      receipt.capture === current.capture &&
      receipt.operationId === operationId &&
      receipt.receipt === mcReceipt &&
      receipt.micros === 0 &&
      answerDigest === digestBytes(Buffer.from(current.text)) &&
      receipt.digest === answerDigest &&
      receipt.receipt === hash(["finish", receipt.operationId]),
    "KS_RECEIPT_MISMATCH",
  );
  const evidence = {
    release,
    runId,
    pin: ready.pin,
    profile: ready.profile,
    schema,
    earlier,
    current,
    receipt,
    allocation,
    refusals: 8,
    recovered: true,
  };
  save(join(dir, "verified.json"), evidence);
  return evidence;
}
