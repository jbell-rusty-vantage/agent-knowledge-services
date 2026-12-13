import { readFileSync } from "node:fs";
import { AttemptLedger, proveModel } from "../packages/host/src/knowledge-operation/attempt-ledger.mjs";
import { models } from "../packages/jev/src/bounded-decisions.ts";
import { decisionOperation, digest, routes, task, routeAllowed } from "../packages/jev/src/governed.mjs";
import { decisionSurfaces } from "../apps/mcp/src/tests/decision-candidate.mjs";
const load = (v) => JSON.parse(readFileSync(`packages/contracts/versions/${v}.json`));
const old = load("1.0.0").document.find((r) => r.id === "transform.decide");
const properties = {
  version: { const: task },
  route: { enum: routes },
  mode: { enum: ["request", "require"] },
  budget: { type: "integer", minimum: 0 },
  payload: old.input,
};
export const offer = {
  ...old,
  base: load("1.1.0").registryHash,
  status: "lab proposal",
  routes,
  bindings: [
    ...old.bindings,
    {
      host: "lab",
      id: "transform.decide",
      api: ["POST /knowledge/transform_decide"],
      cli: ["ks transform decide"],
      mcp: ["knowledge_transform"],
    },
  ],
  mcp: "knowledge_transform",
  exclusion: null,
  handler: "decisionOperation",
  bounds: "approved predicates only",
  input: { type: "object", properties, required: Object.keys(properties), additionalProperties: false },
  result: {
    type: "object",
    required: [
      "version",
      "route",
      "model",
      "observed",
      "attempt",
      "logicalKey",
      "inputDigest",
      "latencyMs",
      "usage",
      "cost",
      "results",
      "authority",
    ],
  },
};
export function double(arm, input, score) {
  const answers = input.questions.map((q) => ({ name: q.id, probability: score(q, input.state) }));
  const usage = {
    input_tokens: Math.ceil(Buffer.byteLength(JSON.stringify(input)) / 4),
    output_tokens: answers.length * 4,
  };
  const body =
    arm === "jev"
      ? {
          returnedModel: models[arm],
          answers: Object.fromEntries(answers.map((a) => [a.name, { type: "noul", noul: a.probability }])),
        }
      : arm === "openai-decisions"
        ? { model: models[arm], answers, usage }
        : {
            model: models[arm],
            usage,
            output: [
              {
                content: [
                  {
                    type: "output_text",
                    text: JSON.stringify(Object.fromEntries(answers.map((a) => [a.name, a.probability >= 0.5]))),
                  },
                ],
              },
            ],
          };
  return { observed: models[arm], body, usage, cost: 1, latencyMs: 2 };
}
export function decisionLab({ id, payload, route, send, ledger = new AttemptLedger(1), timeoutMs, reference = false }) {
  const grant = {
    tenant: "A",
    principal: "lab",
    logicalId: id,
    compute: true,
    purpose: task,
    egress: [...routes],
    pins: { ...models },
    verified: true,
    reserve: 1,
    reference,
  };
  const permitted = digest(payload);
  const run = decisionOperation({
    ledger,
    access: () => grant,
    approved: (_, d) => d === permitted,
    send,
    proveModel,
    timeoutMs,
  });
  const input = { route, version: task, payload, mode: "require", budget: 1 };
  return { grant, ledger, input, run, surfaces: () => decisionSurfaces(offer, (arm) => routeAllowed(grant, arm), run) };
}
