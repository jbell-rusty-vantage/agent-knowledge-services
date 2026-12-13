import { data } from "./qualifiers.generated.js";
import { fields } from "./fields.js";
import { z } from "zod";
import { ShortTextSchema } from "../records/common.js";
import { NullableTextSchema, baseQualifierShape } from "./base.js";

/** Educational / AI Engineer learning rubric qualifiers (VERIFICATION.md §4). Pedagogy is not evidence truth. */
export const EDUCATION_PROFILE = data.education.profile;
export const EDUCATION_RUBRIC_VERSION = data.education.rubric;

export const EducationQualifiersSchema = z.strictObject({
  profile: z.literal(EDUCATION_PROFILE),
  ...baseQualifierShape,
  ...fields(data.education.nullableText, NullableTextSchema),
  ...fields(data.education.textList, z.array(ShortTextSchema)),
  ...fields(data.education.flags, z.boolean()),
  ...fields(data.education.example, z.enum(data.education.example.exampleStatus)),
});
export type EducationQualifiers = z.infer<typeof EducationQualifiersSchema>;
