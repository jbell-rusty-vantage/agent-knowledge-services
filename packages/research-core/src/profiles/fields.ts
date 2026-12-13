import type { z } from "zod";

/** Retain exact field names in the archived v2 decoders, with the field sets owned by the profile. */
export function fields<T extends Record<string, unknown>, S extends z.ZodType>(spec: T, schema: S) {
  return Object.fromEntries(Object.keys(spec).map((key) => [key, schema])) as { [K in keyof T]: S };
}
