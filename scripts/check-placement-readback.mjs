// Trusted test adapter. The signed search client has no journal connection or expected answer.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ComponentDatabase, bindInstallation } from "../packages/bindings/aiengineer-postgres/src/index.ts";
import { PathJournal, PlacementReadback, hash } from "../packages/knowledge-db/dist/path.js";
import { digestBytes } from "../packages/knowledge-operation-protocol/dist/index.js";

const config = JSON.parse(readFileSync(0, "utf8"));
const { proof, tenant, application, binding, installationId, reader, request, policy } = config;
assert.equal(new URL(config.dsn).hostname, "127.0.0.1");
assert.equal(application, "ai-engineer");
assert.equal(proof.application, application);
assert.equal(proof.tenant, tenant);
const db = new ComponentDatabase({ connectionString: config.dsn });
try {
  assert.deepEqual(
    await bindInstallation(db, { application, binding, installationId, tenants: [tenant] }),
    proof.installed,
  );
  const result = await db.transaction(
    { role: "knowledge_verification_reader", tenantId: tenant, statementTimeoutMs: 6000 },
    async (sql) => {
      await sql.query("set local role ks_path_writer");
      await sql.query("select set_config('ks.project',$1,true)", [proof.project]);
      const stamp = await sql.query(
        "select 1 from ks_path.installation where version='1.2.0' and installation_id=$1 and digest=$2",
        [installationId, config.digest],
      );
      assert.equal(stamp.rows.length, 1);
      const caller = {
        id: reader,
        kind: "service",
        tenant,
        application,
        project: proof.project,
        purpose: "research-review",
        pin: proof.pin,
        origin: { asserted: false },
      };
      const j = new PathJournal(sql, caller, request);
      let revoked = false;
      const access = {
        policy: hash(policy),
        active: () => !revoked,
        async target(reference) {
          const { rows } = await sql.query("select item from ks_path.claim_rows($1) where relation='evidence.claim'", [
            reference,
          ]);
          assert.equal(rows.length, 1);
          const claim = rows[0].item;
          assert.equal(claim.id, proof.claimId);
          assert.equal(claim.status, "proposed");
          const span = proof.source.locator;
          assert.match(span.digest, /^sha256:[a-f0-9]{64}$/);
          const bytes = readFileSync(join(config.root, "files", span.digest.slice(7)));
          assert.equal(digestBytes(bytes), span.digest);
          assert.equal(bytes.subarray(span.start, span.end).toString("utf8"), claim.statement);
          if (config.revoke) revoked = true;
          return claim.id;
        },
      };
      const service = new PlacementReadback(j, access);
      const id = proof.receipt.receiptId;
      const questions = await service.questions(id);
      const before = await service.review(id);
      assert.equal(before.receipt.changeSetHash, proof.receipt.changeSetHash);
      const counts = async () => (await j.query("and operation='ingest.apply' and data->>'committed'='true'")).length;
      assert.equal(await counts(), 1);
      if (config.mode === "plan") return { questions, before };
      if (config.mode === "review") return before;
      assert.equal(config.mode, "record");
      const observation = await service.record(config.observation);
      const after = await service.review(id);
      assert.equal(await counts(), 1);
      return { observation, after };
    },
  );
  console.log(JSON.stringify(result));
} finally {
  await db.end();
}
