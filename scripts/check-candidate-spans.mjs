// Storage-level evidence tests. The surrounding route check owns the fresh component.
// The owner prepares only fixture rows, all candidate work uses the restricted login.
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { candidateStore } from "../packages/bindings/aiengineer-postgres/src/output-candidate.ts";

const hash = (text) => "sha256:" + createHash("sha256").update(text).digest("hex");

export async function checkSpans(owner, db, tenant) {
  const storage = candidateStore(db, true);
  const scope = { tenant, origin: { subject: "producer" } };
  const sql = (statement, ...values) => owner.query(statement, [tenant, ...values]);
  const origin = hash("storage-fixture");
  await sql(
    `insert into knowledge_verification.origin
    (tenant_id,origin_digest,kind,installation_id,application_id,issuer,subject,identity)
    values($1,$2,'standalone','fixture','ai-engineer','fixture','producer','{}')`,
    origin,
  );
  await sql(
    `insert into knowledge_verification.assertion
    values($1,'fact','fact','research-core.assertion.v2',$2,'source_report','Observed limit',
    'fixture','{}',$3,$4,'[]','{}',default)`,
    hash("fact"),
    hash("{}"),
    origin,
  );
  for (const id of ["exact", "other", "stale"]) {
    await sql(
      `insert into knowledge_verification.fragment
      values($1,$2,'research-core.fragment.v2',$3,'{}',$3,$3,'{}','fixture','complete','lab','{}',default)`,
      id,
      hash(id),
    );
  }
  const premises = [
    {
      evidence: [
        { id: "exact", digest: hash("exact") },
        { id: "stale", digest: hash("old") },
      ],
    },
  ];
  await sql(
    `insert into knowledge_verification.support_set
    values($1,'set','research-core.support_set.v2',$2,'fact',$3,'[]','{}',default)`,
    hash("set"),
    JSON.stringify(premises),
  );
  async function effect(key) {
    await sql(
      `insert into knowledge_verification.effect
      values($1,$2,$3,$4,$3,'kop-canonical-json.v1',null,default)`,
      key,
      hash(key),
      origin,
    );
  }
  for (const span of ["exact", "other", "stale", "missing"]) {
    const input = {
      contentType: "ai-engineer:evidence_report@2",
      outputRevision: randomUUID(),
      facets: { topic: "sdk" },
      assertions: ["fact"],
      body: "Observed limit",
      evidence: [{ assertion: "fact", span }],
    };
    await effect(span);
    const receipt = await storage.register(scope, scope.origin, span, input);
    assert.deepEqual(await storage.register(scope, scope.origin, span, input), receipt);
    const ok = span === "exact";
    assert.deepEqual(receipt.postconditions, [{ name: "uses_cite_assertions", ok, missing: ok ? [] : ["fact"] }]);
    const key = "apply-" + span;
    await effect(key);
    const applied = {
      outputRevision: randomUUID(),
      candidateRevision: input.outputRevision,
      bodyDigest: receipt.digest,
      claimsRevision: randomUUID(),
      evidence: input.evidence,
      claims: [{ claim: "Observed limit", position: "supports", support: 1, evidence_ids: ["fact"] }],
    };
    if (ok) {
      await storage.admit(scope, key, applied);
      await storage.admit(scope, key, applied);
      const read = await storage.readCapture(scope, applied.outputRevision, false);
      assert.equal(read.toString(), input.body);
      await assert.rejects(
        storage.admit(scope, key, { ...applied, bodyDigest: hash("replacement") }),
        (e) => e.error?.code === "EXACT_REVISION_UNAVAILABLE",
      );
    } else {
      await assert.rejects(storage.admit(scope, key, applied), (e) => e.error?.code === "EXACT_REVISION_UNAVAILABLE");
    }
  }
  assert.equal(
    (await sql("select count(*)::int as n from knowledge_verification.report_capture where tenant_id=$1")).rows[0].n,
    1,
  );
  console.log("One exact admission after retry. Unrelated, stale and absent spans held. Digest replacement refused.");
}
