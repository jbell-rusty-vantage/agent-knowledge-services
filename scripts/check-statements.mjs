import assert from "node:assert/strict";
import { planStatement } from "../packages/knowledge-db/src/ingestion/statement.ts";
import { planCypher } from "../packages/bindings/biotech-graph/src/statement.ts";

const policy = {
  writeList: { "api.record_claim": ["text", "text", "text", "jsonb"] },
  excludedSchemas: ["private"],
  verificationRelations: ["evidence.verification"],
};
const call = "api.record_claim('k','assertion','Scope; it''s explicit','[]'::jsonb)";
const input = `SELECT ${call}`;
const plan = await planStatement(input, policy);
assert.deepEqual(plan, {
  accepted: true,
  routine: "api.record_claim",
  query: 'SELECT "api"."record_claim"($1::text, $2::text, $3::text, $4::jsonb) AS result',
  values: ["k", "assertion", "Scope; it's explicit", "[]"],
});
const cases = [
  ["DROP TABLE evidence.claim", "schema_change"],
  ["SELECT FROM", "parse"],
  [`${input}; SELECT 1`, "parse"],
  [`${input} FROM private.notes`, "outside_effect"],
  [`SELECT ${call.replace("'k'", "lower('k')")}`, "outside_effect"],
  ["UPDATE evidence.verification SET decision=true", "verification_state"],
  ["INSERT INTO auth.accounts DEFAULT VALUES", "other_owner"],
  ["INSERT INTO mission_control.unit DEFAULT VALUES", "other_owner"],
  ["DELETE FROM evidence.claim", "outside_write_list"],
  [`SELECT ${call.replace("api.", "auth.")}`, "other_owner"],
  [input.replace("record_claim", "other"), "outside_write_list"],
  [`SELECT ${call} UNION SELECT ${call}`, "outside_effect"],
  [`WITH x AS (SELECT 1) ${input}`, "outside_effect"],
  [input + String.fromCharCode(0), "parse"],
];
for (const [sql, rule] of cases) assert.deepEqual(await planStatement(sql, policy), { accepted: false, rule }, sql);
const edge = "MATCH (a:Edition {id:$edition}), (b:Source {id:$source}) MERGE (a)-[:CITES]->(b)";
assert.deepEqual(planCypher(`/* review */ ${edge}`, { edge }), { accepted: true, template: "edge", query: edge });
for (const query of [
  edge.replace("CITES", "SUPPORTS"),
  edge.replace("Edition", "Trial"),
  edge.replace("->", "-"),
  edge.replace("$source", "$other"),
  `${edge} RETURN b`,
  `${edge}; RETURN 1`,
  "CREATE INDEX FOR (n:Source) ON (n.id)",
  "MATH (n",
  "CALL db.labels()",
]) {
  assert.equal(planCypher(query, { edge }).accepted, false, query);
}
console.log("Two accepted parser plans, 14 SQL and nine Cypher refusals");
