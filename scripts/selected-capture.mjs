// Disposable path fixture only. A producer cannot choose these receipts on the path API.
import assert from "node:assert/strict";
import { digestBytes } from "../packages/knowledge-operation-protocol/src/index.ts";

// Reopen the immutable K1 selection under the reader role on every proof lookup.
// The path still performs its own verification, judgment, preview, approval and apply.
export async function selectedCapture(db, binding, source, selected) {
  const { application, tenant, installationId } = binding;
  assert.equal(application, "ai-engineer");
  assert.equal(tenant, "00000000-0000-7000-8000-000000000001");
  assert.equal(source.id, "quota-may");
  const found = await db.transaction(
    { tenantId: tenant, role: "knowledge_verification_reader", readOnly: true, statementTimeoutMs: 6000 },
    (sql) =>
      sql.query(
        `select r.claims, c.body, c.body_digest, c.evidence,
                a.assertion_id, a.proposition, a.digest as assertion_digest,
                f.fragment_id, f.selector, f.capture_digest, f.representation_digest,
                f.digest as fragment_digest, s.required, v.assertion_refs
           from knowledge_verification.report_capture r
           join knowledge_verification.output_candidate c using (tenant_id,candidate_id)
           join knowledge_verification.effect e on e.tenant_id=r.tenant_id and e.effect_key=r.effect_key
           join knowledge_verification.origin o on o.tenant_id=e.tenant_id and o.origin_digest=e.originating_origin_digest
           join knowledge_verification.report_revision v on v.tenant_id=r.tenant_id and v.task_id=$7 and v.report_id=$7
           join knowledge_verification.assertion a on a.tenant_id=r.tenant_id and a.assertion_id=c.evidence->0->>'assertion'
           join knowledge_verification.fragment f on f.tenant_id=r.tenant_id and f.fragment_id=c.evidence->0->>'span'
           join knowledge_verification.support_set s on s.tenant_id=r.tenant_id and s.assertion_id=a.assertion_id
          where r.tenant_id=$1 and r.output_revision=$2 and r.claims_revision=$3 and r.effect_key=$4
            and o.mission_run_id=$5 and o.subject='mc-publisher' and o.application_id='ai-engineer'
            and o.installation_id=$6 and r.candidate_id='candidate-' || r.output_revision::text
            and c.content_type='ai-engineer:evidence_report@2' and cardinality(c.missing_assertions)=0
            and f.rights_scope='public' and f.completeness='complete' and s.contrary='[]'::jsonb`,
        [
          tenant,
          selected.revision,
          selected.claimsRevision,
          selected.effectKey,
          selected.run,
          installationId,
          selected.question,
        ],
      ),
  );
  assert.equal(found.rowCount, 1, "selection_unavailable");
  const row = found.rows[0];
  assert.equal(row.body_digest, digestBytes(row.body));
  assert.equal(row.body_digest, selected.bodyDigest);
  assert.equal(digestBytes(row.claims), selected.claimsDigest);
  assert.deepEqual(row.body, Buffer.from(`${source.quote}\n`));
  assert.deepEqual(JSON.parse(row.claims.toString("utf8")), [
    { claim: source.quote, position: "supports", support: 1, evidence_ids: [row.assertion_id] },
  ]);
  assert.equal(row.proposition, source.quote);
  assert.equal(row.selector.kind, "text_quote");
  assert.equal(row.selector.value, source.quote);
  assert.equal(row.capture_digest, digestBytes(Buffer.from(source.capture)));
  assert.equal(row.representation_digest, digestBytes(Buffer.from(source.quote)));
  assert.equal(row.capture_digest, selected.sourceDigest);
  assert.deepEqual(row.evidence, [{ assertion: row.assertion_id, span: row.fragment_id }]);
  assert.equal(row.assertion_refs.length, 1);
  assert.equal(row.assertion_refs[0].digest, row.assertion_digest);
  assert.equal(row.assertion_refs[0].id, row.assertion_id);
  assert.equal(row.required.length, 1);
  assert.equal(row.required[0].evidence.length, 1);
  assert.equal(row.required[0].evidence[0].digest, row.fragment_digest);
  assert.equal(row.required[0].evidence[0].id, row.fragment_id);
  return { ...selected, assertion: row.assertion_id, fragment: row.fragment_id };
}
