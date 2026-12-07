import { type CandidateStore, refusal } from "@aiengineer/knowledge-host/knowledge-operation";
import { digestBytes } from "@aiengineer/knowledge-operation-protocol";
import cards from "../../../../profiles/ai-engineer/content-types.json" with { type: "json" };
import type { ComponentDatabase } from "./client.js";

export function candidateStore(db: ComponentDatabase): CandidateStore {
  return {
    async register(scope, origin, key, input) {
      const card = cards.find((entry) => entry.key === input.contentType);
      const requiredFacets = card?.facets.filter((facet) => facet.required);
      const checks = card?.submission.postconditions;
      if (
        !card ||
        requiredFacets?.length !== 1 ||
        requiredFacets[0]?.name !== "subject_entity" ||
        checks?.length !== 1 ||
        checks[0]?.query !== "postcondition.uses_cite_assertions"
      ) {
        throw refusal("SCHEMA_UNSUPPORTED", "candidate binding does not implement this content type's declared checks");
      }
      const check = checks[0];
      const body = Buffer.from(input.body, "utf8");
      const digest = digestBytes(body);
      const id = `candidate-${input.outputRevision}`;
      return db.transaction({ tenantId: scope.tenant, role: "knowledge_verification_writer" }, async (client) => {
        // The domain check is frozen with custody. A failed check still leaves the original available for review.
        await client.query(
          `insert into knowledge_verification.output_candidate
            (tenant_id,candidate_id,effect_key,served_revision,content_type,producer,origin,body,body_digest,
             subject_entity,assertions,missing_assertions)
           select $1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11::text[],array(
             select a from unnest($11::text[]) with ordinality as u(a,n) where not exists (
               select 1 from knowledge_verification.assertion k where k.tenant_id=$1 and k.assertion_id=u.a
             ) order by n)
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
            input.facets.subject_entity,
            input.assertions,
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
