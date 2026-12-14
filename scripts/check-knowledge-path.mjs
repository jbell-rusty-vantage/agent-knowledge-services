// Called with ephemeral local connection settings on stdin by Design's mission_lab/path_lab.py.
import { timingControls } from "./placement-timing.mjs";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { ComponentDatabase, bindInstallation } from "../packages/bindings/aiengineer-postgres/src/index.ts";
import { claimStatements, knowledgeHead } from "../packages/bindings/aiengineer-postgres/src/claim-statement.ts";
import { digestBytes } from "../packages/knowledge-operation-protocol/src/index.ts";
import { CaptureRegistrar } from "../packages/knowledge-db/dist/index.js";
import { hash, pathRoutes, Investigation, PathJournal } from "../packages/knowledge-db/dist/path.js";
import { createLocalIdentityResolver } from "../packages/host/dist/config.js";
import { startExecutorServer } from "../apps/verification-executor/dist/index.js";

const config = JSON.parse(readFileSync(0, "utf8"));
// Only a disposable AI lab can opt in to the single-tenant signed-in search projection.
const tenant = config.searchProjection === true ? config.tenant : randomUUID();
if (config.searchProjection) {
  assert.equal(config.application, "ai-engineer");
  assert.equal(tenant, "00000000-0000-7000-8000-000000000001");
}
const { application, installationId, binding, digest, root } = config;
const ai = application === "ai-engineer";
for (const url of [config.dsn, config.registrar]) assert.equal(new URL(url).hostname, "127.0.0.1");
const records = JSON.parse(readFileSync("fixtures/domain-retrieval/sources.json", "utf8")).sources;
const source = records.find((s) => s.id === (ai ? "quota-may" : "label-v2"));
const project = randomUUID();
const purpose = "research-review";
const db = new ComponentDatabase({ connectionString: config.dsn });
const custody = new ComponentDatabase({ connectionString: config.registrar });
const installed = await bindInstallation(db, { application, binding, installationId, tenants: [tenant] });
assert.equal(installed.database, config.database);
assert.equal(installed.componentVersion, "2.7.0");
let selected;
let recheck;
if (Object.hasOwn(config, "selection")) {
  assert(config.searchProjection === true && config.readback && config.selection);
  const { selectedCapture } = await import("./selected-capture.mjs");
  const read = (selector) => selectedCapture(custody, { application, tenant, installationId }, source, selector);
  selected = await read(config.selection);
  for (const key of [
    "question",
    "run",
    "revision",
    "claimsRevision",
    "effectKey",
    "bodyDigest",
    "claimsDigest",
    "sourceDigest",
  ]) {
    await assert.rejects(read({ ...config.selection, [key]: randomUUID() }), { code: "ERR_ASSERTION" });
  }
  recheck = async () => assert.deepEqual(await read(config.selection), selected);
  console.log("selected capture", selected.question, selected.run, selected.revision);
}
const transaction = (work) =>
  db.transaction({ role: "knowledge_verification_reader", tenantId: tenant, statementTimeoutMs: 6000 }, work);
const files = join(root, "files");
mkdirSync(files, { recursive: true });
function put(bytes) {
  const digest = digestBytes(bytes);
  const file = join(files, digest.slice(7));
  if (!existsSync(file)) writeFileSync(file, bytes, { flag: "wx" });
  assert.equal(digestBytes(readFileSync(file)), digest);
  return digest;
}
const manifest = records
  .filter((s) => s.tenant === "A" && s.domain === application)
  .map((s) => ({
    id: s.id,
    url: `https://local.invalid/${s.id}`,
    ref: put(Buffer.from(s.capture)),
    edition: s.id,
    rights: "lab",
    mediaType: "text/markdown",
    losses: [],
    effectiveAt: `${s.effective}T00:00:00Z`,
    observedAt: `${s.learned}T12:00:00Z`,
  }));
