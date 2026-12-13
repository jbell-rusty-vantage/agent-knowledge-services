import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { connectInProcess } from "../apps/mcp/src/tests/in-process-client.ts";
import { decisionLab, double, offer } from "./decision-lab.mjs";
const payload = {
  state: "Prepare the SDK limit change and resolve the offering.",
  questions: [
    { id: "dated_fact", text: "Track the value across effective and knowledge dates?" },
    { id: "entity", text: "Resolve the offering identifier?" },
  ],
};
const proof = { success: [], failures: [], unqualified: ["source classification", "duplicate triage", "gap flags"] };
for (const route of ["jev", "openai-decisions"]) {
  let calls = 0;
  const setup = (modify = (r) => r, timeoutMs) =>
    decisionLab({
      id: "q1",
      payload,
      route,
      timeoutMs,
      send(arm, data) {
        calls++;
        assert.deepEqual(data, payload);
        return modify(double(arm, data, () => 0.8));
      },
    });
  const lab = setup();
  const { server, cli, http } = lab.surfaces();
  const { client, close } = await connectInProcess(server);
  try {
    const tools = (await client.listTools()).tools;
    assert.deepEqual(tools[0].inputSchema.properties.input.properties.route.enum, ["jev", "openai-decisions"]);
    const request = () =>
      new Request("https://fixture.invalid/knowledge/transform_decide", {
        method: "POST",
        body: JSON.stringify(lab.input),
      });
    const mcp = () =>
      client.callTool({ name: "knowledge_transform", arguments: { operation: "transform.decide", input: lab.input } });
    const result = await (await http(request())).json();
    assert.equal(result.route, route);
    assert.deepEqual(await cli(["ks", "transform", "decide", JSON.stringify(lab.input)]), result);
    assert.deepEqual(JSON.parse((await mcp()).content[0].text), result);
    assert.equal(calls, 1);
    proof.success.push(result);
    lab.grant.egress = [];
    assert.deepEqual((await client.listTools()).tools, []);
    assert.equal((await mcp()).content[0].text, "FORBIDDEN");
    assert.equal((await http(request())).status, 403);
    assert.equal(calls, 1);
  } finally {
    await close();
  }
  const bad = async (l, code, change = {}) => {
    const start = calls;
    await assert.rejects(l.run({ ...l.input, ...change }), (e) => e.code === code);
    proof.failures.push({ route, code, dispatches: calls - start });
  };
  for (const change of [
    { compute: false },
    { egress: [] },
    { verified: false },
    { pins: {} },
    { purpose: "other" },
    { principal: "" },
  ]) {
    const l = setup();
    Object.assign(l.grant, change);
    await bad(l, "FORBIDDEN");
  }
  const cancelled = setup();
  cancelled.grant.cancelled = true;
  await bad(cancelled, "CANCELLED");
  await bad(setup(), "SPEND_DENIED", { budget: 0 });
  await bad(setup(), "FORBIDDEN", { payload: { ...payload, state: "unapproved text" } });
  for (const qs of [
    [],
    Array(33).fill(payload.questions[0]),
    [payload.questions[0], payload.questions[0]],
    [{ id: "bad!", text: "q" }],
    [{ id: "bad", text: "x".repeat(1201) }],
  ])
    await bad(setup(), "INVALID_CONTRACT", { payload: { ...payload, questions: qs } });
  await bad(setup(), "INVALID_CONTRACT", { payload: { ...payload, state: "x".repeat(4001) } });
  assert.equal(calls, 1);
  for (const model of [null, "wrong"]) {
    await bad(
      setup((r) => ({ ...r, observed: model })),
      "MODEL_UNVERIFIED",
    );
    await bad(
      setup((r) => ({ ...r, body: { ...r.body, [route === "jev" ? "returnedModel" : "model"]: model } })),
      "MODEL_UNVERIFIED",
    );
  }
  for (const answers of route === "jev"
    ? [
        {},
        { entity: { type: "noul", noul: 2 } },
        { entity: { type: "noul", noul: 1 }, dated_fact: { type: "noul", noul: 1 }, extra: { type: "noul", noul: 0 } },
      ]
    : [
        [],
        [{ name: "entity", probability: 2 }],
        Array(2).fill({ name: "entity", probability: 0 }),
        ["entity", "dated_fact", "extra"].map((name) => ({ name, probability: 1 })),
      ]) {
    await bad(
      setup((r) => ({ ...r, body: { ...r.body, answers } })),
      "INVALID_OUTPUT",
    );
  }
  const lost = setup((r) => ({ ...r, cost: null }));
  const start = calls;
  await bad(lost, "COST_UNCERTAIN");
  await bad(lost, "RECONCILE_FIRST");
  const [entry] = lost.ledger.snapshot();
  lost.ledger.reconcile(entry.key, entry.digest, 1, null);
  await bad(lost, "COST_UNCERTAIN");
  assert.equal(calls - start, 1);
  const timeout = setup(() => new Promise(() => {}), 5);
  await bad(timeout, "TIMEOUT");
  await bad(timeout, "RECONCILE_FIRST");
  const cancel = setup((r) => {
    cancel.grant.cancelled = true;
    return r;
  });
  await bad(cancel, "CANCELLED");
  assert.equal(cancel.ledger.snapshot()[0].cost, 1);
}
assert.deepEqual(proof.success[0].results, proof.success[1].results);
for (const [file, data] of [
  ["packages/contracts/versions/decision-lab.json", offer],
  ["fixtures/checkpoint-3/decisions.json", proof],
]) {
  if (process.argv.includes("--record")) writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
  assert.deepEqual(JSON.parse(readFileSync(file)), data);
}
console.log("Two simulated routes, three surfaces, one dispatch each.", proof.failures.length, "negative cases.");
