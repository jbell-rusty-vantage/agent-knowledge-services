import { type CandidateStore, refusal } from "@aiengineer/knowledge-host/knowledge-operation";
import { canonicalJson, digestBytes } from "@aiengineer/knowledge-operation-protocol";
import cards from "../../../../profiles/ai-engineer/content-types.json" with { type: "json" };
import type { ComponentDatabase } from "./client.js";

// One predicate for registration and admission. An existing fragment for another
// assertion is not support. The immutable fragment digest must match the premise.
const SUPPORTING_SPAN = `select 1 from knowledge_verification.support_set s
  join knowledge_verification.fragment f on f.tenant_id=s.tenant_id and f.fragment_id=pair->>'span'
  cross join lateral jsonb_array_elements(s.required) premise
  cross join lateral jsonb_array_elements(premise->'evidence') fragment
  where s.tenant_id=$1 and s.assertion_id=pair->>'assertion'
    and fragment->>'id'=f.fragment_id and fragment->>'digest'=f.digest`;
const UNSUPPORTED_CITATION = `or not exists (
  select 1 from jsonb_array_elements($12::jsonb) pair where pair->>'assertion'=u.a
) or exists (
  select 1 from jsonb_array_elements($12::jsonb) pair
  where pair->>'assertion'=u.a and not exists (${SUPPORTING_SPAN})
)`;

export function candidateStore(db: ComponentDatabase, admission: boolean): CandidateStore {
  return {
    async register(scope, origin, key, input) {
      const card = cards.find((entry) => entry.key === input.contentType);
      const requiredFacets = card?.facets.filter((facet) => facet.required);
      const checks = card?.submission.postconditions;
      if (
        !card ||
        requiredFacets?.length !== 1 ||
        !Object.hasOwn(input.facets, requiredFacets[0]!.name) ||
        checks?.length !== 1 ||
        checks[0]?.query !== "postcondition.uses_cite_assertions"
      ) {
        throw refusal("SCHEMA_UNSUPPORTED", "candidate binding does not implement this content type's declared checks");
      }
      const reviewed = input.contentType === "ai-engineer:evidence_report@2";
      if (reviewed && !admission)
        throw refusal("SCHEMA_UNSUPPORTED", "the installed component lacks reviewed candidates");
      const check = checks[0];
      const body = Buffer.from(input.body, "utf8");
      const digest = digestBytes(body);
      const id = `candidate-${input.outputRevision}`;
      return db.transaction({ tenantId: scope.tenant, role: "knowledge_verification_writer" }, async (client) => {
        // The domain check is frozen with custody. A failed check still leaves the original available for review.
        await client.query(
          `insert into knowledge_verification.output_candidate
            (tenant_id,candidate_id,effect_key,served_revision,content_type,producer,origin,body,body_digest,
             subject_entity,assertions,missing_assertions${reviewed ? ",evidence" : ""})
           select $1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11::text[],array(
             select a from unnest($11::text[]) with ordinality as u(a,n) where not exists (
               select 1 from knowledge_verification.assertion k where k.tenant_id=$1 and k.assertion_id=u.a
             ) ${reviewed ? UNSUPPORTED_CITATION : ""} order by n)${reviewed ? ",$12::jsonb" : ""}
           on conflict do nothing`,
          [
            scope.tenant,
            id,
            key,
            input.outputRevision,
            input.contentType,
            origin.subject,
            JSON.stringify(origin),
            body,
            digest,
            reviewed ? input.facets.topic : input.facets.subject_entity,
            input.assertions,
            ...(reviewed ? [JSON.stringify(input.evidence)] : []),
          ],
        );
        const row = (
          await client.query<{ effect_key: string; body_digest: string; missing_assertions: string[] }>(
            "select effect_key,body_digest,missing_assertions from knowledge_verification.output_candidate where tenant_id=$1 and candidate_id=$2",
            [scope.tenant, id],
          )
        ).rows[0];
        if (!row || row.effect_key !== key || row.body_digest !== digest) {
          throw refusal("EFFECT_CONFLICT", "output revision already registered under another intent", {
            effectKey: key,
          });
        }
        return {
          id,
          digest,
          postconditions: [{ name: check.name, ok: !row.missing_assertions.length, missing: row.missing_assertions }],
        };
      });
    },
    ...(admission ? admissionOperations(db) : {}),
    async open(scope, id, credentialRef) {
      return db.transaction(
        { tenantId: scope.tenant, role: "knowledge_verification_reader", readOnly: true },
        async (client) => {
          const row = (
            await client.query<{ body: Buffer }>(
              `select c.body from knowledge_verification.output_candidate c
           join knowledge_verification.output_candidate_reader g using (tenant_id,candidate_id)
           where c.tenant_id=$1 and c.candidate_id=$2 and g.subject=$3 and g.credential_ref=$4 and c.producer<>g.subject`,
              [scope.tenant, id, scope.origin.subject, credentialRef],
            )
          ).rows[0];
          return row?.body ?? null;
        },
      );
    },
  };
}

