// Canonical-target ingestion driver for the AI Engineer store (GH-144). It adapts the joint lab's
// belllabs-design/platform/sprints/mission_lab/{reports.py,custody.mjs,native_ai.mjs}, which are bound to
// research_* clones and the 0.0.270 lab stamp, to the canonical installation, and stops before any write.
//
//   node --import tsx scripts/canonical-ingest.mjs <plan.json> --login <login.json> --out <dir> [--stage <s>]
//
// Stages, in order (each run repeats the earlier ones):
//   bind       verify the store: release in this build's range and current, KS 2.7.0 at the reviewed digest, the
//              planned installation, binding and tenant, and the profile's schema head
//   preview    placementGuide + previewPlacement for each planned placement against its captured bytes
//   select     schema.search, then schema.slice (expand) under that head with the producer grant
//   admission  (default) write admission-request.json: the exact payload digest John must admit before any apply
//   apply      refused here (APPLY_UNAVAILABLE): see `apply()` below
//
// Every connection is opened with default_transaction_read_only=on; the driver writes nothing to the database.
// The login file holds {role,password,host,port,database}; the password is never printed or written to --out.
// Development content stays provisional: claims are proposed (evidence.claim.status), search projections are
// candidates (retrieval.search_projection.promotion_state, no content_promotion_decision) and the units vector space
// is draft. Promotion is a separate, explicit decision.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { ComponentDatabase, bindInstallation } from "../packages/bindings/aiengineer-postgres/src/index.ts";
import { knowledgeHead } from "../packages/bindings/aiengineer-postgres/src/claim-statement.ts";
import { placementGuide, previewPlacement, hash } from "../packages/knowledge-db/dist/path.js";
import { digestBytes } from "../packages/knowledge-operation-protocol/dist/index.js";
import { releaseVerdict, serviceReleaseRange } from "../packages/persistence/dist/index.js";
// The schema workspace loads only for selection: postgresSchema() refuses (HEAD_MISMATCH) unless the AI Engineer
// profile names the vendored contract's release and fingerprint, and bind and preview must not depend on it.
const PROFILE = JSON.parse(readFileSync(new URL("../profiles/ai-engineer/profile.json", import.meta.url), "utf8"));

const STAGES = ["bind", "preview", "select", "admission", "apply"];
const JUDGE = "canonical-ingest/quote-equality@1";
const KINDS = new Set(["claim", "document"]);

function args(argv) {
  const [planPath, ...rest] = argv;
  const opt = {};
  for (let i = 0; i < rest.length; i += 2) opt[rest[i].replace(/^--/, "")] = rest[i + 1];
  assert(planPath && opt.login && opt.out, "usage: <plan.json> --login <login.json> --out <dir> [--stage <s>]");
  const stage = opt.stage ?? "admission";
  assert(STAGES.includes(stage), `unknown stage ${stage}`);
  return { plan: JSON.parse(readFileSync(planPath, "utf8")), login: opt.login, out: resolve(opt.out), stage, planPath };
}

function readOnlyDsn(login) {
  const s = JSON.parse(readFileSync(login, "utf8"));
  assert.equal(s.host, "127.0.0.1", "loopback only");
  const u = new URL(`postgresql://127.0.0.1:${s.port}/${s.database}`);
  u.username = s.role;
  u.password = s.password;
  u.searchParams.set("options", "-c default_transaction_read_only=on");
  return { dsn: u.href, role: s.role };
}

async function bind(db, plan) {
  const target = plan.target;
  return db
    .transaction({ role: "executor_service", tenantId: target.tenant, statementTimeoutMs: 8000 }, async (sql) => {
      const ro = (await sql.query("show default_transaction_read_only")).rows[0].default_transaction_read_only;
      assert.equal(ro, "on", "connection must be read-only");
      const release = (await sql.query("select api.database_release() as r")).rows[0].r;
      const verdict = releaseVerdict(release, serviceReleaseRange());
      assert(verdict.start && !verdict.warning, `release refused: ${verdict.reason}`);
      assert(
        release.declared.migration_head.startsWith(PROFILE.schemaHead),
        `schema head moved: ${release.declared.migration_head}`,
      );
      const head = await knowledgeHead(sql);
      return {
        release: {
          release: release.release,
          state: release.state,
          range: verdict.range,
          migrations: release.declared.migrations,
          migrationHead: release.declared.migration_head,
          components: release.declared.components,
        },
        knowledgeHead: head,
      };
    })
    .then(async (seen) => {
      const installed = await bindInstallation(db, {
        application: target.application,
        binding: target.binding,
        installationId: target.installation,
        tenants: [target.tenant],
      });
      assert.equal(installed.componentVersion, "2.7.0");
      return {
        ...seen,
        component: {
          version: installed.componentVersion,
          releaseDigest: installed.releaseDigest,
          installationId: installed.installationId,
          database: installed.database,
        },
      };
    });
}

