// Persist the existing selection and independent census by revision. The evaluator is outside the fresh reader.
import assert from "node:assert/strict";
import { randomUUID as uuid, randomBytes } from "node:crypto";
import { join } from "node:path";
import { readFileSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { ComponentDatabase, bindInstallation } from "../packages/bindings/aiengineer-postgres/src/index.ts";
import { Lineage, PathJournal, hash, stop } from "../packages/knowledge-db/dist/path.js";
import { digestBytes } from "../packages/knowledge-operation-protocol/dist/index.js";
import { createLocalIdentityResolver } from "../packages/host/dist/config.js";
import { startExecutorServer } from "../apps/verification-executor/dist/index.js";
import { inspect, freeze } from "./evidence-companion.mjs";
import { investigate, sources, cases } from "./evidence-selection.mjs";
import { buildStore, runQuery, profiles } from "./domain-store.mjs";

const config = JSON.parse(readFileSync(0, "utf8"));
assert.equal(new URL(config.dsn).hostname, "127.0.0.1");
const { application, tenant, binding, installationId, root } = config;
const db = new ComponentDatabase({ connectionString: config.dsn });
const installed = await bindInstallation(db, { application, binding, installationId, tenants: [tenant] });
assert.equal(installed.componentVersion, "2.7.0");
const ai = application === "ai-engineer";
const project = config.project;
const purpose = "research-review";
const base = join(root, project);
mkdirSync(base, { recursive: true });
const output = join(base, `read-${uuid()}`);
mkdirSync(output);
const save = (file, value) =>
  writeFileSync(join(output, `${file}.json`), JSON.stringify(value, null, 2), { flag: "wx" });
const pin = hash({
  installed,
  purpose,
  application,
  domainAlias: "A",
  tenant,
  component: config.digest,
  method: "restricted-review@1",
});
const transaction = (work) =>
  db.transaction({ tenantId: tenant, role: "knowledge_verification_reader", statementTimeoutMs: 10000 }, work);
const identity = (id, kind = "service") => ({
  id,
  kind,
  purpose,
  application,
  tenant,
  project,
  pin,
  origin: { asserted: false },
});
const writer = identity(project);
const person = identity(installationId, "human");
const auth = { race: null, revoked: false, missing: false, changed: false };
const files = join(root, "files");
mkdirSync(files, { recursive: true });
const filename = (digest) => {
  assert.match(digest, /^sha256:[a-f0-9]{64}$/);
  return join(files, digest.slice(7));
};
const get = (digest) => readFileSync(filename(digest));
function put(data) {
  const ref = digestBytes(data),
    p = filename(ref);
  if (!existsSync(p)) {
    if (persisted.length === 4) throw Error("LOST_CUSTODY");
    writeFileSync(p, data, { flag: "wx" });
  }
  assert.equal(digestBytes(get(ref)), ref);
  return ref;
}
const persisted = await transaction(async (sql) => {
  await sql.query("set local role ks_path_writer");
  await sql.query("select set_config('ks.project',$1,true)", [project]);
  return (
    await sql.query(
      "select subject,data from ks_path.event where tenant=$1 and project=$2 and operation='lineage.bundle' order by seq",
      [tenant, project],
    )
  ).rows;
});
const scope = { tenant: "A", binding: application };
const placement = ai ? JSON.parse(readFileSync(join(root, `${project}-placement.json`), "utf8")) : null;
const { earlier, current } = await investigate(application);
assert.deepEqual(current.scope, scope);
const source = ai ? "quota-may" : "label-v2";
const oldSource = ai ? "quota-apr" : "label-v1";
const challenge = ai ? "blog" : "listing";
const editions = new Map();
function prepare(selection, form, id, kind, dependsOn) {
  const bundle = freeze(selection, form, id);
  const census = inspect(selection, bundle, scope, sources);
  assert.equal(census.status, "restricted");
  for (const c of selection.captures) {
    const d = sources.find((v) => v.id === c.fragment.id && v.domain === application && v.tenant === scope.tenant);
    assert(d.published && !d.revoked);
    assert.equal(put(Buffer.from(d.capture)), c.fragment.capture.digest);
  }
  const entry = {
    id,
    kind,
    manifest: bundle.envelope.bundle,
    body: put(Buffer.from(bundle.text)),
    selection: bundle.manifest.selection,
    dependsOn,
    uses: bundle.manifest.uses.map((use, i) => {
      const a = bundle.ledger.entries[i].assertion;
      const f = selection.findings.find((f) => f.assertion.id === a.id);
      return {
        id: use.occurrence.id,
        anchor: hash(use.anchor),
        assertion: a.id,
        assertionDigest: a.digest,
        support: use.support.digest,
        judgment: use.judgment,
        sources: f.links.map((link) => {
          const c = selection.captures.find((v) => v.fragment.id === link.ref.id);
          const { start, end } = JSON.parse(c.fragment.selector.value);
          return {
            fragment: link.ref.id,
            fragmentDigest: link.ref.digest,
            capture: c.fragment.capture.digest,
            start,
            end,
            quoteDigest: c.fragment.selectedDigest,
            relation: f.support.contrary.some((v) => v.digest === link.ref.digest) ? "contrary" : "support",
            rights: "fixture",
            effective: c.effective,
            known: c.learned,
          };
        }),
      };
    }),
  };
  const ref = put(Buffer.from(JSON.stringify({ selection, bundle })));
  editions.set(id, { entry, ref, census });
  return entry;
}
const past = prepare(earlier, "text", "answer/1", "report", []);
const lesson = prepare(earlier, "structured", "lesson/1", "lesson", [past.id]);
const text = prepare(current, "text", "answer/2", "report", []);
const structured = prepare(current, "structured", "comparison/2", "report", []);
const superseded = past.uses[0].sources[0].fragmentDigest;
const main = text.uses.flatMap((u) => u.sources).find((s) => s.fragment === source);
const archive = new Map(persisted.map((row) => [row.subject, row.data]));
function retrieve(entry) {
  const expected = archive.get(entry.id);
  if (!expected || hash(entry) !== hash(expected.entry)) stop("INCOMPLETE_EVIDENCE", "revision");
  const raw = get(expected.ref);
  if (digestBytes(raw) !== expected.ref) stop("INCOMPLETE_EVIDENCE", "custody");
  const { selection, bundle } = JSON.parse(raw.toString("utf8"));
  if (hash(inspect(selection, bundle, scope, sources)) !== hash(expected.census)) stop("INCOMPLETE_EVIDENCE", "census");
  return { selection, bundle };
}
function lineage(sql, caller, requestId) {
  const journal = new PathJournal(sql, caller, requestId);
  return new Lineage(journal, {
    permits: (action, id) =>
      !(auth.race?.closed && auth.race.action === action && id === past.id) &&
      !auth.revoked &&
      (action === "record" ? caller.id === writer.id : action === "correct" ? caller.id === person.id : true),
    permitsSource: (span) =>
      !auth.revoked &&
      span.rights === "fixture" &&
      !(auth.race?.closed && auth.race.action === "source" && span.fragmentDigest === superseded),
    async verify(entry) {
      const expected = editions.get(entry.id);
      if (!expected || hash(expected.entry) !== hash(entry)) stop("INCOMPLETE_EVIDENCE", "revision");
      const { selection, bundle } = JSON.parse(get(expected.ref).toString("utf8"));
      return hash(inspect(selection, bundle, scope, sources)) === hash(expected.census);
    },
    async acceptsReplacement(fragment, next) {
      return (
        fragment === superseded &&
        next.id === text.id &&
        next.uses.some((u) => u.sources.some((s) => s.fragment === source && s.relation === "support"))
      );
    },
    async bytes(span) {
      if (auth.revoked || span.rights !== "fixture") stop("SCOPE_DENIED", "source");
      if (auth.missing && span.fragment === source) stop("INCOMPLETE_EVIDENCE", "partner");
      if (auth.race && ++auth.race.count === auth.race.last) auth.race.closed = true;
      return auth.changed && span.fragment === source ? Buffer.from("wrong bytes") : get(span.capture);
    },
  });
}
function session(caller, requestId, work) {
  return transaction(async (sql) => {
    await sql.query("set local role ks_path_writer");
    await sql.query("select set_config('ks.project',$1,true)", [project]);
    const api = lineage(sql, caller, requestId);
    return work(api, sql);
  });
}
const index = (entry) =>
  session(writer, `record/${entry.id}`, async (api, sql) => {
    const result = await api.record(entry);
    const j = new PathJournal(sql, writer, `bundle/${entry.id}`);
    const payload = editions.get(entry.id);
    const observed = await j.once("lineage.bundle", payload, async (id) => ({
      subject: entry.id,
      data: payload,
      reply: { id, checksum: hash(payload) },
    }));
    assert.equal(observed.checksum, hash(payload));
    return result;
  });
const review = () => session(person, "correction/1", (api) => api.correct(superseded, text.id));
const { bindings } = JSON.parse(readFileSync("fixtures/domain-retrieval/comparison.json", "utf8"));
function visibleDocs(entry, question, corpus) {
  // Restrict before indexing. Invisible documents must not affect scores, rank,
  // graph traversal, packet digest or the choice to abstain.
  const visible = new Set(entry.uses.flatMap((u) => u.sources.map((s) => s.fragment)));
  const docs = corpus.filter(
    (d) =>
      visible.has(d.id) &&
      d.tenant === question.tenant &&
      d.domain === question.domain &&
      d.partition === question.partition &&
      d.learned <= question.known &&
      d.effective <= question.at,
  );
  const ids = new Set(docs.map((d) => d.id));
  for (const doc of docs) {
    const pins = entry.uses.flatMap((u) => u.sources.filter((s) => s.fragment === doc.id));
    if (
      pins.some(
        (s) =>
          s.capture !== digestBytes(Buffer.from(doc.capture)) ||
          s.known !== doc.learned ||
          s.effective !== doc.effective,
      )
    )
      stop("INCOMPLETE_EVIDENCE", "rank_input");
  }
  return docs.map((d) => ({ ...d, links: (d.links ?? []).filter(([, target]) => ids.has(target)) }));
}
const questions = cases.filter((q) => q.domain === application && q.tenant === "A");
const routes = ["review.bundle", "review.source", "review.impact", "review.find"];
function reads(caller) {
  return {
    known: routes,
    enabled: routes,
    async execute(sql, { name, params }) {
      const history = params.history === true;
      const api = lineage(sql, caller, uuid());
      if (name === "review.impact") return (await api.affected(params.fragment)).map((revision) => ({ revision }));
      if (name === "review.source") {
        const opened = await api.open(params.revision, params.use, params.fragment, history);
        const encoded = Buffer.from(opened.bytes).toString("base64");
        return encoded.match(/.{1,1600}/g).map((bytes, page) => ({ bytes, page }));
      }
      if (name === "review.bundle") {
        const { entry, held } = await api.read(params.revision, history);
        const { selection, bundle } = retrieve(entry);
        return entry.uses.flatMap((u, i) => {
          const finding = selection.findings.find((f) => f.assertion.id === u.assertion);
          return u.sources.map((s) => ({
            revision: entry.id,
            form: bundle.manifest.form,
            held,
            body: entry.body,
            manifest: entry.manifest,
            use: u.id,
            anchor: JSON.stringify(bundle.manifest.uses[i].anchor),
            assertion: u.assertion,
            assertionDigest: u.assertionDigest,
            statement: finding.assertion.proposition,
            judgment: u.judgment,
            basis: finding.judgment.basis,
            support: u.support,
            gap: selection.open.text,
            ...s,
          }));
        });
      }
      if (name !== "review.find") stop("QUERY_UNKNOWN", "route");
      const q = questions.find((q) => q.id === params.id);
      const channel = profiles.find((p) => p.name === params.channel);
      if (!q || !channel) stop("SCOPE_DENIED", "question");
      const { entry } = await api.read(params.revision, history);
      const docs = visibleDocs(entry, q, sources);
      if (!docs.length) return [];
      const store = await buildStore(docs, { [application]: bindings[application] });
      const result = await runQuery(store, docs, q, channel, params.derived ? ["raw", "context", "authored"] : ["raw"]);
      if (result.unsupported) stop("QUERY_NOT_ALLOWED", "channel");
      await api.read(params.revision, history);
      return result.packet.ranked.map((h) => ({
        source: h.source,
        rank: h.rank,
        variant: h.projection,
        packet: result.digest,
        at: q.at,
        known: q.known,
        channel: channel.name,
        locator: h.quoteDigest,
      }));
    },
  };
}
async function fresh(requests) {
  const actor = { id: uuid(), kind: "service", serviceIdentity: "retrieval_executor" };
  const token = randomBytes(32).toString("hex");
  const caller = identity(actor.id);
  const resolve = createLocalIdentityResolver(
    JSON.stringify([{ actor, token, grants: [{ tenantId: tenant, scopes: ["knowledge.read"] }] }]),
  );
  const grants = [{ actor, grant: { caller, operations: ["retrieve.query"], actions: [], active: () => true } }];
  const runtime = {
    tenant,
    application,
    installationId,
    componentDigest: config.digest,
    pin,
    reads: reads(caller),
    transaction,
    investigation: {
      head: async () => `review-${project}`,
      reads: [],
      files: { allows: () => false },
      authorizeCapture: () => stop("SCOPE_DENIED", "writer"),
    },
  };
  const server = await startExecutorServer({
    port: 0,
    host: "127.0.0.1",
    env: { VERIFY_STORE_DIR: join(output, "executor") },
    pathService: { resolve, grants, runtime },
  });
  try {
    const proc = spawn(process.execPath, ["scripts/independent-read.mjs"], {
      env: Object.fromEntries(
        Object.entries(process.env).filter(([k]) =>
          ["PATH", "SYSTEMROOT", "TEMP", "TMP", "WINDIR"].includes(k.toUpperCase()),
        ),
      ),
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
      timeout: 30000,
    });
    const done = once(proc, "close");
    const out = [],
      err = [];
    proc.stdout.on("data", (d) => out.push(d));
    proc.stderr.on("data", (d) => err.push(d));
    proc.stdin.end(JSON.stringify({ application, tenant, token, requests, url: server.url }));
    const [status] = await done;
    assert.equal(status, 0, Buffer.concat(err).toString().slice(-900));
    return JSON.parse(Buffer.concat(out).toString());
  } finally {
    await server.close();
  }
}
const bundle = (revision, history = false) => ({ name: "review.bundle", params: { revision, history } });
const find = (id, channel, revision = text.id, history = false, derived = false) => ({
  name: "review.find",
  params: { id, channel, revision, history, derived },
});
try {
  const registered = await session(writer, "inspect", async (_api, sql) =>
    (
      await sql.query(
        "select subject from ks_path.event where tenant=$1 and project=$2 and operation='lineage.index' order by seq",
        [tenant, project],
      )
    ).rows.map((r) => r.subject),
  );
  if (ai) {
    assert.equal(placement.tenant, tenant);
    assert.equal(placement.installed.installationId, installationId);
    assert.equal(placement.source.locator.digest, main.capture);
    assert.deepEqual([placement.source.locator.start, placement.source.locator.end], [main.start, main.end]);
    const native = await session(
      writer,
      "lookup",
      async (_api, sql) =>
        (
          await sql.query(
            "select response from ks_path.event where tenant=$1 and project=$2 and operation='ingest.apply' and data->>'committed'='true'",
            [tenant, project],
          )
        ).rows,
    );
    assert.equal(native.length, 1);
    assert.deepEqual(native[0].response.receipt, placement.receipt);
  }
  await assert.rejects(
    session(identity(uuid()), uuid(), (api) => api.record(text)),
    /SCOPE_DENIED/,
  );
  const foreign = structuredClone(text);
  foreign.uses[0].judgment = hash("unrelated");
  await assert.rejects(
    session(writer, uuid(), (api) => api.record(foreign)),
    /INCOMPLETE_EVIDENCE/,
  );
  const historical = [past, lesson];
  for (const entry of historical) {
    if (!registered.includes(entry.id)) await index(entry);
    else if (!archive.has(entry.id))
      await session(writer, `bundle/${entry.id}`, async (api, sql) => {
        const old = await api.read(entry.id, true);
        const payload = editions.get(entry.id);
        assert.deepEqual(old.entry, payload.entry);
        const j = new PathJournal(sql, writer, `bundle/${entry.id}`);
        await j.once("lineage.bundle", payload, async (id) => ({
          subject: entry.id,
          data: payload,
          reply: { id, checksum: hash(payload) },
        }));
      });
  }
  for (const entry of [text, structured]) {
    const original = await index(entry);
    assert.deepEqual(await index(entry), original);
  }
  await assert.rejects(
    session(writer, uuid(), (api) => api.correct(superseded, text.id)),
    /SCOPE_DENIED/,
  );
  await assert.rejects(
    session(person, uuid(), (api) => api.correct(superseded, structured.id)),
    /unrelated_premise/,
  );
  const corrected = await review();
  assert.deepEqual(await review(), corrected);
  assert.deepEqual(corrected.affected, [past.id, lesson.id]);
  await session(writer, "reload", async (_api, sql) => {
    const { rows } = await sql.query(
      "select subject,data,response from ks_path.event where tenant=$1 and project=$2 and operation='lineage.bundle'",
      [tenant, project],
    );
    assert.equal(rows.length, 4);
    archive.clear();
    for (const row of rows) {
      assert.equal(hash(row.data), row.response.checksum);
      archive.set(row.subject, row.data);
    }
  });
  const attempts = [
    bundle(text.id),
    bundle(structured.id),
    bundle(past.id, true),
    bundle(lesson.id, true),
    bundle(past.id),
    { name: "review.impact", params: { fragment: superseded } },
    find(ai ? "quota-before" : "old-label", "named", past.id, true),
    find(ai ? "quota-after" : "new-label", "named"),
    find(ai ? "model-pin" : "substance", ai ? "text" : "relationship"),
    find(ai ? "orchestrate" : "label-trial", "text"),
    find(ai ? "quota-after" : "new-label", "reranked", text.id, false, true),
    {
      name: "review.source",
      params: { revision: text.id, use: text.uses[0].id, fragment: superseded, history: false },
    },
    find(ai ? "old-label" : "quota-before", "named"),
  ];
  const trial = questions.find((q) => q.id === (ai ? "quota-after" : "new-label"));
  const isolated = visibleDocs(text, trial, sources);
  const primary = isolated.find((d) => d.id === source);
  assert(primary && !isolated.some((d) => d.id === oldSource));
  assert.deepEqual(
    visibleDocs(text, trial, [...sources, { ...primary, id: "invisible", capture: "unrelated" }]),
    isolated,
  );
  assert.throws(() => visibleDocs(text, trial, [{ ...primary, capture: "substitution" }]), /rank_input/);
  const results = await fresh(attempts);
  const [a, b, old, dependent, hold, impacts, before, after, snapshot, retry, variants, substitution, misroute] =
    results.answers;
  assert.deepEqual(a.openings.map((r) => r.capture).sort(), b.openings.map((r) => r.capture).sort());
  for (const response of [a, b]) {
    assert(response.rows.some((r) => r.fragment === source && r.relation === "support"));
    assert(response.rows.some((r) => r.fragment === challenge && r.relation === "contrary"));
    assert(response.rows.every((r) => r.gap && !r.held));
  }
  assert.equal(old.openings[0].source, oldSource);
  assert(old.rows[0].held && dependent.rows[0].held);
  assert.equal(hold.rows.reason, "correction");
  assert.deepEqual(
    impacts.rows.map((r) => r.revision),
    corrected.affected,
  );
  assert.equal(before.rows[0].source, oldSource);
  assert.equal(after.rows[0].source, source);
  assert(snapshot.rows.some((r) => r.source === (ai ? "sdk-pin" : "compound")));
  assert(retry.rows.some((r) => r.source === (ai ? "sdk-retry" : "intervention")));
  if (ai) assert(retry.rows.some((r) => r.source === "runbook"));
  assert.equal(substitution.rows.error, "NOT_FOUND");
  assert.equal(misroute.rows.error, "SCOPE_DENIED");
  assert(variants.rows[0].variant.startsWith(`${source}/`) && !variants.rows[0].variant.endsWith("/raw"));
  const controls = [];
  for (const [state, code] of [
    ["missing", "INCOMPLETE_EVIDENCE"],
    ["changed", "INCOMPLETE_EVIDENCE"],
    ["revoked", "SCOPE_DENIED"],
  ]) {
    auth[state] = true;
    const response = await fresh([bundle(text.id), attempts[10]]);
    assert(response.answers.every((a) => a.rows.error === code));
    controls.push({ state, code });
    auth[state] = false;
  }
  // Withdraw one specific permission as the final dependent source resolves.
  // The lesson itself stays readable. Neither its history nor its bytes may leak.
  const races = [];
  const last = [lesson, past].flatMap((e) => e.uses.flatMap((u) => u.sources)).length;
  for (const action of ["history", "read", "source"]) {
    for (const method of ["open", "read"]) {
      auth.race = { action, last, count: 0, closed: false };
      try {
        await assert.rejects(
          session(person, uuid(), (api) =>
            method === "read" ? api.read(lesson.id, true) : api.open(lesson.id, lesson.uses[0].id, superseded, true),
          ),
          /SCOPE_DENIED/,
        );
        assert(auth.race.closed);
        races.push({ method, action, code: "SCOPE_DENIED" });
      } finally {
        auth.race = null;
      }
    }
  }
  const replay = await fresh([attempts[0], attempts[1]]);
  assert.deepEqual(replay.answers, [a, b]);
  const report = {
    application,
    tenant,
    project,
    pin,
    installed,
    writer: results.writer,
    cases: current.encounters,
    selection: hash(current),
    held: corrected,
    controls,
    races,
    revisions: [...editions.values()].map(({ entry, census, ref }) => ({ entry, census, ref })),
    placement: placement
      ? {
          receipt: placement.receipt,
          revision: placement.revision,
          source: placement.source,
          context: placement.context,
          authored: placement.authored,
        }
      : null,
    answers: results.answers,
  };
  save("reader", report);
  console.log(
    "fresh",
    application,
    output,
    hash(report),
    controls.length,
    "replay identical",
    variants.rows.map((r) => r.variant),
  );
} finally {
  await db.end();
}
