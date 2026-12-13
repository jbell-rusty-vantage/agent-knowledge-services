import { CandidateInput } from "@aiengineer/knowledge-host/knowledge-operation";
import { DigestSchema, IdSchema, digestCanonical, type JsonValue } from "@aiengineer/knowledge-operation-protocol";
import { z } from "zod";
import cards from "../../../../profiles/ai-engineer/content-types.json" with { type: "json" };

// Inputs are from the host's locked MC catalog. A selection cannot install an item or grant access.
const selectors = z.strictObject({
  tenant: IdSchema,
  application: IdSchema,
  binding: IdSchema,
  key: IdSchema,
  profile: IdSchema,
  facets: z.record(z.string(), IdSchema),
});
type Selection = z.infer<typeof selectors>;
type Installed = {
  source: "seed" | "typed_candidate" | "rs1";
  contentType: string;
  profile: {
    ref: string;
    body: {
      fields: { form: string; media_type: string; max_bytes?: number; requires?: JsonValue[] };
      candidate_registration?: { audience: string; target: string };
    };
    hash: string;
  };
  effective: {
    content_type: string;
    profile: string;
    form: string;
    media_type: string;
    max_bytes: number;
    required: boolean;
    requires: JsonValue[];
  };
  contractHash: string;
};
type Authority = {
  tenant: string;
  application: string;
  binding: string;
  actions: readonly string[];
  registryHash: string;
  transferHash: string;
  allowed: readonly { key: string; profile: string; cardHash: string; profileHash: string; contractHash: string }[];
};
const digest = (value: unknown) => digestCanonical(value as JsonValue);
const fixtureProfiles = new Map([
  ["contract_profile:typed-report@1", "typed_candidate"],
  ["contract_profile:fixture-report@1", "rs1"],
]);

/** Resolve only the requested mapping. The other profiles and fixtures never enter the caller's view. */
export function projectReport(scope: Authority, catalog: readonly Installed[], raw: Selection) {
  const q = selectors.parse(raw);
  if (
    !scope.tenant ||
    q.tenant !== scope.tenant ||
    q.application !== scope.application ||
    q.binding !== scope.binding ||
    q.application !== "ai-engineer" ||
    q.binding !== "aiengineer-postgres" ||
    !scope.actions.includes("knowledge.read")
  )
    throw Error("SCOPE_DENIED");
  const grants = scope.allowed.filter((g) => g.key === q.key && g.profile === q.profile);
  const grant = grants[0];
  if (!grant || grants.length !== 1) throw Error("SCOPE_DENIED");
  const card = cards.find((c) => c.key === q.key);
  if (!card) throw Error("UNKNOWN_TYPE");
  if (digest(card) !== grant.cardHash) throw Error("STALE_CARD");
  if (!card.contractProfiles.includes(q.profile)) throw Error("INCOMPATIBLE_PROFILE");
  const candidates = catalog.filter((c) => c.profile.ref === q.profile);
  const item = candidates[0];
  if (!item || candidates.length !== 1) throw Error("UNKNOWN_PROFILE");
  const { profile, effective, source, contractHash } = item;
  if (source !== (fixtureProfiles.get(profile.ref) ?? "seed")) throw Error("FIXTURE_MISMATCH");
  const fields = profile.body.fields;
  if (
    item.contentType !== q.key ||
    effective.content_type !== q.key ||
    effective.profile !== q.profile ||
    effective.form !== fields.form ||
    effective.media_type !== fields.media_type ||
    !effective.required ||
    !Number.isSafeInteger(effective.max_bytes) ||
    effective.max_bytes < 1 ||
    effective.max_bytes > Math.min(32768, fields.max_bytes ?? 32768) ||
    (fields.requires ?? []).some((req) => !effective.requires.some((v) => digest(v) === digest(req)))
  )
    throw Error("INCOMPATIBLE_CONTRACT");
  if (
    grant.profileHash !== profile.hash ||
    profile.hash !== digest(profile.body) ||
    contractHash !== grant.contractHash ||
    contractHash !== digest(effective)
  )
    throw Error("STALE_CONTRACT");
  const requiredFacets = card.facets.filter((f) => f.required).map((f) => f.name);
  if (requiredFacets.some((name) => !Object.hasOwn(q.facets, name))) throw Error("MISSING_FACET");
  if (Object.keys(q.facets).some((key) => !card.facets.some((f) => f.name === key))) throw Error("UNKNOWN_FACET");
  const registration = profile.body.candidate_registration;
  if (registration && registration.audience !== "named_judges") throw Error("SCOPE_DENIED");
  const projection = structuredClone({
    version: "ks.report-projection.v1",
    application: q.application,
    binding: q.binding,
    registryHash: DigestSchema.parse(scope.registryHash),
    transferHash: DigestSchema.parse(scope.transferHash),
    source,
    key: q.key,
    title: card.title,
    purpose: card.purpose,
    aliases: card.aliases,
    proofState: card.proofState,
    cardHash: grant.cardHash,
    profile: profile.ref,
    profileHash: profile.hash,
    contractHash,
    effective,
    requiredFacets,
    registration: registration ?? null,
    evidence: {
      coverage: "every finding",
      assertions: { min: 1, max: 128 },
      spansRequired: q.key === "ai-engineer:evidence_report@2",
      use: "restricted_candidate",
      audience: "named_judges",
      admission: "separate",
      exceptions: [],
    },
    target: card.submission,
  });
  return { projection, digest: digest(projection) };
}

/** Extra composition checks only. Keep the two existing strict wire decoders unchanged. */
export function checkCandidateBytes(resolved: ReturnType<typeof projectReport>, raw: unknown) {
  const { projection: p } = resolved;
  if (digest(p) !== resolved.digest) throw Error("STALE_PROJECTION");
  const decoded = CandidateInput.safeParse(raw);
  if (!decoded.success) {
    const [issue] = decoded.error.issues;
    if (
      decoded.error.issues.length === 1 &&
      issue?.code === "custom" &&
      issue.params?.refusal === "INCOMPLETE_EVIDENCE"
    ) {
      throw Error("INCOMPLETE_EVIDENCE");
    }
    throw decoded.error;
  }
  const input = decoded.data;
  if (input.contentType !== p.key) throw Error("INCOMPATIBLE_PROFILE");
  if (!input.body.isWellFormed() || Buffer.byteLength(input.body, "utf8") > p.effective.max_bytes)
    throw Error("BUDGET_EXHAUSTED");
  return input;
}
