import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { test } from "node:test";
import { generateText } from "ai";
import { defineAgent } from "eve";
import { MissionSpec } from "../agent/lib/mission-schema.ts";
import { contractModelId, directModelKeys, leadModel } from "../agent/lib/models.ts";

const fixture = JSON.parse(readFileSync(new URL("../fixtures/contract-proof-a.json", import.meta.url), "utf8"));
const require = createRequire(import.meta.url);
const eve = dirname(require.resolve("eve"));
const { normalizeDynamicSubagentAgentConfig } = require(resolve(eve, "runtime/subagents/dynamic-agent-config.js"));
const { resolveRuntimeModelReference } = require(resolve(eve, "runtime/agent/resolve-model.js"));

test("a contract selects the direct transport separately for the lead and each visible local slot", () => {
  const input = structuredClone(fixture);
  input.model.route = "direct-anthropic";
  const spec = MissionSpec.parse(input);
  assert.deepEqual([...directModelKeys(spec)], ["ANTHROPIC_API_KEY"]);
  input.subagents[1].model.route = "direct-openai"; // hidden
  assert.deepEqual([...directModelKeys(MissionSpec.parse(input))], ["ANTHROPIC_API_KEY"]);
  input.subagents[0].model.route = "direct-openai";
  assert.deepEqual([...directModelKeys(MissionSpec.parse(input))], ["ANTHROPIC_API_KEY", "OPENAI_API_KEY"]);
  input.model.route = "direct-openai"; // Anthropic ID
  assert.equal(MissionSpec.safeParse(input).success, false);
  assert.equal(contractModelId(MissionSpec.parse(fixture).model), fixture.model.id);
});

test("lead models and restored Eve child references send only the selected provider's credential", async (t) => {
  const hosts = { openai: "api.openai.com", anthropic: "api.anthropic.com" };
  const seen: string[] = [];
  const credentials = { OPENAI_API_KEY: "test-openai", ANTHROPIC_API_KEY: "test-anthropic" };
  const prior = { OPENAI_API_KEY: process.env.OPENAI_API_KEY, ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY };
  Object.assign(process.env, credentials);
  t.after(() => {
    for (const [key, value] of Object.entries(prior)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  t.mock.method(globalThis, "fetch", async (url: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(url, init);
    const { hostname, pathname } = new URL(request.url);
    const body = await request.json();
    if (hostname === hosts.openai) {
      assert.equal(pathname, "/v1/responses");
      assert.equal(body.model, "gpt-6.2-sol");
      assert.equal(request.headers.get("authorization"), "Bearer test-openai");
      assert.equal(request.headers.get("x-api-key"), null);
    } else {
      assert.equal(hostname, hosts.anthropic);
      assert.equal(pathname, "/v1/messages");
      assert.equal(body.model, "claude-sonnet-5-5");
      assert.equal(request.headers.get("x-api-key"), "test-anthropic");
      assert.equal(request.headers.get("authorization"), null);
    }
    seen.push(hostname);
    return Response.json({ error: { message: "intercepted provider request" } }, { status: 401 });
  });
  await Promise.all((["direct-openai", "direct-anthropic"] as const).map(async (route) => {
    const id = route === "direct-openai" ? "openai/gpt-6.2-sol" : "anthropic/claude-sonnet-5.5";
    const choice = { id, route, reasoning: "low" } as const;
    const model = contractModelId(choice);
    const config = await normalizeDynamicSubagentAgentConfig({
      name: "agent_1",
      value: defineAgent({ description: "Contract-defined child", model, modelContextWindowTokens: 64000 }),
    });
    const durable = JSON.parse(JSON.stringify(config.model));
    const restored = await resolveRuntimeModelReference(durable);
    for (const target of [leadModel(choice), restored]) {
      await assert.rejects(generateText({ model: target, prompt: "Routing check", maxRetries: 0 }), { statusCode: 401 });
    }
    const ordinary = globalThis.AI_SDK_DEFAULT_PROVIDER!.languageModel(id);
    assert.match(ordinary.provider, /gateway/);
  }));
  assert.deepEqual(seen.sort(), [hosts.anthropic, hosts.anthropic, hosts.openai, hosts.openai]);
});
