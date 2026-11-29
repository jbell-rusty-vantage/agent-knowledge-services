// Score the saved blinded answers against the frozen gold. Keep the arm key out of the model input.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const [store, out] = process.argv.slice(2);
if (!out) throw Error("Usage: node scripts/compose-control-grader.mjs MISSION_ROOT OUTPUT_DIRECTORY");
const jsonl = (f) => readFileSync(f, "utf8").trim().split(/\r?\n/).map(JSON.parse);
for (const [cohort, prior] of [
  ["dx", "r2-dx-adjudication-2026-11"],
  ["science", "r2-supplement-science-2026-11"],
]) {
  const answers = ["r1", "r2"].map(
    (a) =>
      new Map(
        jsonl(join(store, "r3-control-" + cohort + "-" + a + "-20261123", "artifacts", "answers.jsonl")).map((x) => [
          x.qid,
          x,
        ]),
      ),
  );
  const key = [],
    rows = [];
  for (const q of jsonl("results/" + prior + "/retrieval/questions.jsonl")) {
    const qid = q.id ?? q.questionId;
    const bit =
      createHash("sha256")
        .update(cohort + "/" + qid)
        .digest()[0] % 2;
    key.push({ qid, A: bit ? "R2" : "R1", B: bit ? "R1" : "R2" });
    const a = answers[bit].get(qid),
      b = answers[1 - bit].get(qid);
    if (!a || !b) throw Error("Missing answer " + qid);
    rows.push({
      qid,
      question: q.question,
      gold: q.gold ?? q.gold_answer,
      tolerance: q.tolerance,
      class: q.class,
      A: a.answer,
      B: b.answer,
    });
  }
  const id = "r3-control-grade-" + cohort + "-20261123";
  const spec = {
    schemaVersion: "eve-agent-contract.v1",
    id,
    title: "Independent blinded grading " + cohort,
    objective: "Apply the frozen question rubrics to two anonymously ordered answers.",
    instructions:
      "Read the grading skill and its rows.txt fully. Score A and B independently against each question and its gold, including multi-part requests and qualifier differences. For each answer assign 1 for a complete correct answer (including correct absence), 0.5 for a materially correct partial answer, 0 for incorrect, uninformative or an abstention on an answerable question. Correct abstention on an absence question earns 1 only if the response avoids unsupported certainty. In answers to contradiction questions, record bothSides true only if the two positions are actually present. Output grades.jsonl in the sandbox then save_artifact via sandboxPath. Exactly one row per qid with qid,A,B and each of A and B an object {correct,bothSides,reason}. Validate count and unique identifiers. No external research.",
    modelProvider: "gateway",
    model: { id: "anthropic/claude-sonnet-5.5", reasoning: "low" },
    tools: ["save_artifact"],
    skills: [
      {
        name: "grading",
        description: "Fixed gold and two independently generated answers in per-question randomized order.",
        content:
          "Read rows.txt in this skill. Grade only factual agreement and explicit abstention. Do not infer facts that the answer omits.",
        files: { "rows.txt": rows.map((x) => JSON.stringify(x)).join("\n") },
      },
    ],
    budget: { maxCostUsd: 0.85, maxNewInputTokens: 180000 },
    compaction: { compactAtTokens: 80000 },
    successCriteria: ["Two justified scores for each question."],
    outputs: [{ name: "grades.jsonl", description: "Blind paired scores and reasons." }],
  };
  writeFileSync(join(out, id + ".json"), JSON.stringify(spec));
  writeFileSync(join(out, id + ".key.json"), JSON.stringify(key));
  console.log(cohort, rows.length);
}