const current = manifest.find((m) => m.id === source.id);
const catalog = ai ? JSON.parse(readFileSync(config.catalog, "utf8")).entries : [];
const enabled = ai ? ["evidence.claim", "acquisition.fetches_for_url"] : [];
const pin = hash({
  digest,
  installed,
  enabled,
  queries: catalog.filter((entry) => enabled.includes(entry.name)),
  policy: 1,
});
const modes = {
  producer: { kind: "model", model: "recorded", providerRunId: project, serviceIdentity: "inspection_agent" },
  person: { kind: "human" },
  worker: { kind: "service", serviceIdentity: "knowledge_worker" },
  reader: { kind: "service", serviceIdentity: "retrieval_executor" },
};
const revoked = new Set();
const identities = Object.fromEntries(
  Object.entries(modes).map(([name, mode]) => [
    name,
    {
      actor: { ...mode, id: randomUUID() },
      token: randomBytes(32).toString("hex"),
      grants: [
        {
          tenantId: tenant,
          scopes:
            name === "reader"
              ? ["knowledge.read"]
              : ["knowledge.read", "operation.submit", "decision.record", "publication.execute"],
        },
      ],
    },
  ]),
);
const grants = Object.entries(identities).map(([name, { actor }]) => ({
  actor,
  grant: {
    caller: { tenant, project, purpose, application, id: actor.id, kind: actor.kind, pin, origin: { asserted: false } },
    operations: Object.keys(pathRoutes),
    actions: name === "worker" ? ["intent.apply"] : [],
    active: () => !revoked.has(name),
  },
}));
const resolve = createLocalIdentityResolver(JSON.stringify(Object.values(identities)));
let rights = true,
  corrupt = false,
  judgmentCount = 0;
const proof = new Map();
const reads = {
  known: catalog.map((e) => e.name),
  enabled,
  async execute(sql, input) {
    const entry = catalog.find((e) => e.name === input.name && enabled.includes(e.name));
    assert(entry);
    assert(Object.keys(input.params).every((k) => entry.paramOrder.includes(k)));
    if (entry.name === "evidence.claim") assert.match(input.params.claim_id, /^[0-9a-f-]{36}$/);
    if (entry.name === "acquisition.fetches_for_url") assert(input.params.url);
    await sql.query(entry.name === "evidence.claim" ? "set local role app_reader" : "set local role ks_path_fetch");
    const rows = (
      await sql.query(
        entry.sql,
        entry.paramOrder.map((k) => (k === "limit" ? input.limit : input.params[k])),
      )
    ).rows;
    await sql.query("set local role ks_path_writer");
    return rows;
  },
};
const investigation = {
  files: {
    allows: (r, p) => rights && r === "lab" && p === purpose,
    get: async (ref) => (corrupt ? Buffer.from("bad") : readFileSync(join(files, ref.slice(7)))),
  },
  async authorizeCapture({ question, selection, index, ...data }, url) {
    const found = manifest.find((m) => m.url === url);
    assert(found);
    const { url: stored, id, ...expected } = found;
    assert.deepEqual(data, expected);
  },
  head: ai ? knowledgeHead : async () => "0",
  reads: ai
    ? [
        {
          name: "acquisition",
          query: "acquisition.fetches_for_url",
          fields: ["url"],
          purpose: "Check the named fetch ledger",
          execute: (db, subject) =>
            reads.execute(db, { name: "acquisition.fetches_for_url", params: { url: subject.url }, limit: 50 }),
        },
      ]
    : [
        {
          name: "edition",
          query: "prior.edition",
          fields: ["source"],
          purpose: "Find known editions",
          execute: async () => [],
        },
      ],
};
const runtime = {
  tenant,
  application,
  installationId,
  componentDigest: digest,
  pin,
  investigation,
  reads,
  transaction,
  judge: {
    id: randomUUID(),
    family: "fixture-B",
    revision: "exact-equality@1",
    producerFamily: () => "fixture-A",
    async evaluate(input) {
      judgmentCount++;
      return {
        support: input.quote === input.proposition,
        attribution: true,
        explanation: "Scripted equality control",
        costMicros: 0,
      };
    },
  },
  ...(ai
    ? {
        statements: claimStatements(investigation, async (_j, producer, anchor) => {
          const target = proof.get(hash(anchor));
          if (recheck && target?.producer === producer) await recheck();
          return target?.producer === producer ? target : undefined;
        }),
      }
    : {}),
};
const start = () =>
  startExecutorServer({
    port: 0,
    host: "127.0.0.1",
    env: { VERIFY_STORE_DIR: join(root, "executor") },
    pathService: { resolve, grants, runtime },
  });
