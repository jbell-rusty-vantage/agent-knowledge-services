import { DigestSchema, IdSchema } from "@aiengineer/knowledge-operation-protocol";
import type { Origin } from "@aiengineer/knowledge-operation-protocol";
import type { AuthScope } from "@aiengineer/knowledge-research-core";
import { z } from "zod";

export const CANDIDATE_CONTRACT = { name: "evidence-report-candidate", version: "v1" } as const;
export const CANDIDATE_VERSION = "evidence-report-candidate.v1";
export const ADMISSION_CONTRACT = { name: "evidence-report-admission", version: "v1" } as const;
export const ADMISSION_VERSION = "evidence-report-admission.v1";
const Evidence = z.strictObject({ assertion: IdSchema, span: IdSchema });
const CandidateFields = {
  outputRevision: z.uuid(),
  body: z
    .string()
    .min(1)
    .max(32768)
    .refine((body) => Buffer.from(body, "utf8").toString("utf8") === body, "invalid UTF-8 text"),
  assertions: z.array(IdSchema).min(1).max(128),
};
export const CandidateInput = z
  .discriminatedUnion("contentType", [
    z.strictObject({
      ...CandidateFields,
      contentType: z.literal("ai-engineer:evidence_report@1"),
      facets: z.strictObject({ subject_entity: IdSchema }),
    }),
    z.strictObject({
      ...CandidateFields,
      contentType: z.literal("ai-engineer:evidence_report@2"),
      facets: z.strictObject({ topic: IdSchema }),
      evidence: z.array(Evidence).min(1).max(128),
    }),
  ])
  .superRefine((input, context) => {
    if (input.contentType !== "ai-engineer:evidence_report@2") return;
    const cited = new Set(input.assertions);
    const covered = new Set(input.evidence.map(({ assertion }) => assertion));
    if (cited.size !== covered.size || input.assertions.some((id) => !covered.has(id))) {
      context.addIssue({
        code: "custom",
        path: ["evidence"],
        params: { refusal: "INCOMPLETE_EVIDENCE" },
        message: "Cover every cited assertion and no others",
      });
    }
  });
export const AdmissionInput = z.strictObject({
  outputRevision: z.uuid(),
  candidateRevision: z.uuid(),
  bodyDigest: DigestSchema,
  claimsRevision: z.uuid(),
  evidence: z.array(Evidence).min(1).max(128),
  claims: z
    .array(
      z.strictObject({
        claim: z.string().min(1),
        position: z.enum(["supports", "disputes"]),
        support: z.int().nonnegative(),
        evidence_ids: z.array(IdSchema).max(128),
      }),
    )
    .min(1)
    .max(128),
});

export interface CandidateStore {
  register(
    scope: AuthScope,
    origin: Origin,
    key: string,
    input: z.infer<typeof CandidateInput>,
  ): Promise<{
    id: string;
    digest: z.infer<typeof DigestSchema>;
    postconditions: { name: string; ok: boolean; missing: string[] }[];
  }>;
  open(scope: AuthScope, id: string, credentialRef: string): Promise<Uint8Array | null>;
  admit?(scope: AuthScope, key: string, input: z.infer<typeof AdmissionInput>): Promise<void>;
  readCapture?(scope: AuthScope, id: string, claims: boolean): Promise<Uint8Array | null>;
}
