import { z } from "zod";
import { DigestSchema, IdSchema, NameSchema, SafeIntSchema, ScopeIdSchema } from "./primitives.js";
import { OriginSchema } from "./origin.js";

// Opt-in credential profile. Keep historical v2 token, native IDs and golden vectors independent.
export const WORKFLOW_TOKEN_TYPE = "ks-knowledge-workflow+jwt";
export const WORKFLOW_PROTOCOL = "ks.knowledge_workflow.v1";
const Key = z.string().min(1).max(128);
const Revision = z.string().regex(/^[a-z][a-z0-9_-]*@[0-9][0-9a-z.]*$/);
export const WorkflowClaims = z
  .strictObject({
    typ: z.literal(WORKFLOW_TOKEN_TYPE),
    iss: NameSchema,
    aud: NameSchema,
    sub: IdSchema,
    jti: IdSchema,
    dispatchId: IdSchema,
    iat: SafeIntSchema,
    nbf: SafeIntSchema,
    exp: SafeIntSchema,
    tenant: ScopeIdSchema,
    application: NameSchema,
    binding: NameSchema,
    origin: OriginSchema,
    protocol: z.literal(WORKFLOW_PROTOCOL),
    catalog: DigestSchema,
    profile: DigestSchema,
    project: Key,
    action: z.enum([
      "describe",
      "prepare",
      "submit",
      "status",
      "cancel",
      "read",
      "usage",
      "upload",
      "download",
      "path",
    ]),
    operation: Key,
    logicalKey: Key,
    requestHash: DigestSchema,
    plan: DigestSchema,
    purpose: Key,
    address: z.string().min(1).max(900),
    revision: Key.nullable(),
    route: Key,
    principal: Key,
  })
  .refine(
    (c) =>
      c.exp > c.iat &&
      c.exp - c.iat <= 300 &&
      c.nbf >= c.iat &&
      c.nbf < c.exp &&
      c.origin.kind === "mission_invocation" &&
      c.origin.mission !== null &&
      c.origin.mission.operationAttempt > 0 &&
      c.origin.mission.executionGeneration > 0 &&
      c.tenant === c.origin.tenantId &&
      c.application === c.origin.applicationId &&
      c.iss === c.origin.issuer &&
      c.sub === c.origin.subject,
  );
export type WorkflowClaims = z.infer<typeof WorkflowClaims>;
export const WorkflowOffer = z
  .strictObject({
    id: Revision,
    operation: Key,
    kind: z.enum(["read", "compute", "propose"]),
    nested: z.array(z.enum(["read", "compute", "propose"])).max(16),
    placements: z
      .array(z.enum(["input", "stage", "tool"]))
      .min(1)
      .max(3),
    params: z.record(Key, z.enum(["string", "integer", "boolean", "path"])),
    output: z.strictObject({
      name: NameSchema,
      mediaType: z.literal("text/plain"),
      maxBytes: z.int().min(1).max(1000000),
    }),
    routes: z.array(Key).min(1).max(16),
    capability: Key,
    contract: DigestSchema,
  })
  .refine((o) => {
    const rank = { read: 0, compute: 1, propose: 2 };
    return o.nested.every((k) => rank[k] <= rank[o.kind]) && !(o.placements.includes("input") && o.kind === "propose");
  });
export type WorkflowOffer = z.infer<typeof WorkflowOffer>;
export const WorkflowCatalog = z
  .strictObject({
    version: z.literal("1.2.0"),
    protocol: z.literal(WORKFLOW_PROTOCOL),
    application: NameSchema,
    binding: NameSchema,
    installation: ScopeIdSchema,
    profile: DigestSchema,
    offers: z.array(WorkflowOffer).min(1).max(128),
  })
  .refine((c) => new Set(c.offers.map((o) => o.id)).size === c.offers.length);
export type WorkflowCatalog = z.infer<typeof WorkflowCatalog>;
export const WorkflowFile = z.strictObject({
  path: z
    .string()
    .max(300)
    .regex(/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*(\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*)*$/),
  digest: DigestSchema,
  bytes: z.int().min(0).max(1000000),
  mediaType: Key,
  terms: z.enum(["project", "display_only"]),
  classification: z.enum(["outside", "internal"]),
});
export type WorkflowFile = z.infer<typeof WorkflowFile>;
export const WorkflowInput = z.strictObject({
  binding: NameSchema,
  offer: Revision,
  params: z.record(Key, z.union([z.string().max(2000), z.boolean(), z.int()])),
  required: z.boolean(),
});
export type WorkflowInput = z.infer<typeof WorkflowInput>;
