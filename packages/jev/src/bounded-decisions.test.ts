import { afterEach, expect, it, vi } from "vitest";
import { evaluatePredicates } from "./bounded-decisions.js";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const input = { state: "Public fixture", questions: [{ id: "row", text: "Is the row named?" }] };

it("rejects duplicate predicates before making a billed request", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  await expect(
    evaluatePredicates("openai-decisions", { ...input, questions: [...input.questions, ...input.questions] }),
  ).rejects.toThrow();
  expect(fetch).not.toHaveBeenCalled();
});

it("requires a complete, bounded result with matching IDs", async () => {
  vi.stubEnv("OPENAI_API_KEY", "test");
  const fetch = vi
    .fn()
    .mockResolvedValue(
      Response.json({ answers: [{ name: "other", probability: 0.75 }], usage: { input_tokens: 5, output_tokens: 0 } }),
    );
  vi.stubGlobal("fetch", fetch);
  await expect(evaluatePredicates("openai-decisions", input)).rejects.toThrow("decision IDs");
});
