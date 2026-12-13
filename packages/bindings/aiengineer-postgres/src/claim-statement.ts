import { z } from "zod";
import {
  type PathJournal,
  type StatementPort,
  type Delta,
  type Proposal,
  type PathSql,
  stop,
  hash,
  Investigation,
  type InvestigationProfile,
} from "@aiengineer/knowledge-db/path";
import { planStatement, type RoutinePolicy } from "@aiengineer/knowledge-db/statement";
const policy: RoutinePolicy = {
  writeList: { "api.record_claim": ["text", "text", "text", "jsonb"] },
  verificationRelations: ["verification.probe_verdict", "verification.use_admission"],
  excludedSchemas: ["ks_path"],
};
const outcome = z.object({
  claim_id: z.uuid(),
  receipt_id: z.uuid(),
  created: z.boolean(),
  locator_ids: z.array(z.uuid()),
  status: z.string(),
  replayed: z.boolean().optional(),
});
const anchor = z.strictObject({ capture_id: z.uuid(), node_id: z.uuid(), quote: z.string().min(1).max(1800) });
type Anchor = z.infer<typeof anchor>;
export type ClaimSupport = {
  question: string;
  verificationId: string;
  judgmentId: string;
  captureDigest: string;
  statement: string;
  revision: string | null;
  contentType: string | null;
};
export type ClaimAuthorization = (
  j: PathJournal,
  producer: string,
  source: Anchor,
  proposal: Proposal,
) => Promise<ClaimSupport | undefined>;

const databaseRow = z.object({ relation: z.string(), item: z.record(z.string(), z.unknown()) });
type Change = Delta["changes"][number];
function normalize(rows: z.infer<typeof databaseRow>[]): Change[] {
  // Each generated primary key gets a stable alias. Do not replace IDs in
  // statement/quote strings or suppress any other business value.
  const keys = new Map<string, string>();
  for (const row of rows) {
    if (typeof row.item.id === "string") keys.set(row.item.id, `@new:${row.relation}`);
  }
  const visit = (name: string, value: unknown): unknown => {
    if (typeof value === "string" && /(^id$|_id$|_ids$)/.test(name)) return keys.get(value) ?? value;
    if (Array.isArray(value)) return value.map((v) => visit(name, v));
    if (value && typeof value === "object")
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, visit(k, v)]));
    return value;
  };
  return rows.map(({ relation, item }) => {
    const after: Record<string, string | boolean | number | null> = {};
    for (const [k, v] of Object.entries(item)) {
      if (["created_at", "updated_at", "applied_at"].includes(k) && v !== null) {
        after[k] = "@transaction";
        continue;
      }
      const x = visit(k, v);
      if (x === null || typeof x === "boolean" || typeof x === "number") after[k] = x;
      else {
        const text = typeof x === "string" ? x : JSON.stringify(x);
        after[k] = text.length > 2000 ? hash(x) : text;
      }
    }
    return { name: relation, op: "insert" as const, before: null, after };
  });
}
export async function knowledgeHead(db: PathSql) {
  const row = (await db.query("select knowledge_seq::text as head from api.knowledge_head()")).rows[0];
  return z.string().min(1).parse(row?.head);
}
function parseAnchor(value: string) {
  try {
    return z.tuple([anchor]).parse(JSON.parse(value))[0];
  } catch {
    return stop("INVALID_CONTRACT", "anchor");
  }
}
export function claimStatements(investigation: InvestigationProfile, authorize: ClaimAuthorization): StatementPort {
  return {
    language: "sql",
    slicer: "governed-claims",
    bindingHash: hash({ policy, revision: 1 }),
    checksHash: hash(["new-proposal", "exact-span", "judged", "current-revision", "native-targets", 1]),
    head: knowledgeHead,
    async lockHead(db, head) {
      await db.query("select temporal.lock_knowledge_head($1::bigint)", [head]);
    },
    async inspect(input) {
      const plan = await planStatement(input.statement, policy);
      if (!plan.accepted)
        return [{ rule: plan.rule, at: "statement", what: "Only the governed literal claim call is admitted." }];
      return [];
    },
    async execute(j, input, producer) {
      const plan = await planStatement(input.statement, policy);
      if (!plan.accepted) stop("FORBIDDEN", "write_list");
      const source = parseAnchor(plan.values[3] ?? "");
      const proof = await authorize(j, producer, source, input);
      let exact = false,
        judged = false;
      if (proof) {
        const check = await new Investigation(j, investigation).requireSupport(proof.verificationId, proof.question);
        const judgement = await j.find(proof.judgmentId, "evaluate.judge");
        exact = check.quote === source.quote && check.span.digest === proof.captureDigest;
        judged =
          judgement.subject === proof.verificationId &&
          judgement.purpose === j.caller.purpose &&
          judgement.data.proposition === proof.statement &&
          judgement.response.support === true &&
          judgement.response.attribution === true &&
          judgement.response.judge !== producer;
      }
      await j.db.query("set local role ks_path_claim");
      const raw = await j.db.query(plan.query, plan.values);
      const result = outcome.parse(raw.rows[0]?.result);
      await j.db.query("set local role ks_path_writer");
      const effective = result.replayed
        ? []
        : (
            await j.db.query("select * from ks_path.claim_rows($1) order by relation,item->>'ordinal'", [
              result.receipt_id,
            ])
          ).rows;
      const changes = normalize(z.array(databaseRow).parse(effective));
      const names = new Set(changes.map((row) => row.name));
      const checks = [
        ["new-proposal", result.created && result.status === "proposed" && !result.replayed],
        ["exact-span", exact],
        ["judged", judged && proof?.statement === plan.values[2] && plan.values[1] === "assertion"],
        [
          "native-targets",
          [
            "evidence.claim",
            "evidence.claim_evidence_link",
            "orchestration.operation_receipt",
            "orchestration.operation_receipt_target",
            "orchestration.operation_intent",
          ].every((name) => names.has(name)),
        ],
      ] as const;
      const rowChecks = checks.map(([rule, ok]) => ({
        rule,
        id: rule,
        rowKey: source.capture_id,
        path: source.node_id,
        outcome: ok,
        ...(proof ? { evidenceRef: proof.judgmentId } : {}),
      }));
      const postconditions = input.serves
        ? [
            {
              name: "current-revision",
              ok: proof?.revision === input.serves.outputRevision && proof?.contentType === input.serves.contentType,
              what: "The accepted output revision serves this exact statement.",
            },
          ]
        : [];
      return { reference: result.receipt_id, changes, rowChecks, postconditions };
    },
  };
}
