// Exercise the shipped installer and the same transaction gate used by both binding factories.
// No target argument or inherited database URL. Only this process's container can be changed.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { setTimeout as delay } from "node:timers/promises";
import { install, loadComponent } from "../packages/knowledge-db-contract/src/index.ts";
import { ComponentDatabase, bindInstallation } from "../packages/bindings/aiengineer-postgres/src/index.ts";

import { checkSpans } from "./check-candidate-spans.mjs";

const { Client } = createRequire(new URL("../packages/knowledge-db-contract/package.json", import.meta.url))("pg");
const password = randomUUID();
const docker = (...args) =>
  execFileSync("docker", args, {
    windowsHide: true,
    encoding: "utf8",
    env: { ...process.env, POSTGRES_PASSWORD: password },
  }).trim();
const image = "postgres:18-alpine";
const id = docker("run", "--pull", "never", "-d", "--rm", "-e", "POSTGRES_PASSWORD", "-p", "127.0.0.1::5432", image);
assert.match(id, /^[a-f0-9]{64}$/);
try {
  const endpoint = docker("port", id, "5432/tcp");
  assert.match(endpoint, /^127\.0\.0\.1:\d+$/);
  const adminDsn = `postgresql://postgres:${password}@${endpoint}/postgres`;
  for (let attempt = 0; ; attempt++) {
    try {
      docker("exec", id, "pg_isready", "-q", "-h", "127.0.0.1", "-U", "postgres");
      break;
    } catch (e) {
      if (attempt === 60) throw e;
      await delay(500);
    }
  }
  const component = loadComponent();
  const admin = new Client({ connectionString: adminDsn });
  await admin.connect();
  try {
    for (const [application, binding] of [
      ["ai-engineer", "aiengineer-postgres"],
      ["biotech", "biotech-graph"],
    ]) {
      const name = `lab_${randomUUID().replaceAll("-", "")}`;
      await admin.query(`create database ${name}`);
      const url = new URL(adminDsn);
      url.pathname = `/${name}`;
      const owner = new Client({ connectionString: url.href });
      await owner.connect();
      const installationId = randomUUID(),
        tenantId = randomUUID();
      const expected = { application, binding, installationId, tenants: [tenantId] };
      const target = { applicationId: application, binding, installationId, adminDsn: url.href };
      const first = await install(component, target);
      assert.equal(first.applied.length, component.migrations.length);
      assert.deepEqual((await install(component, target)).applied, []);
      const login = `worker_${name}`;
      const secret = randomUUID();
      await owner.query(`create role ${login} login noinherit password '${secret}'`);
      await owner.query(`grant knowledge_verification_reader,knowledge_verification_writer to ${login}`);
      url.username = login;
      url.password = secret;
      const db = new ComponentDatabase({ connectionString: url.href });
      try {
        const pin = await bindInstallation(db, expected);
        if (process.argv.includes("--policy")) {
          const { checkAuthority } = await import("./check-route-authority.mjs");
          await checkAuthority({ owner, connectionString: url.href, expected, pin, database: name });
        }
        const read = { tenantId, role: "knowledge_verification_reader", readOnly: true };
        const write = { tenantId, role: "knowledge_verification_writer" };
        let dispatched = 0;
        const probe = (scope) =>
          db.transaction(scope, async (client) => {
            dispatched++;
            assert.equal((await client.query("select current_user as role")).rows[0].role, scope.role);
          });
        if (application === "ai-engineer") await checkSpans(owner, db, tenantId);
        await probe(read);
        await probe(write);
        await assert.rejects(probe({ ...read, tenantId: randomUUID() }), /SCOPE_DENIED/);
        await assert.rejects(probe({ ...write, tenantId: "00000000-0000-7000-8000-000000000000" }), /SCOPE_DENIED/);
        // The original ledger is append-only. Swap a disposable copy into the same
        // connection to simulate a misrouted pool without changing its real rows.
        await assert.rejects(
          owner.query("update knowledge_verification.installation set binding='other'"),
          /IMMUTABLE_RECORD/,
        );
        await owner.query(`alter schema knowledge_verification rename to retained;
          create schema knowledge_verification;
          create table knowledge_verification.installation as table retained.installation;
          create table knowledge_verification.component_release as table retained.component_release;
          grant usage on schema knowledge_verification to knowledge_verification_reader,knowledge_verification_writer;
          grant select on all tables in schema knowledge_verification to knowledge_verification_reader,knowledge_verification_writer`);
        for (const [column, value, recover] of [
          ["installation_id", randomUUID(), installationId],
          ["application_id", "other", application],
          ["binding", "other", binding],
        ]) {
          await owner.query(`update knowledge_verification.installation set ${column}=$1`, [value]);
          await assert.rejects(probe(write), /SCOPE_DENIED/);
          await owner.query(`update knowledge_verification.installation set ${column}=$1`, [recover]);
        }
        const migration = component.migrations.at(-1);
        const edit = "update knowledge_verification.component_release set sha256=$1 where migration_key=$2";
        await owner.query(edit, ["f".repeat(64), migration.key]);
        await assert.rejects(probe(write), /SCHEMA_UNSUPPORTED/);
        await assert.rejects(probe(read), /SCHEMA_UNSUPPORTED/);
        const fresh = new ComponentDatabase({ connectionString: url.href });
        try {
          await assert.rejects(bindInstallation(fresh, expected), /SCHEMA_UNSUPPORTED/);
        } finally {
          await fresh.end();
        }
        assert.equal(dispatched, 2);
        await owner.query(
          "alter schema knowledge_verification rename to swapped; alter schema retained rename to knowledge_verification",
        );
        await db.transaction(write, async () => {
          assert.equal(
            (await owner.query("select pg_try_advisory_lock($1) as acquired", [72042026])).rows[0].acquired,
            false,
          );
        });
        await probe(read);
        assert.equal(dispatched, 3);
        console.log(
          JSON.stringify({
            application,
            binding,
            component: first.componentVersion,
            manifest: first.componentDigest,
            installed: pin.releaseDigest,
            server: first.serverVersion,
            refusals: 8,
            unauthorizedDispatches: 0,
            recovered: true,
          }),
        );
      } finally {
        await db.end();
        await owner.end();
      }
    }
  } finally {
    await admin.end();
  }
} finally {
  docker("stop", "--time", "2", id);
}
