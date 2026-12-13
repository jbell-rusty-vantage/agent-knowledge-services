import { data } from "./qualifiers.generated.js";
import { fields } from "./fields.js";
import { z } from "zod";
import { NullableTextSchema, baseQualifierShape } from "./base.js";

/** Engineering / AI Engineer research rubric qualifiers (VERIFICATION.md §4 domain rubric table). */
export const ENGINEERING_PROFILE = data.engineering.profile;
export const ENGINEERING_RUBRIC_VERSION = data.engineering.rubric;

export const EngineeringQualifiersSchema = z.strictObject({
  profile: z.literal(ENGINEERING_PROFILE),
  ...baseQualifierShape,
  ...fields(data.engineering.nullableText, NullableTextSchema),
  ...fields(
    data.engineering.commit,
    z
      .string()
      .regex(/^[0-9a-f]{40}$/)
      .nullable(),
  ),
});
export type EngineeringQualifiers = z.infer<typeof EngineeringQualifiersSchema>;
