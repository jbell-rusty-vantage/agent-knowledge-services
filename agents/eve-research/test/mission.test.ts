import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MissionSpec, parseMissionMarker, missionMarker, resolveSecretTemplate, effectiveWindowTokens } from "../agent/lib/mission-schema.ts";
import { estimateCostUsd, nativeAnthropicId, PRICES } from "../agent/lib/models.ts";

for (const f of ["smoke.json", "consumer-diagnostics-8.json", "supplement-companies-15.json", "r2-dx-adjudication.json", "r2-supplement-science.json"]) {
  test(`fixture ${f} is a valid mission spec`, () => {
    const spec = MissionSpec.parse(JSON.parse(readFileSync(new URL(`../fixtures/${f}`, import.meta.url), "utf8")));
    assert.ok(spec.successCriteria.length > 0);
    for (const r of spec.roles) assert.match(r.name, /^[a-z]/);
  });
}

test("mission marker round-trips with and without a role", () => {
  assert.deepEqual(parseMissionMarker(`x ${missionMarker("m-1", "verifier")} y`), { missionId: "m-1", role: "verifier" });
  assert.deepEqual(parseMissionMarker(JSON.stringify({ input: missionMarker("m-1") })), { missionId: "m-1", role: undefined });
  assert.equal(parseMissionMarker("no marker"), null);
});

test("secret templates resolve only allowlisted names", () => {
  const env = { A_KEY: "secret", B_KEY: "other" };
  assert.equal(resolveSecretTemplate("https://x/?k=${A_KEY}", env, new Set(["A_KEY"])), "https://x/?k=secret");
  assert.throws(() => resolveSecretTemplate("${B_KEY}", env, new Set(["A_KEY"])), /not in EVE_ALLOWED_SECRET_ENVS/);
});

test("compaction point maps to the window eve plans against", () => {
  const spec = MissionSpec.parse(JSON.parse(readFileSync(new URL("../fixtures/smoke.json", import.meta.url), "utf8")));
  assert.equal(Math.round(effectiveWindowTokens(spec) * 0.7), 60000);
});

test("token-priced cost estimate and native model ids", () => {
  assert.equal(nativeAnthropicId("anthropic/claude-sonnet-5.5"), "claude-sonnet-5-5");
  const p = PRICES["anthropic/claude-sonnet-5.5"]!;
  const c = estimateCostUsd({ inputTokens: 1_000_000, cacheReadTokens: 500_000, cacheWriteTokens: 0, outputTokens: 100_000 }, p);
  assert.ok(Math.abs(c - (0.5 * 2 + 0.5 * 0.1 + 0.1 * 10)) < 1e-9);
});
