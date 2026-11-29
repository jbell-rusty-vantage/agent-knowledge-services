// Re-score the agent-written read arm independent of the mission that wrote its queries.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const [stage, dir, store] = process.argv.slice(2);
const json = (f) => JSON.parse(readFileSync(f, "utf8"));
const lines = (f) => readFileSync(f, "utf8").trim().split(/\r?\n/).map(JSON.parse);
for (const cohort of ["dx", "science"]) {
  const base = "r3-control-" + cohort + "-r3-20261123",
    grade = "r3-control-grade-" + cohort + "-r3-20261123";
  const ref = cohort === "dx" ? "r2-dx-adjudication-2026-11" : "r2-supplement-science-2026-11";
  const questions = lines("results/" + ref + "/retrieval/questions.jsonl");
  let spec;
  if (stage === "answer") {
    spec = json(join(dir, "r3-control-" + cohort + "-r1-20261123.json"));
    spec.id = base;
    spec.title = "Blinded direct-query read control " + cohort;
    const allowed = new Set(lines("results/r3-forms-experiment/control-r1.jsonl").map((r) => r.id.split(":").pop()));
    // Private streams are optional. A checkout can reproduce the blind input from the published row projection.
    const callsFile = join(store, "r3-retrieval-" + cohort + "-20261123.calls.json");
    const data = new Set();
    for (const c of (existsSync(callsFile) ? json(callsFile) : []).filter((c) => c.name === "graph_cypher_read"))
      for (const row of c.result?.rows ?? []) {
        const text = JSON.stringify(row);
        if (row.qid || [...text.matchAll(/[a-f0-9]{24}/g)].some((m) => allowed.has(m[0]))) data.add(text);
      }
    const projection = data.size
      ? [...data].join("\n")
      : readFileSync("results/r3-forms-experiment/control-r3-" + cohort + ".jsonl", "utf8").trim();
    spec.skills[0].files["rows.txt"] = projection;
    spec.instructions +=
      " These rows come from actual Cypher queries. Columns aid/a/id/uid denote identifiers, loc denotes a locator, quote/ex/exact is the snippet, and src/uri is the source. Use the real identifiers verbatim. You may normalize an unprefixed assertion id to hu:assertion:<id>.";
    writeFileSync("results/r3-forms-experiment/control-r3-" + cohort + ".jsonl", projection + "\n");
  } else if (stage === "grade") {
    spec = json(join(dir, "r3-control-grade-" + cohort + "-20261123.json"));
    spec.id = grade;
    spec.title = "Independent answer grading " + cohort;
    const answers = new Map(lines(join(store, base, "artifacts", "answers.jsonl")).map((x) => [x.qid, x]));
    const rows = questions.map((q) => {
      const qid = q.id ?? q.questionId;
      return {
        qid,
        question: q.question,
        gold: q.gold ?? q.gold_answer,
        tolerance: q.tolerance,
        class: q.class,
        answer: answers.get(qid).answer,
      };
    });
    spec.skills[0].files["rows.txt"] = rows.map((r) => JSON.stringify(r)).join("\n");
    spec.skills[0].description = "Frozen questions, gold answers and anonymous candidate responses.";
    spec.skills[0].content =
      "Read rows.txt in this skill. Grade factual agreement and abstentions. Missing facts receive no credit.";
    spec.instructions =
      "Read the grading skill and its rows.txt fully. Score each anonymous answer against its question and gold: 1 for a complete correct answer including correct absence; 0.5 for a materially correct partial answer; 0 for incorrect, uninformative or an abstention on an answerable question. For absence give 1 only for an appropriate abstention without unsupported certainty. For contradiction mark bothSides true only if both positions are present. Output grades.jsonl, one {qid,correct,bothSides,reason} for each question. Use bash and save_artifact via sandboxPath. Validate row count and distinct qids. No other tools or research.";
    spec.successCriteria = ["One independent score with rationale for every question."];
  } else throw Error("Use answer or grade");
  writeFileSync(join(dir, spec.id + ".json"), JSON.stringify(spec));
}