function admissionOperations(db: ComponentDatabase): Pick<CandidateStore, "admit" | "readCapture"> {
  return {
    async admit(scope, key, input) {
      const claimIds = new Set(input.claims.flatMap((claim) => claim.evidence_ids));
      const refs = input.evidence.map((pair) => pair.assertion);
      if (
        claimIds.size !== new Set(refs).size ||
        refs.some((id) => !claimIds.has(id)) ||
        input.claims.some((claim) => claim.support !== new Set(claim.evidence_ids).size)
      ) {
        throw refusal("INVALID_ENVELOPE", "claims must count and identify their referenced evidence");
      }
      const candidate = `candidate-${input.candidateRevision}`;
      await db.transaction({ tenantId: scope.tenant, role: "knowledge_verification_writer" }, async (client) => {
        const checked = await client.query(
          `select 1 from knowledge_verification.output_candidate c
            where c.tenant_id=$1 and c.candidate_id=$2 and c.content_type='ai-engineer:evidence_report@2'
              and c.body_digest=$3 and cardinality(c.missing_assertions)=0
              and c.evidence=$4::jsonb and c.assertions @> $5::text[] and c.assertions <@ $5::text[]
              and not exists (
                select 1 from jsonb_array_elements(c.evidence) pair where not exists (
                  ${SUPPORTING_SPAN}))`,
          [scope.tenant, candidate, input.bodyDigest, JSON.stringify(input.evidence), refs],
        );
        if (!checked.rowCount)
          throw refusal("EXACT_REVISION_UNAVAILABLE", "candidate, digest, assertion or supporting span not held");
        const args = [
          scope.tenant,
          input.outputRevision,
          candidate,
          key,
          input.claimsRevision,
          Buffer.from(canonicalJson(input.claims)),
        ];
        await client.query(
          `insert into knowledge_verification.report_capture
          (tenant_id,output_revision,candidate_id,effect_key,claims_revision,claims)
          values ($1,$2,$3,$4,$5,$6) on conflict do nothing`,
          args,
        );
        const match = await client.query(
          `select 1 from knowledge_verification.report_capture where
          tenant_id=$1 and output_revision=$2 and candidate_id=$3 and effect_key=$4 and claims_revision=$5 and claims=$6`,
          args,
        );
        if (!match.rowCount) throw refusal("EFFECT_CONFLICT", "this revision or key already names a different capture");
      });
    },
    async readCapture(scope, id, claims) {
      return db.transaction(
        { tenantId: scope.tenant, role: "knowledge_verification_reader", readOnly: true },
        async (client) => {
          const found = await client.query<{ bytes: Buffer }>(
            `select case when $3 then a.claims else c.body end as bytes
          from knowledge_verification.report_capture a join knowledge_verification.output_candidate c using (tenant_id,candidate_id)
          where a.tenant_id=$1 and a.output_revision=$2`,
            [scope.tenant, id, claims],
          );
          return found.rows[0]?.bytes ?? null;
        },
      );
    },
  };
}
