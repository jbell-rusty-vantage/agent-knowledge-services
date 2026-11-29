import { summarizeProposals } from "../agent/lib/plan-summary.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MissionSpec, scopedCredential } from "../agent/lib/mission-schema.ts";
import { localRole, slotName } from "../agent/lib/contract-schema.ts";

const fixture = JSON.parse(readFileSync(new URL("../fixtures/contract-proof-a.json", import.meta.url), "utf8"));
test("a contract exposes only the selected slot with its own model, skill and MCP server", () => {
  const spec = MissionSpec.parse(fixture);
  const role = localRole(spec, "agent_1")!;
  assert.equal(role.model.id, "openai/gpt-6.2-sol");
  assert.equal(role.skills.length, 1);
  assert.equal(role.mcpServers[0]?.name, "docs");
  assert.deepEqual(spec.mcpServers, []);
  assert.deepEqual(spec.skills, []);
  assert.equal(localRole(spec, "agent_2"), undefined);
  assert.equal(localRole(spec, "graph-steward"), undefined);
});
test("remote roles bind distinct files and reject local-only settings", () => {
  const remote = {
    kind: "remote",
    name: "peer",
    description: "Separate Eve deployment",
    url: "https://peer.example.com",
    tokenEnv: "PEER_TOKEN",
  };
  assert.equal(slotName(MissionSpec.parse({ ...fixture, subagents: [remote] }).subagents[0]!, 0), "remote_1");
  assert.throws(() => MissionSpec.parse({ ...fixture, subagents: [{ ...remote, skills: [] }] }));
});
test("invalid contracts fail admission", () => {
  for (const override of [
    { schemaVersion: "eve-agent-contract.v2" },
    { modelProvider: "anthropic" },
    { subagents: [fixture.subagents[0], fixture.subagents[0]] },
    { mcpServers: [{ ...fixture.subagents[0].mcpServers[0], headers: { authorization: "literal" } }] },
    {
      skills: [
        {
          name: "example",
          description: "A packaged text skill",
          content: "Read its bundled evidence file.",
          files: { "a/../x": "invalid" },
        },
      ],
    },
    { openApiServers: [] },
    { readMissions: ["../another"] },
    { tools: ["graph_cypher_delete"] },
  ])
    assert.equal(MissionSpec.safeParse({ ...fixture, ...override }).success, false, JSON.stringify(override));
});

test("credentials require both a name and an exact destination origin", () => {
  const env = {
    EVE_ALLOWED_SECRET_ENVS: "TEST_TOKEN",
    TEST_TOKEN: "fixture",
    EVE_SECRET_ORIGINS: JSON.stringify({ TEST_TOKEN: ["https://service.example"] }),
  };
  assert.equal(scopedCredential("TEST_TOKEN", "https://service.example/mcp", env), "fixture");
  assert.throws(() => scopedCredential("TEST_TOKEN", "https://service.example.invalid", env));
  assert.throws(() => scopedCredential("TEST_TOKEN", "https://service.example:444/mcp", env));
  assert.throws(() =>
    scopedCredential("TEST_TOKEN", "https://service.example", { ...env, EVE_ALLOWED_SECRET_ENVS: "" }),
  );
});

test("partial graph plans retain the identity and repair reason of every held proposal", () => {
  const admitted = Array.from({ length: 61 }, (_, i) => ({
    kind: "node.upsert",
    proposalId: "p" + i,
    disposition: "admitted",
  }));
  const held = {
    kind: "edge.assert",
    proposalId: "sponsor",
    disposition: "rejected",
    reasons: ["ASSERTER_TYPE_INVALID"],
    warnings: [],
  };
  const summary = summarizeProposals([...admitted, held]);
  assert.equal(summary.length, 62);
  assert.deepEqual(summary.at(-1), {
    op: "edge.assert",
    ref: "sponsor",
    outcome: "rejected",
    reasons: ["ASSERTER_TYPE_INVALID"],
    warnings: [],
  });
});
