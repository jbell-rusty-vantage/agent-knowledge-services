import { createHash } from "node:crypto";
import { models, parseJevResult, parseOpenAiResult, predicateInput } from "./bounded-decisions.ts";
export const digest = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const fail = (code) => {
  throw Object.assign(new Error(code), { code });
};
export const task = "schema-relevance@1";
export const routes = ["jev", "openai-decisions", "openai-responses"];
export function routeAllowed(grant, arm) {
  return (
    routes.includes(arm) &&
    grant.purpose === task &&
    grant.compute === true &&
    grant.egress?.includes(arm) &&
    grant.pins?.[arm] === models[arm] &&
    (arm !== "openai-responses" || grant.reference === true)
  );
}
// Only accept the exact context and predicates prepared by a trusted host.
// The caller can narrow the budget but cannot supply identity or authorize a transfer.
export function decisionOperation({ ledger, access, approved, send, proveModel, timeoutMs = 1000 }) {
  return async (raw) => {
    const { route, mode, budget, version, payload, ...extra } = raw ?? {};
    const parsed = predicateInput.safeParse(payload);
    if (
      !parsed.success ||
      Object.keys(extra).length ||
      version !== task ||
      !routes.includes(route) ||
      !["request", "require"].includes(mode) ||
      !Number.isSafeInteger(budget) ||
      budget < 0
    )
      fail("INVALID_CONTRACT");
    const input = parsed.data;
    const inputDigest = digest(input);
    const grant = access();
    const key = digest([grant.tenant, grant.principal, grant.logicalId]);
    const model = models[route];
    const authorize = () => {
      const g = access();
      if (g.cancelled) fail("CANCELLED");
      if (
        !g.tenant ||
        !g.principal ||
        !g.logicalId ||
        digest([g.tenant, g.principal, g.logicalId]) !== key ||
        !routeAllowed(g, route) ||
        !approved(g, inputDigest) ||
        g.verified !== true
      )
        fail("FORBIDDEN");
      if (!Number.isSafeInteger(g.reserve) || g.reserve < 0 || g.reserve > budget || g.reserve !== grant.reserve)
        fail("SPEND_DENIED");
    };
    return ledger.run({
      key,
      digest: digest([version, inputDigest, route, model, mode, budget]),
      maximum: grant.reserve,
      authorize,
      async dispatch() {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
          return await Promise.race([
            send(route, structuredClone(input), controller.signal),
            new Promise((_, reject) =>
              controller.signal.addEventListener(
                "abort",
                () => reject(Object.assign(Error("TIMEOUT"), { code: "TIMEOUT" })),
                { once: true },
              ),
            ),
          ]);
        } finally {
          clearTimeout(timer);
        }
      },
      decode(receipt) {
        const { body, observed, latencyMs, usage, cost } = receipt;
        proveModel(model, observed);
        proveModel(model, route === "jev" ? body?.returnedModel : body?.model);
        if (!Number.isFinite(latencyMs) || latencyMs < 0 || Buffer.byteLength(JSON.stringify(body)) > 524288)
          fail("INVALID_OUTPUT");
        let parsedResult;
        try {
          parsedResult = route === "jev" ? parseJevResult(body) : parseOpenAiResult(body, route === "openai-decisions");
        } catch {
          fail("INVALID_OUTPUT");
        }
        const { values } = parsedResult;
        if (
          Object.keys(values).length !== input.questions.length ||
          !input.questions.every((q) => Object.hasOwn(values, q.id))
        )
          fail("INVALID_OUTPUT");
        return {
          version,
          route,
          mode,
          model,
          observed,
          attempt: 1,
          logicalKey: key,
          inputDigest,
          latencyMs,
          usage: usage ?? null,
          cost,
          reason: route === "openai-responses" ? "explicit boolean comparison" : "approved bounded relevance",
          authority: "suggestions only",
          results: input.questions.map((q) => ({
            id: q.id,
            questionDigest: digest(q),
            ...(typeof values[q.id] === "boolean" ? { choice: values[q.id] } : { probability: values[q.id] }),
          })),
        };
      },
    });
  };
}
