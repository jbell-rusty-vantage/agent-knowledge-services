import { createHash } from "node:crypto";
import { setTimeout as pause } from "node:timers/promises";
import { z } from "zod";
import type { JevService } from "./contracts.js";
import { readBoundedBody } from "./inputs.js";

export const decisionArms = ["jev", "openai-decisions", "openai-responses"] as const;
type Arm = (typeof decisionArms)[number];
const predicate = z
  .object({ id: z.string().regex(/^[a-z][a-z0-9_]{0,35}$/), text: z.string().min(1).max(1200) })
  .strict();
export const predicateInput = z
  .object({
    state: z.string().min(1).max(4000),
    questions: z.array(predicate).min(1).max(32),
  })
  .strict()
  .refine(
    (input) => new Set(input.questions.map((q) => q.id)).size === input.questions.length,
    "Question IDs must be unique",
  );
type Input = z.infer<typeof predicateInput>;
export const models: Readonly<Record<Arm, string>> = {
  jev: "jev-1.13.0",
  "openai-decisions": "gpt-6-luna",
  "openai-responses": "gpt-6.2-sol",
};
const usageSchema = z.object({
  input_tokens: z.number().int().nonnegative(),
  output_tokens: z.number().int().nonnegative(),
});
const probability = z.number().finite().min(0).max(1);

// Shared with the offline governed operation. Only returned model evidence counts.
export function parseJevResult(raw: unknown) {
  const result = z
    .object({
      returnedModel: z.string().min(1),
      answers: z.record(z.string(), z.object({ type: z.literal("noul"), noul: probability })),
    })
    .parse(raw);
  return {
    model: result.returnedModel,
    values: Object.fromEntries(Object.entries(result.answers).map(([id, a]) => [id, a.noul])),
  };
}

async function jevDecisions(input: Input, service?: JevService) {
  if (!service) throw Error("Jev arm requires a worker service");
  const model = models.jev;
  const questions = Object.fromEntries(
    input.questions.map((q) => [q.id, { type: "noul" as const, instructions: q.text }]),
  );
  const job = await service.submit({
    model,
    provider: "direct",
    input: { type: "inline", state: input.state },
    questions,
  });
  const deadline = Date.now() + 65000;
  while (Date.now() < deadline) {
    const current = service.get(job.id);
    if (current?.result) {
      const r = current.result;
      return { ...parseJevResult(r), usage: r.usage };
    }
    if (current?.status === "failed" || current?.status === "cancelled")
      throw Error(current.error?.code ?? current.status);
    await pause(50);
  }
  throw Error("Decision job did not finish within the caller deadline");
}

async function openAiDecisions(input: Input, arm: Exclude<Arm, "jev">) {
  if (!process.env.OPENAI_API_KEY) throw Error("Missing OPENAI_API_KEY");
  const model = models[arm];
  const specialist = arm === "openai-decisions";
  const questions = input.questions.map((q) => ({ type: "predicate", name: q.id, instructions: q.text }));
  const properties = Object.fromEntries(input.questions.map((q) => [q.id, { type: "boolean" }]));
  const body = specialist
    ? { model, input: input.state, questions }
    : {
        model,
        input: JSON.stringify({ state: input.state, questions }),
        instructions: "Answer each question using only the supplied evidence.",
        store: false,
        reasoning: { effort: "low" },
        max_output_tokens: 700,
        text: {
          format: {
            type: "json_schema",
            name: "predicates",
            strict: true,
            schema: { type: "object", additionalProperties: false, required: Object.keys(properties), properties },
          },
        },
      };
  const response = await fetch(`https://api.openai.com/v1/${specialist ? "decisions" : "responses"}`, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(60000),
    headers: { authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok || !response.body) throw Error(`OpenAI decision HTTP ${response.status}`);
  const data = JSON.parse((await readBoundedBody(response.body, 512 * 1024)).toString("utf8"));
  return parseOpenAiResult(data, specialist);
}

export function parseOpenAiResult(raw: unknown, specialist: boolean) {
  const data = z
    .object({
      model: z.string().min(1),
      usage: usageSchema,
      answers: z.unknown().optional(),
      output: z.unknown().optional(),
    })
    .parse(raw);
  const u = usageSchema.parse(data.usage);
  let values: Record<string, number | boolean>;
  if (specialist) {
    const answers = z.array(z.object({ name: z.string(), probability })).parse(data.answers);
    values = Object.fromEntries(answers.map((a) => [a.name, a.probability]));
    if (Object.keys(values).length !== answers.length) throw Error("Duplicate decision ID");
  } else {
    const output = z
      .array(z.object({ content: z.array(z.object({ type: z.string(), text: z.string().optional() })).optional() }))
      .parse(data.output);
    const content = output.flatMap((item) => item.content ?? []).find((item) => item.type === "output_text");
    values = z.record(z.string(), z.boolean()).parse(JSON.parse(content?.text ?? "null"));
  }
  return {
    values,
    model: data.model,
    usage: { inputTokens: u.input_tokens, outputTokens: u.output_tokens },
  };
}

export async function evaluatePredicates(arm: Arm, rawInput: unknown, service?: JevService) {
  const input = predicateInput.parse(rawInput);
  const started = performance.now();
  const result = arm === "jev" ? await jevDecisions(input, service) : await openAiDecisions(input, arm);
  if (
    Object.keys(result.values).length !== input.questions.length ||
    input.questions.some((q) => !Object.hasOwn(result.values, q.id))
  )
    throw Error("Returned decision IDs do not match the input");
  return {
    arm,
    inputDigest: createHash("sha256").update(JSON.stringify(input)).digest("hex"),
    latencyMs: Math.round(performance.now() - started),
    ...result,
  };
}
