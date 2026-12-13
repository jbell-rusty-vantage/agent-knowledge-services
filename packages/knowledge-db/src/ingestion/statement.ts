import { parse } from "libpg-query";
import { z } from "zod";

export type FindingRule =
  | "parse"
  | "schema_change"
  | "outside_write_list"
  | "other_owner"
  | "verification_state"
  | "outside_effect";
export type SqlAdmission =
  | { accepted: false; rule: FindingRule }
  | { accepted: true; routine: string; query: string; values: string[] };
export type RoutinePolicy = {
  readonly writeList: Readonly<Record<string, readonly ("text" | "jsonb")[]>>;
  readonly verificationRelations: readonly string[];
  readonly excludedSchemas: readonly string[];
};

const location = z.number().int();
const name = z.strictObject({ String: z.strictObject({ sval: z.string() }) });
const literal = z.strictObject({
  A_Const: z.strictObject({ sval: z.strictObject({ sval: z.string() }), location }),
});
const argument = z.union([
  literal,
  z.strictObject({
    TypeCast: z.strictObject({
      arg: literal,
      typeName: z.strictObject({
        names: z.tuple([z.strictObject({ String: z.strictObject({ sval: z.literal("jsonb") }) })]),
        typemod: z.literal(-1),
        location,
      }),
      location,
    }),
  }),
]);
const call = z.strictObject({
  SelectStmt: z.strictObject({
    targetList: z.tuple([
      z.strictObject({
        ResTarget: z.strictObject({
          val: z.strictObject({
            FuncCall: z.strictObject({
              funcname: z.tuple([name, name]),
              args: z.array(argument).min(1).max(32),
              funcformat: z.literal("COERCE_EXPLICIT_CALL"),
              location,
            }),
          }),
          location,
        }),
      }),
    ]),
    limitOption: z.literal("LIMIT_OPTION_DEFAULT"),
    op: z.literal("SETOP_NONE"),
  }),
});

function refused(rule: FindingRule): SqlAdmission {
  return { accepted: false, rule };
}

/** Parse with PostgreSQL's grammar, then lower only a single approved function
 * call with literal arguments. Never execute source text or caller identifiers.
 * The database login must also have only the allowed procedure grants. */
export async function planStatement(statement: string, policy: RoutinePolicy): Promise<SqlAdmission> {
  if (
    !statement ||
    statement.length > 200_000 ||
    statement.includes("\0") ||
    Buffer.from(statement, "utf8").toString("utf8") !== statement
  )
    return refused("parse");
  let ast: unknown;
  try {
    const parsed = await parse(statement);
    if (parsed.stmts?.length !== 1) return refused("parse");
    ast = parsed.stmts[0]?.stmt;
  } catch {
    return refused("parse");
  }
  if (!ast || typeof ast !== "object") return refused("parse");
  const command = Object.keys(ast)[0] ?? "";
  if (
    [
      "CreateStmt",
      "CreateSchemaStmt",
      "AlterTableStmt",
      "DropStmt",
      "IndexStmt",
      "CreateFunctionStmt",
      "TruncateStmt",
    ].includes(command)
  ) {
    return refused("schema_change");
  }
  // Direct DML must go through a governed function in this binding.
  const direct = z
    .record(z.string(), z.object({ relation: z.object({ schemaname: z.string(), relname: z.string() }) }))
    .safeParse(ast);
  if (direct.success) {
    const target = direct.data[command]?.relation;
    if (target) {
      if (policy.verificationRelations.includes(`${target.schemaname}.${target.relname}`))
        return refused("verification_state");
      if (deniedOwner(policy, target.schemaname)) return refused("other_owner");
    }
    return refused("outside_write_list");
  }
  const checked = call.safeParse(ast);
  if (!checked.success) return refused("outside_effect");
  const node = checked.data.SelectStmt.targetList[0].ResTarget.val.FuncCall;
  const [schema, fn] = node.funcname.map((part) => part.String.sval);
  if (!schema || !fn || deniedOwner(policy, schema)) return refused("other_owner");
  const routine = `${schema}.${fn}`;
  if (policy.verificationRelations.includes(routine)) return refused("verification_state");
  const signature = Object.hasOwn(policy.writeList, routine) ? policy.writeList[routine] : undefined;
  if (!signature || signature.length !== node.args.length) return refused("outside_write_list");
  const values: string[] = [];
  for (const [index, arg] of node.args.entries()) {
    if ("TypeCast" in arg) {
      if (signature[index] !== "jsonb") return refused("outside_effect");
      values.push(arg.TypeCast.arg.A_Const.sval.sval);
    } else {
      if (signature[index] !== "text") return refused("outside_effect");
      values.push(arg.A_Const.sval.sval);
    }
  }
  const params = signature.map((type, i) => `$${i + 1}::${type}`).join(", ");
  const quote = (id: string) => `"${id.replaceAll('"', '""')}"`;
  return { accepted: true, routine, query: `SELECT ${quote(schema)}.${quote(fn)}(${params}) AS result`, values };
}

function deniedOwner(policy: RoutinePolicy, schema: string) {
  return [
    "auth",
    "mission_control*",
    "pg_catalog",
    "information_schema",
    "knowledge_verification",
    ...policy.excludedSchemas,
  ].some((s) => (s.endsWith("*") ? schema.startsWith(s.slice(0, -1)) : schema === s));
}
