import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
const load = (name) => JSON.parse(readFileSync(`fixtures/domain-retrieval/${name}.json`));
const { ai, bio } = load("walkthrough"),
  { aggregates, examples } = load("comparison"),
  { sources } = load("sources");
const esc = (s) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const show = (title, item) =>
  `<details><summary>${title}</summary><pre>${esc(JSON.stringify(item, null, 2))}</pre></details>`;
const quote = (id) => {
  const source = sources.find((s) => s.id === id);
  return `<blockquote><small>${esc(source.title)}</small><br>${esc(source.quote)}</blockquote>`;
};
const row = (name, prefix) =>
  `<tr><td>${name}</td>${["ai-engineer", "biotech"]
    .map((domain) => {
      const m = aggregates.find((a) => a.key === `${domain}/held-out/${prefix}`);
      return `<td>${(m.recallAt10 * 100).toFixed(1)}%</td><td>${m.mrrAt10.toFixed(2)}</td><td>${m.correctStops}/${m.negative}</td>`;
    })
    .join("")}</tr>`;
const outputs = JSON.parse(readFileSync("fixtures/domain-evidence/preview.json", "utf8"));
const output = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>KS · Two domains, two evidence checks</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f6f5ef;color:#17343b;font:17px/1.55 system-ui}main{max-width:960px;margin:auto;padding:44px 5% 90px}h1,h2{font:500 clamp(34px,5vw,55px)/1.1 Georgia,serif;margin:.4em 0}h2{font-size:34px}small,a,summary{color:#056359;font-weight:650}a{text-underline-offset:4px}summary{cursor:pointer;padding:10px 0}details{border-bottom:1px solid #cbd6cf}pre{white-space:pre-wrap;overflow-wrap:anywhere;padding:18px;background:#153438;color:#f8f7f0;font-size:14px;max-height:390px;overflow:auto}
section{margin-top:36px;padding-top:30px;border-top:2px solid #9fb2aa}blockquote{background:#fff;margin:12px 0;padding:16px;border-left:4px solid #38776a}
aside{border-left:4px solid #a74d23;padding:12px 16px;background:#ffeddd}.scroll{overflow:auto}table{width:100%;border-collapse:collapse;font-size:15px;white-space:nowrap}th,td{padding:9px;border-bottom:1px solid #c9d3cb;text-align:right}th:first-child,td:first-child{text-align:left}thead{background:#e1ebe5}p{max-width:78ch}nav{display:flex;gap:20px;flex-wrap:wrap}
</style><main><small>KNOWLEDGE SERVICES　 /　 U37　 /　 OFFLINE REVIEW</small>
<h1>Can a reader check the claim?</h1>
<p>Both examples use fictional records and real schema vocabulary. Open the original passages, compare what changed and inspect the reasons for withholding a claim.</p>
<nav><a href="#api">Frontier model API</a><a href="#label">Supplement and trial</a><a href="#outputs">Checkpoint 4 preview</a><a href="#results">Retrieval results</a></nav>
<section id="api"><small>01　 /　 AI ENGINEER</small><h2>Can both agents use the full quota?</h2>
<p><b>No.</b> Two workers share one Standard project allowance. For May 2, the earlier knowledge snapshot shows 60 requests per minute. By May 4 the reader can also see the change to 120, effective May 1 and learned May 3.</p>
${quote("quota-apr")}${quote("quota-may")}
<details><summary>Check the contrary account, SDK pin and recovery policy</summary>${["blog", "sdk-pin", "sdk-retry", "runbook"].map(quote).join("")}</details>
<p>The script split the project budget 60 + 60. Loom 3.2 leaves retries to Weave in this configuration. On resume the worker checks the receipt before another dispatch.</p>
<aside>Blocked 120 + 120 and nested retries. The original schema search for “quota” found no feature. Explicitly searching “API rate limit history” recovered the route.</aside>
${show("Inspect schema search and the zero-write preview", { search: ai.search, plan: ai.plan })}
${show("Follow both workflow passages to exact byte offsets", [ai.runbook, ai.retry])}</section>
<section id="label"><small>02　 /　 BIOTECH</small><h2>Is the revised bottle the formula studied?</h2>
<p><b>No.</b> The declared elemental amount matches. The material and delivery form differ. The retailer’s claim cannot establish that this product was tested.</p>
${quote("label-v2")}${quote("intervention")}
<details><summary>Compare the earlier edition, compound, seller and study records</summary>${["label-v1", "material", "compound", "listing", "study", "placebo", "endpoint", "result"].map(quote).join("")}</details>
<aside>Text search returned ${bio.pediatricGap.candidates} passages for a pediatric subgroup question. None established that subgroup. The scripted check withheld the claim. This unresolved search error matters even when recall looks high.</aside>
${show("Open the read-only graph projection", bio.expanded.slices)}
${show("Compare the two source locations", [bio.label, bio.intervention])}</section>
<section id="outputs"><small>03　 /　 CHECKPOINT 4 PREVIEW</small><h2>Same sources, different outputs</h2>
<p>Each pair shares one evidence selection. The answer and structured fields have separate body hashes and locations. Copying an anchor between them fails. The examples are restricted drafts pending independent review.</p>
${outputs
  .map(
    ({
      evidence,
      text,
      structured,
    }) => `<h3>${evidence.scope.binding === "biotech" ? "Biotech" : "AI Engineer"}</h3><pre>${esc(text.text)}</pre>
${show("Open the structured revision", JSON.parse(structured.text))}
${show("Compare the first finding in both revisions", { answer: text.entries[0], comparison: structured.entries[0], support: evidence.findings[0].support })}
<p><b>Withheld</b> · ${esc(evidence.gap.text)}</p>`,
  )
  .join("")}
<a href="../fixtures/domain-evidence/preview.json">Open both evidence selections and all four output revisions</a></section>
<section id="results"><small>04　 /　 WHAT THE TEST MEASURED</small><h2>How often did search find the sources?</h2>
<p>28 questions, 35 source records and 924 requests per pass. Two passes matched, including 23 requests without a named read. No tested time, tenant or domain leak. The table shows held-out cases on raw passages.</p>
<div class="scroll"><table><thead><tr><th></th><th colspan="3">AI Engineer</th><th colspan="3">Biotech</th></tr>
<tr><th>Route</th><th>Recall</th><th>MRR</th><th>Stops</th><th>Recall</th><th>MRR</th><th>Stops</th></tr></thead><tbody>
${["exact", "text", "lexical", "weighted", "relationship", "vector", "hybrid", "reranked"].map((p) => row(p, `${p}/raw`)).join("")}</tbody></table></div>
<p>Recall is the average fraction of required passages recovered in the top ten, across nine AI Engineer questions and eight Biotech questions. MRR averages the reciprocal rank of the first required passage, scoring misses as zero. Stops count correct abstentions on held-out negative checks. Hash vectors and scripted reranking measure wiring only. Live costs and ranking quality remain unknown.</p>
<p>For <b>GM-BG</b>, exact lookup returned the ingredient. Following the linked relationship also found the compound. For <b>WEAVE-7</b>, relationship expansion reached the SDK retry reference that exact lookup missed.</p>
${show(
  "Inspect the before and after ranks",
  examples.filter(
    (e) => ["lookup-workflow", "substance"].includes(e.id) && ["exact", "relationship"].includes(e.profile),
  ),
)}
${show("Local latency in milliseconds", load("timing"))}
<p><b>Recommendation.</b> Keep explicit selection and examples on demand. Test relationship expansion when an answer needs linked records. Keep rank weights open and require source support before using a search hit.</p>
<pre>node --import tsx scripts/check-domain-retrieval.mjs</pre>
<nav><a href="domain-retrieval.md">Engineering guide</a><a href="../fixtures/domain-retrieval/walkthrough.json">Receipts</a><a href="../fixtures/domain-retrieval/comparison.json">Full results</a><a href="../fixtures/domain-retrieval/cases.json">Questions</a></nav></section></main></html>\n`;
const path = "features/domain-retrieval.html";
if (process.argv.includes("--record")) writeFileSync(path, output);
assert.equal(readFileSync(path, "utf8").replaceAll("\r\n", "\n"), output);
console.log("Both domain walkthroughs match the frozen receipts.");