let server = await start();
const key = () => randomUUID();
async function call(name, op, input, requestId = key(), expected = 200, override = {}) {
  const path = pathRoutes[op] ?? op;
  const r = await fetch(`${server.url}/knowledge/${path}`, {
    method: input === undefined ? "GET" : "POST",
    headers: {
      authorization: `Bearer ${identities[name].token}`,
      "x-tenant-id": tenant,
      "x-request-id": requestId,
      ...override,
    },
    body: JSON.stringify(input),
  });
  const result = await r.json();
  if (r.status !== expected) throw Error(JSON.stringify({ op, status: r.status, expected, result }).slice(0, 1200));
  return result;
}
async function register(record) {
  const bytes = Buffer.from(record.capture);
  const ref = { artifactId: randomUUID(), digest: put(bytes), mediaType: "text/markdown", byteLength: bytes.length };
  const url = manifest.find((m) => m.id === record.id).url;
  const registrar = new CaptureRegistrar({ db: custody, executorVersion: "lab-1.2.0" });
  return registrar.register(
    tenant,
    {
      executorCaptureId: record.id,
      requestedUrl: url,
      finalUrl: url,
      title: record.title,
      capturedAt: `${record.learned}T12:00:00Z`,
      captureMethod: "https_get_fixture",
      captureMethodVersion: "1",
      sourceKind: "web_page",
      sourceMediaType: "text/markdown",
      capture: ref,
      representation: { ...ref, text: record.capture },
      custody: "local",
    },
    { title: record.title, version: record.id, documentType: "official_docs_page", quotes: [record.quote] },
  );
}
try {
  const offered = async (name) => (await call(name, "operations")).operations.map((x) => x.id);
  assert(!(await offered("producer")).includes("ingest.approve"));
  assert(!(await offered("reader")).includes("ingest.submit"));
  await call("reader", "operations", undefined, key(), 403, { "x-tenant-id": randomUUID() });
  await call("reader", "operations", undefined, key(), 401, { authorization: "Bearer unknown" });
  await call("producer", "chain_write", {}, key(), 404);
  const input = { application, subject: { url: current.url } };
  const id = key();
  runtime.transaction = async () => {
    throw Object.assign(new Error("unrelated failure"), { code: "INVALID_CONTRACT", reason: "anchor" });
  };
  assert.deepEqual(await call("producer", "retrieve.preflight", input, key(), 503), {
    code: "CAPABILITY_UNAVAILABLE",
    reason: "transaction",
  });
  runtime.transaction = transaction;
  await call("reader", "ingest.submit", {}, key(), 403);
  const initial = await call("producer", "retrieve.preflight", input, id);
  console.log("before", initial.head, initial.encounterWatermark);
  const registration = ai ? await register(source) : null;
  if (ai) console.log("registration", registration.anchors[0].status, registration.replayed);
  const scenario = ai ? ["quota-may", "blog", "batch"] : ["label-v2", "listing", "variant"];
  const question = selected?.question ?? key();
  const matches = scenario.map((id) => manifest.find((m) => m.id === id));
  const search = {
    question,
    observedAt: "2026-05-03T10:00:00Z",
    query: source.subject,
    results: matches.map((m) => ({ url: m.url, title: m.id })),
  };
  const discoveryKey = key();
  let external;
  if (config.toolReplay && ai) {
    const { importLeads } = await import("./tool-replay.mjs");
    external = importLeads(search.results, search.query, put, discoveryKey);
    search.results = external.leads.map((row) => ({ url: row.finalUrl, title: row.title }));
  }
  const discovery = await call("producer", "discover.import", search, discoveryKey);
  const { encounterId: searchId } = discovery;
  const selectionRequest = {
    question,
    observedAt: "2026-05-03T11:00:00Z",
    search: searchId,
    choices: [
      { index: 0, action: "select", reason: "edition and subject match" },
      { index: 1, action: "contrary", reason: "alternate interpretation needs scope review" },
      { index: 2, action: "reject", reason: "different subject" },
    ],
  };
  const { encounterId: selection } = await call("producer", "discover.select", selectionRequest);
  const captureInput = (index) => {
    const { url, id, ...item } = matches[index];
    return { ...item, question, selection, index };
  };
  await call("producer", "inspect.capture_source", captureInput(2), key(), 403);
  const captureKey = key();
  const captures = await Promise.all(
    Array.from({ length: 4 }, () => call("producer", "inspect.capture_source", captureInput(0), captureKey)),
  );
  assert(captures.every((c) => c.encounterId === captures[0].encounterId));
  const capture = captures[0].encounterId;
  const contrary = await call("producer", "inspect.capture_source", captureInput(1));
  await server.close();
  server = await start();
  assert.deepEqual(await call("producer", "inspect.capture_source", captureInput(0), captureKey), captures[0]);
  if (config.toolReplay) {
    assert.deepEqual(await call("producer", "discover.import", search, discoveryKey), discovery);
    await call("producer", "discover.import", { ...search, query: "changed" }, discoveryKey, 409);
    const { fallback } = await import("./tool-replay.mjs");
    const trace = {
      application,
      tenant,
      project,
      binding,
      installationId,
      question,
      origin: "simulated",
      admitted: false,
      discoveryKey,
      searchId,
      selection,
      choices: selectionRequest.choices,
      sourceId: source.ref,
      edition: source.id,
      observedAt: current.observedAt,
      effectiveAt: current.effectiveAt,
      rights: current.rights,
      losses: current.losses,
      capture: captures[0],
      contrary,
      external: external ?? null,
      local: await fallback(),
    };
    assert.equal(trace.capture.digest, current.ref);
    writeFileSync(join(root, `${project}-tools.json`), JSON.stringify(trace, null, 2), { flag: "wx" });
    console.log("tool trace", project, hash(trace));
  }
  assert.deepEqual(await call("producer", "retrieve.preflight", input, id), initial);
  await call("producer", "retrieve.preflight", { ...input, head: "0" }, id, 409);
  await call(
    "producer",
    "retrieve.preflight",
    { ...input, encounterWatermark: initial.encounterWatermark },
    key(),
    409,
  );
  const seen = await call("producer", "retrieve.preflight", input);
  assert.equal(seen.head, initial.head);
  assert.notEqual(seen.encounterWatermark, initial.encounterWatermark);
  assert.equal(seen.reads.find((r) => r.name === "encounters").rows.length, 1);
  const span = (record, id) => {
    const start = Buffer.from(record.capture).indexOf(record.quote);
    return {
      capture: id,
      digest: digestBytes(Buffer.from(record.capture)),
      start,
      end: start + Buffer.byteLength(record.quote),
    };
  };
  const exact = {
    question,
    span: span(source, capture),
    version: source.id,
    metrics: [ai ? "120" : "100"],
    quote: source.quote,
  };
  await call("producer", "verify.exact", { ...exact, span: { ...exact.span, capture: searchId } }, key(), 404);
  const wrong = await call("producer", "verify.exact", { ...exact, version: "unrelated" });
  assert(!wrong.ok);
  const judgment = (verificationId) => ({ question, verificationId, proposition: source.quote, role: "support" });
  await call("producer", "evaluate.judge", judgment(wrong.verificationId), key(), 409);
  const objection = records.find((r) => r.id === scenario[1]);
  const challenge = await call("producer", "verify.exact", {
    question,
    span: span(objection, contrary.encounterId),
    version: objection.id,
    metrics: [],
    quote: objection.quote,
  });
  assert(challenge.ok && challenge.contrary);
  await call("producer", "evaluate.judge", judgment(challenge.verificationId), key(), 409);
  assert.equal(judgmentCount, 0);
  const valid = await call("producer", "verify.exact", exact);
  assert(valid.ok && !valid.contrary);
  const determination = await call("producer", "evaluate.judge", judgment(valid.verificationId));
  assert(determination.support && !determination.sameFamily);
  assert.deepEqual(await call("producer", "evaluate.judge", judgment(valid.verificationId)), determination);
  assert.equal(judgmentCount, 1);
  const represent = (data, requestId = key()) =>
    transaction(async (sql) => {
      await sql.query("set local role ks_path_writer");
      await sql.query("select set_config('ks.project',$1,true)", [project]);
      const journal = new PathJournal(sql, grants[0].grant.caller, requestId);
      await journal.lock();
      return new Investigation(journal, investigation).represent(data);
    });
  const context = {
    question,
    kind: "contextualized",
    ref: put(Buffer.from(`${source.title} — ${source.quote}`)),
    procedure: hash("prefix@1"),
    spans: [exact.span],
    losses: [],
  };
  const contextKey = key();
  const prefix = await represent(context, contextKey);
  assert.deepEqual(await represent(context, contextKey), prefix);
  await assert.rejects(represent({ ...context, ref: put(Buffer.from("changed")) }, contextKey), /idempotency/);
  const summary = {
    ...context,
    kind: "authored",
    ref: put(Buffer.from(`${source.authored} Contrary lead: ${objection.quote}`)),
    procedure: hash("authored@1"),
  };
  await assert.rejects(represent(summary), /summary_support/);
  const authored = await represent({ ...summary, spans: [exact.span, span(objection, contrary.encounterId)] });
  assert.notEqual(authored.manifest, prefix.manifest);
  const previousFamily = runtime.judge.family;
  runtime.judge.family = "fixture-A";
  const same = await call("producer", "evaluate.judge", { ...judgment(valid.verificationId), role: "second" });
  assert(same.sameFamily);
  runtime.judge.family = previousFamily;
  const previousJudge = runtime.judge.id;
  runtime.judge.id = identities.producer.actor.id;
  await call("producer", "evaluate.judge", { ...judgment(valid.verificationId), role: "self" }, key(), 403);
  runtime.judge.id = previousJudge;
  await call("producer", "evaluate.judge", { ...judgment(valid.verificationId), proposition: "changed" }, key(), 409);
  assert(!(await call("producer", "verify.exact", { ...exact, metrics: [ai ? "12" : "10"] })).ok);

  corrupt = true;
  await call("producer", "inspect.capture_source", captureInput(0), captureKey, 409);
  corrupt = false;
  rights = false;
  await call("producer", "inspect.capture_source", captureInput(0), captureKey, 403);
  rights = true;
  revoked.add("producer");
  await call("producer", "retrieve.preflight", input, id, 403);
  revoked.clear();
  console.log("evidence", application, seen.head, seen.encounterWatermark, "judgments", judgmentCount);
  if (ai) {
    const anchor = registration.anchors[0].anchor;
    assert(anchor);
    const revision = selected?.revision ?? key();
    proof.set(hash(anchor), {
      producer: identities.producer.actor.id,
      verificationId: valid.verificationId,
      question,
      judgmentId: determination.judgmentId,
      captureDigest: current.ref,
      statement: source.quote,
      revision,
      contentType: "ai-claim",
    });
    const literal = (s) => `'${s.replaceAll("'", "''")}'`;
    const statement = `SELECT api.record_claim('${project}', 'assertion', ${literal(source.quote)}, ${literal(JSON.stringify([anchor]))}::jsonb)`;
    const submit = {
      application,
      language: "sql",
      statement,
      slicer: "governed-claims",
      serves: { contentType: "ai-claim", outputRevision: revision },
      idempotencyKey: key(),
    };
    if (config.readback) {
      assert.equal(config.searchProjection, true);
      runtime.statements.readback = {
        version: "placement-readback@1",
        policy: hash(config.readback),
        source: exact.span,
        questions: config.readback.questions,
      };
    }
    const timing = await timingControls({
      call,
      caller: grants[0].grant.caller,
      head: seen.head,
      anchor,
      submit,
      statement,
      source,
      literal,
    });
    console.log("placement preview", timing.digest);
    const receiptCount = () =>
      transaction(async (db) => {
        await db.query("set local role ks_path_writer");
        await db.query("select set_config('ks.project',$1,true)", [project]);
        return Number(
          (
            await db.query(
              "select count(*) as n from ks_path.event where operation='ingest.apply' and data->>'committed'='true'",
            )
          ).rows[0].n,
        );
      });
    const refused = await call("producer", "ingest.submit", {
      ...submit,
      statement: "DELETE FROM verification.use_admission",
      idempotencyKey: key(),
    });
    assert.equal(refused.intent.state, "refused");
    await call("producer", "ingest.preview", { intentId: refused.intent.intentId }, key(), 409);
    const { serves: _, ...bare } = submit;
    const personal = await call("person", "ingest.submit", { ...bare, idempotencyKey: key() });
    const personalId = personal.intent.intentId;
    const blocked = await call("person", "ingest.preview", { intentId: personalId });
    assert(blocked.rowChecks.some((row) => !row.outcome));
    await call(
      "person",
      "ingest.approve",
      { intentId: personalId, changeSetHash: blocked.changeSet.hash, idempotencyKey: key() },
      key(),
      403,
    );
    const badRevision = await call("producer", "ingest.submit", {
      ...submit,
      serves: { ...submit.serves, outputRevision: key() },
      idempotencyKey: key(),
    });
    const no = await call("producer", "ingest.preview", { intentId: badRevision.intent.intentId });
    assert.equal(no.postconditions[0].ok, false);
    await call(
      "person",
      "ingest.approve",
      { intentId: badRevision.intent.intentId, changeSetHash: no.changeSet.hash, idempotencyKey: key() },
      key(),
      409,
    );

    const proposed = await call("producer", "ingest.submit", submit);
    assert.equal(proposed.intent.state, "submitted");
    assert.deepEqual(await call("producer", "ingest.submit", submit), proposed);
    assert.equal(
      (await call("producer", "ingest.submit", { ...submit, statement: `${statement} ` }, key(), 409)).reason,
      "idempotency",
    );
    const intentId = proposed.intent.intentId;
    const preview = await call("producer", "ingest.preview", { intentId, expectedHead: seen.head });
    console.log(
      "preview",
      preview.changeSet.counts,
      preview.rowChecks.map((r) => [r.rule, r.outcome]),
    );
    assert(preview.rowChecks.every((r) => r.outcome));
    assert.equal(await receiptCount(), 0);
    const approve = { intentId, changeSetHash: preview.changeSet.hash, idempotencyKey: key() };
    await call("producer", "ingest.approve", approve, key(), 403);
    await call("person", "ingest.approve", { ...approve, changeSetHash: hash("obsolete") }, key(), 409);
    if (config.readback) {
      const plan = runtime.statements.readback;
      runtime.statements.readback = { ...plan, policy: hash("other") };
      await call("person", "ingest.approve", { ...approve, idempotencyKey: key() }, key(), 403);
      runtime.statements.readback = plan;
    }
    const accepted = await call("person", "ingest.approve", approve);
    assert.equal(accepted.approvedBy.id, identities.person.actor.id);
    const second = await call("producer", "ingest.preview", { intentId });
    assert.deepEqual(second, preview);
    const apply = { intentId, idempotencyKey: key() };
    assert.equal((await call("worker", "ingest.apply", apply, key(), 409)).reason, "not_approved");
    await call("person", "ingest.approve", { ...approve, idempotencyKey: key() });
    await call("producer", "ingest.apply", apply, key(), 403);
    await call("worker", "ingest.apply", { ...apply, expectedHead: "unavailable" }, key(), 409);
    const native = (work) => custody.transaction({ tenantId: tenant, role: "executor_service" }, work);
    const countClaims = async () =>
      Number(
        (await native((db) => db.query("select count(*) from evidence.claim where tenant_id=$1", [tenant]))).rows[0]
          .count,
      );
    assert.equal(await countClaims(), 0);
    await native(async (db) => {
      await db.query("select temporal.begin_batch($1)", [Number(seen.head)]);
      await db.query("select temporal.commit_batch($1,$2,$3)", [
        registration.receipt.receipt_id,
        key(),
        current.ref.slice(7),
      ]);
    });
    assert.equal((await call("worker", "ingest.apply", apply, key(), 409)).reason, "changed_since_preview");
    assert.equal(await countClaims(), 0);
    assert.equal(
      (await call("worker", "ingest.apply", { ...apply, idempotencyKey: key() }, key(), 409)).reason,
      "not_approved",
    );
    assert.equal(
      (await call("person", "ingest.approve", { ...approve, idempotencyKey: key() }, key(), 409)).reason,
      "stale_preview",
    );
    const updated = await call("producer", "ingest.preview", { intentId });
    assert.notEqual(updated.changeSet.hash, preview.changeSet.hash);
    assert.notEqual(updated.changeSet.head, preview.changeSet.head);
    assert.deepEqual(await call("producer", "retrieve.preflight", input, id), initial);
    const latest = await call("producer", "retrieve.preflight", input);
    assert.equal(latest.head, updated.changeSet.head);
    assert.equal(latest.encounterWatermark, seen.encounterWatermark);
    await call("person", "ingest.approve", {
      ...approve,
      changeSetHash: updated.changeSet.hash,
      idempotencyKey: key(),
    });
    apply.idempotencyKey = key();
    if (config.readback) {
      const plan = runtime.statements.readback;
      delete runtime.statements.readback;
      await call("worker", "ingest.apply", { ...apply, idempotencyKey: key() }, key(), 403);
      assert.equal(await countClaims(), 0);
      runtime.statements.readback = plan;
    }
    let grantTrial;
    if (config.grantTrial === true) {
      const { exerciseGrantChange } = await import("./placement-grant.mjs");
      const options = { apply, call, countClaims, key, native, pin, receiptCount, revoked, runtime, tenant };
      const changed = await exerciseGrantChange({ ...options, boundary: "binding", otherPin: hash("other") });
      const trial = await exerciseGrantChange(options);
      await server.close();
      server = await start();
      const restart = await call("worker", "ingest.apply", apply, key(), 403);
      assert(!Object.hasOwn(restart, "receipt"));
      assert.equal(await countClaims(), 0);
      assert.equal(await receiptCount(), 0);
      grantTrial = { changed, trial, restart };
      writeFileSync(join(root, `${project}-revoked.json`), JSON.stringify(grantTrial, null, 2), { flag: "wx" });
      revoked.delete("worker");
    }
    const effect = await call("worker", "ingest.apply", apply);
    assert.equal(await countClaims(), 1);
    await server.close();
    server = await start();
    if (grantTrial) {
      const { checkBlockedReplay } = await import("./placement-grant.mjs");
      grantTrial.replay = await checkBlockedReplay({ apply, call, countClaims, key, receiptCount, revoked, effect });
    }
    const recovered = await call("worker", "ingest.apply", apply);
    assert.deepEqual(recovered, effect);
    assert.deepEqual(await call("worker", "ingest.apply", { ...apply, idempotencyKey: key() }), effect);
    assert.deepEqual(await call("reader", "ingest.receipt", { receiptId: effect.receipt.receiptId }), effect);
    assert.equal(await receiptCount(), 1);
    assert.equal(effect.receipt.outputRevision, revision);
    const claimId = (await native((db) => db.query("select id from evidence.claim where tenant_id=$1", [tenant])))
      .rows[0].id;
    const query = { application, name: "evidence.claim", params: { claim_id: claimId }, head: effect.receipt.head };
    const found = await call("reader", "retrieve.query", query);
    assert.equal(found.rows.length, 1);
    assert.equal(found.rows[0][found.columns.indexOf("statement")], source.quote);
    assert.equal(found.rows[0][found.columns.indexOf("status")], "proposed");
    await call("reader", "retrieve.query", { ...query, head: initial.head }, key(), 409);
    await call("reader", "retrieve.query", { ...query, name: "evidence.claim_triage" }, key(), 409);
    await call("reader", "retrieve.query", { ...query, name: "unknown" }, key(), 409);
    assert.equal(await countClaims(), 1);
    const bundle = {
      tenant,
      project,
      application,
      installed,
      pin,
      timing,
      claimId,
      query,
      head: found.head,
      receipt: effect.receipt,
      revision,
      ...(selected ? { selected } : {}),
      proof: determination,
      source: { id: source.id, locator: exact.span },
      contrary: { id: objection.id, locator: span(objection, contrary.encounterId) },
      readbackFailures: 0,
      ...(grantTrial ? { grantTrial } : {}),
      context: prefix,
      authored,
    };
    writeFileSync(join(root, `${project}-placement.json`), JSON.stringify(bundle, null, 2), { flag: "wx" });
    console.log("frozen placement", project, hash(bundle));
    console.log("fresh reader proposed", claimId, found.head);
    console.log("committed", effect.receipt);
  }
} finally {
  await server.close();
  await db.end();
  await custody.end();
}