function directory(plan, { directoryFor, profile, schema, lab, labGrant, descriptions }) {
  const scope = {
    tenant: plan.target.tenant,
    application: profile.application,
    binding: profile.binding,
    profile: profile.ref,
    profileHash: schema.profileHash,
    release: profile.release,
    head: profile.schemaHead,
    task: "producer@1",
    slicer: labGrant.scopes[0],
    purpose: "preview",
    ceiling: profile.scopes[labGrant.scopes[0]],
  };
  return directoryFor({
    scope,
    grant: { ...scope, ...labGrant },
    head: profile.schemaHead,
    descriptions,
    project: schema.project,
    read: (effective, slicer) =>
      lab(() => effective)("schema.slice", { application: scope.application, slicer, expectedSchemaHead: scope.head }),
  });
}

async function selection(plan) {
  const { directoryFor } = await import("../packages/knowledge-db/src/schema-workspace/directory.mjs");
  const { select } = await import("../packages/knowledge-db/src/schema-workspace/selection.mjs");
  const { profile, schema, lab, labGrant } = await import("./schema-lab.mjs");
  const { descriptions } = await import("./schema-directory.mjs");
  const dir = directory(plan, { directoryFor, profile, schema, lab, labGrant, descriptions });
  const s = plan.selection;
  const input = {
    mission: plan.mission,
    stage: plan.stage,
    question: s.question,
    query: s.query,
    budget: s.budget,
    limit: s.limit ?? 6,
    application: dir.scope.application,
    slicer: dir.scope.slicer,
    catalog: dir.catalog,
    expectedSchemaHead: dir.scope.head,
  };
  const search = select(dir, "schema.search", input);
  assert(search.items.length, "no schema feature matched");
  const ids = s.ids ?? [search.items[0].id];
  const slice = select(dir, "schema.slice", { ...input, ids, resume: search.inputDigest });
  const again = select(dir, "schema.slice", { ...input, ids, resume: search.inputDigest });
  assert.deepEqual(again, slice, "selection is not replayable");
  return {
    profile: { ref: profile.ref, release: profile.release, head: profile.schemaHead, hash: schema.profileHash },
    search: {
      inputDigest: search.inputDigest,
      items: search.items.map(({ id, matched, reasons }) => ({ id, matched, reasons })),
    },
    slice: slice.receipt,
  };
}

function locate(bytes, quote) {
  const q = Buffer.from(quote);
  const start = bytes.indexOf(q);
  assert(start >= 0, "quote not in capture");
  assert.equal(bytes.indexOf(q, start + 1), -1, "quote is ambiguous in capture");
  return { capture: digestBytes(bytes), start, end: start + q.length, quote };
}

