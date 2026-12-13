// One installed target and the same first proposals under each timing arm.
// Scripted submissions expose mistakes, they do not estimate learning or model quality.
import assert from "node:assert/strict";
import { randomUUID as key } from "node:crypto";
import { placementGuide, hash } from "../packages/knowledge-db/dist/path.js";

export async function timingControls({ call, caller, head, anchor, submit, statement, source, literal }) {
  const scope = {
    head,
    profile: caller.pin,
    tenant: caller.tenant,
    project: caller.project,
    actor: caller.id,
    application: caller.application,
    purpose: caller.purpose,
  };
  const access = { ...scope, canPropose: true, targets: ["claim"] };
  const report = [];
  for (const timing of ["on-demand", "fields", "example"]) {
    const first = placementGuide(scope, access, "claim", timing);
    const card = placementGuide(scope, access, "claim", timing, true);
    const early = first ? Buffer.byteLength(JSON.stringify(first)) : 0;
    const controls = [
      ["valid", statement],
      ["copied", statement.replace(literal(source.quote), literal(card.example.statement))],
      ["wrong-basis", statement.replace(literal(source.quote), literal("120 requests per minute per agent."))],
      [
        "missing",
        statement.replace(literal(JSON.stringify([anchor])), literal(JSON.stringify([{ quote: anchor.quote }]))),
      ],
      [
        "extra",
        statement.replace(literal(JSON.stringify([anchor])), literal(JSON.stringify([{ ...anchor, approved: true }]))),
      ],
    ];
    let corrections = 0;
    const attempts = [];
    for (const [name, sql] of controls) {
      async function preview(text, status = 200) {
        const trial = await call("producer", "ingest.submit", { ...submit, statement: text, idempotencyKey: key() });
        assert.equal(trial.intent.state, "submitted");
        return call(
          "producer",
          "ingest.preview",
          { intentId: trial.intent.intentId, expectedHead: head },
          key(),
          status,
        );
      }
      const malformed = name === "extra" || name === "missing";
      const result = await preview(sql, malformed ? 400 : 200);
      if (malformed) assert.equal(result.code, "INVALID_CONTRACT");
      else
        assert.equal(
          result.rowChecks.every((r) => r.outcome),
          name === "valid",
        );
      const recovered = name === "valid" ? result : await preview(statement);
      assert(recovered.rowChecks.every((r) => r.outcome) && recovered.postconditions.every((p) => p.ok));
      if (name !== "valid") corrections++;
      attempts.push({ name, first: result.changeSet?.hash ?? result.code, corrected: recovered.changeSet.hash });
    }
    const bytes = early + Buffer.byteLength(JSON.stringify(card));
    assert(bytes < 4096);
    report.push({
      timing,
      earlyBytes: early,
      totalGuideBytes: bytes,
      guideLimitBytes: 4096,
      estimatedGuideTokens: Math.ceil(bytes / 4),
      modelTokens: null,
      modelCalls: 0,
      firstValid: controls.length - corrections,
      corrections,
      attempts,
    });
  }
  assert.equal(placementGuide(scope, { ...access, head: head + "-changed" }, "claim", "example"), undefined);
  return { profile: caller.pin, question: source.id, head, arms: report, digest: hash(report) };
}
