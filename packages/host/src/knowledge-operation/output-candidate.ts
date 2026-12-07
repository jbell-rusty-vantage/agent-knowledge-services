import { type DigestSchema, IdSchema } from "@aiengineer/knowledge-operation-protocol";
import type { Origin } from "@aiengineer/knowledge-operation-protocol";
import type { AuthScope } from "@aiengineer/knowledge-research-core";
import { z } from "zod";

export const CANDIDATE_CONTRACT = { name: "evidence-report-candidate", version: "v1" } as const;
export const CANDIDATE_VERSION = "evidence-report-candidate.v1";
export const CandidateInput = z.strictObject({
  contentType: z.literal("ai-engineer:evidence_report@1"),
  outputRevision: z.uuid(),
  body: z.string().min(1).max(32768),
  facets: z.strictObject({ subject_entity: IdSchema }),
  assertions: z.array(IdSchema).min(1).max(128),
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
}