function previews(plan, head, base) {
  return plan.placements.map((p) => {
    assert(KINDS.has(p.kind), `unsupported placement kind ${p.kind} (claim and document only)`);
    const src = plan.sources.find((x) => x.id === p.source);
    assert(src, `unknown source ${p.source}`);
    const bytes = readFileSync(resolve(base, src.file));
    const locator = locate(bytes, p.quote);
    const fields =
      p.kind === "claim"
        ? { statement: p.quote, judgment: hash({ source: src.id, judge: JUDGE, statement: p.quote }) }
        : { mediaType: src.mediaType, section: p.section, rights: src.rights };
    const input = { subject: src.subject, edition: src.edition, ...fields, locator };
    const scope = {
      tenant: plan.target.tenant,
      application: plan.target.application,
      project: plan.project,
      actor: plan.actor,
      purpose: "proposal",
      head,
      profile: hash([plan.target.application, "placement@1"]),
    };
    const access = { ...scope, canPropose: true, targets: [p.kind] };
    const guide = placementGuide(scope, access, p.kind, "on-demand", true);
    // The trusted domain check: the record is exactly what this driver derived from the capture.
    const check = (r) => hash(r) === hash(input) && (p.kind !== "claim" || r.statement === r.locator.quote);
    const preview = previewPlacement(scope, access, p.kind, input, bytes, check);
    assert.equal(preview.writes, 0);
    // Refusals the preview must keep: a changed quote and an out-of-scope target.
    assert.throws(() =>
      previewPlacement(
        scope,
        access,
        p.kind,
        { ...input, locator: { ...locator, end: locator.end - 1 } },
        bytes,
        check,
      ),
    );
    assert.throws(() => previewPlacement(scope, { ...access, targets: ["fact"] }, p.kind, input, bytes, check));
    return {
      kind: p.kind,
      source: src.id,
      sourceDigest: locator.capture,
      span: [locator.start, locator.end],
      statement: p.kind === "claim" ? p.quote : undefined,
      guide: guide.stamp,
      receipt: preview.receipt,
      status: preview.status,
      writes: preview.writes,
      provisional:
        p.kind === "claim"
          ? { "evidence.claim.status": "proposed" }
          : { "content.document.lifecycle": "active (no provisional value: gap)" },
    };
  });
}

function apply() {
  const reasons = [
    "John's explicit admission of the exact payloadDigest in admission-request.json is required first",
    "the canonical store has no supported ingest journal: ks_path 1.2.0 (fixtures/knowledge-path/install.sql) is a lab companion, never a 2.7.0 migration",
    "report.register / evidence-report-admission go through the signed executor on 18998 with MC's export binding (step H)",
  ];
  console.error(JSON.stringify({ refused: "APPLY_UNAVAILABLE", reasons }));
  process.exit(2);
}

const { plan, login, out, stage, planPath } = args(process.argv.slice(2));
if (stage === "apply") apply();
mkdirSync(out, { recursive: true });
const { dsn } = readOnlyDsn(login);
const db = new ComponentDatabase({ connectionString: dsn, maximumPoolSize: 2, applicationName: "canonical-ingest" });
try {
  const result = {
    driver: "canonical-ingest@1",
    stage,
    mission: plan.mission,
    target: plan.target,
    at: new Date().toISOString(),
  };
  result.bind = await bind(db, plan);
  if (stage !== "bind") result.previews = previews(plan, result.bind.knowledgeHead, resolve(planPath, ".."));
  if (stage === "select" || stage === "admission") result.selection = await selection(plan);
  if (stage === "admission") {
    const payload = {
      target: plan.target,
      release: result.bind.release.release,
      component: result.bind.component,
      knowledgeHead: result.bind.knowledgeHead,
      selection: result.selection.slice,
      previews: result.previews,
    };
    result.admission = {
      payloadDigest: hash(payload),
      decision: "pending: John admits this exact payloadDigest, or rejects it; nothing is applied without it",
      provisional: {
        claims: "proposed",
        searchProjection: "candidate (no content_promotion_decision)",
        units: "draft vector space",
      },
      gaps: [
        "content.document.lifecycle has no provisional value",
        "schema profile is ai-engineer@1.1.0-lab pinned to release 0.12.0 (same head)",
      ],
    };
    writeFileSync(join(out, "admission-request.json"), JSON.stringify({ payload, ...result.admission }, null, 1));
  }
  writeFileSync(join(out, `${stage}.json`), JSON.stringify(result, null, 1));
  console.log(
    JSON.stringify({
      stage,
      release: result.bind.release.release,
      component: result.bind.component.version,
      knowledgeHead: result.bind.knowledgeHead,
      chosen: result.selection?.slice.chosen,
      expanded: result.selection?.slice.expanded.length,
      previews: result.previews?.map((p) => [p.kind, p.receipt]),
      payloadDigest: result.admission?.payloadDigest,
    }),
  );
} finally {
  await db.end?.();
}
