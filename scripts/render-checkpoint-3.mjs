import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
const load = (name) => JSON.parse(readFileSync(`fixtures/checkpoint-3/${name}.json`));
const { guidance, summaries } = load("comparison"),
  { timing } = load("timing"),
  routes = load("routes"),
  decisions = load("decisions"),
  trials = load("trials");
const { mission, earlier } = load("directory");
const esc = (s) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const show = (label, x) =>
  `<details><summary>${label}</summary><pre>${esc(typeof x === "string" ? x : JSON.stringify(x, null, 2))}</pre></details>`;
const walk = (name, r) => `<h3>${name} · ${r.input.question}</h3><blockquote>${r.input.query}</blockquote>
<p>${r.first.items.map((i) => `<b>${i.handle}</b> · ${i.summary}`).join("<br>")}</p>
<small>Estimated tokens · ${r.estimatedTokens.join(" then ")} · head ${r.first.head}</small>
${show("1 · Inspect the exact search reply", r.first)}
${show("2 · Expand the same IDs in MCP and the copied CLI", r.second.slices.map((s) => s.text).join("\n\n"))}
${show("Inspect receipt and refusals", { ...r.second.receipt, refusals: r.refusals })}`;
const table = (partition) =>
  `<div class="scroll"><table><thead><tr><th>Selection</th><th>Found</th><th>Complete</th><th>Stops</th><th>Precision</th><th>Calls</th><th>Output tokens</th></tr></thead><tbody>${summaries
    .filter((r) => r.partition === partition)
    .map(
      (r) =>
        `<tr><td>${r.strategy}</td><td>${r.before}/${r.required}</td><td>${r.after}/${r.required}</td><td>${r.n === r.required ? "—" : `${r.validStops}/${r.n - r.required}`}</td><td>${r.precision === null ? "—" : `${Math.round(100 * r.precision)}%`}</td><td>${r.calls}</td><td>${r.outputTokens}</td></tr>`,
    )
    .join("")}</tbody></table></div>`;
const html = `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>KS · Checkpoint 3</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f6f6f0;color:#193134;font:17px/1.55 system-ui}main{max-width:950px;margin:auto;padding:32px 5% 96px}
h1,h2{font-family:Georgia,serif;font-weight:500;line-height:1.12}h1{font-size:clamp(36px,6vw,58px);margin:20px 0}h2{font-size:32px}h3{margin-top:28px}header,section{padding:20px 0 32px;border-bottom:1px solid #97a8a2}
small,nav{font:600 14px/1.7 system-ui;color:#355b57}nav{display:flex;gap:18px;flex-wrap:wrap}a,summary{color:#005e5b;text-underline-offset:4px}summary{cursor:pointer;font-weight:600;padding:9px 0}summary:hover{text-decoration:underline}
blockquote{margin:0;padding:12px 20px;background:white;border-left:4px solid #cd7335}pre,code{font:14px/1.5 Consolas,monospace;overflow-wrap:anywhere;white-space:pre-wrap}pre{padding:18px;background:#153438;color:#ecf7eb;max-height:430px;overflow:auto}details{border-bottom:1px solid #d4ded7}.scroll{overflow:auto}table{width:100%;border-collapse:collapse;font-size:14px;white-space:nowrap}td,th{padding:9px 7px;text-align:right;border-bottom:1px solid #c6d4cb}td:first-child,th:first-child{text-align:left}th{background:#e5eee6}td:nth-child(3){font-weight:bold}p{max-width:78ch}
</style><main>
<header><small>KNOWLEDGE SERVICES　 /　 CHECKPOINT 3　 /　 OFFLINE LAB</small>
<h1>Keep the agent in control of what opens.</h1>
<p>John, should explicit selection remain the control for the next trial? I recommend keeping it. The scripted operator recovered all seven required paths. Automatic expansion ran over budget on a two-feature question. No provider or loading default has been chosen.</p>
<nav><a href="#sdk">SDK mission</a><a href="#loss">Source conversion</a><a href="#compare">Strategy comparison</a><a href="#preview">Preview timing</a></nav></header>
<section id="sdk"><h2>One question, two scopes</h2>
<p>Both clients returned the same slice hashes. The reader gets a history query with both clocks and no preview. A changed head returns HEAD_MISMATCH. An unknown or forbidden child returns SLICE_OUTSIDE. A copied snapshot expires after one hour and cannot be recalled.</p>
${walk("Mission", mission)}${walk("Read-only stage", earlier)}
<p>These receipts route the question. The contrary summary and the enterprise gap remain in the <a href="../fixtures/checkpoint-2/navigation.json">research preview</a>. No source judgment or durable resume is implied.</p></section>
<section id="loss"><h2>What survives conversion?</h2><blockquote>${esc(routes.before.result.cells[1][0])}</blockquote>
<p>The simulated tool preserved cells but lost styling. With the tool disabled, the local converter recovered the sentence and lost the table. Requiring table structure stopped the fallback with <b>${routes.refused.route.refusal}</b>. A lost reply held the reservation. One simulated dispatch, one settlement and no retry.</p>
${show("Compare route eligibility, loss and cost", { preferred: routes.before.route, fallback: routes.after.route, uncertain: routes.uncertain })}
<a href="../fixtures/checkpoint-3/routes.json">Open the custody and usage record</a></section>
<section id="compare"><h2>Which strategies found the required parts?</h2>
<p>14 cases × 8 strategies, replayed twice. Found counts complete feature sets. Complete also requires all companions within the budget. Stops count appropriate refusals or abstentions. Precision includes useful IDs. Calls count simulated provider batches. Output estimates cover the shortlist and expansion.</p>
${table("all")}${["screening", "held-out", "negative"].map((p) => `<details><summary>${p}</summary>${table(p)}</details>`).join("")}
<p><b>First miss.</b> For “Find revision_kind”, the area filter dropped time before inspecting its fields. Searching “history” recovered the dated fact. For “Check claim support and inspect the anchored digest”, four automatic choices exceeded the ceiling. Choosing claim and digest alone worked.</p>
${show(
  "Inspect the failure and recovery",
  trials.filter((r) => r.trace.id === "support" && ["fields", "manual"].includes(r.trace.strategy)),
)}
<p><b>Cost.</b> Each simulated model route used 67 batches, including 38 on the six tasks it completed. Explicit selection avoided those 38 general-model calls on shared successes. No external inference was needed. Real price and quality remain unknown. All three doubles use the same word matching. Responses returns booleans.</p>
<p>Removing egress permission blocked dispatch. The three lab surfaces replayed one receipt per route. Neither a score nor an example authorizes a write.</p>
${show("Inspect model proof and a refusal", [...decisions.success, decisions.failures[0]])}
${show("Local p50 and p95 in ms · 28 samples per route, prebuilt catalogs", timing)}
<a href="../fixtures/checkpoint-3/comparison.json">Pins and partitions</a> · <a href="../fixtures/checkpoint-3/trials.json">All trials</a> · <a href="../fixtures/checkpoint-3/expanded.json">Expanded bytes</a></section>
<section id="preview"><h2>When should the example appear?</h2>
<p>All three scripted inputs reached the same proposal with zero writes. Copying 7 from the example passed shape validation but failed the fixture’s independent amount check against the release note. Missing evidence stopped the preview. A reader had no preview authority.</p>
${guidance.trials.map((r, i) => show(`${["On demand", "Fields early", "Fields and example early"][i]} · ~${r.initialTokens} initial tokens`, r)).join("")}
<p>Keep examples on demand through the U36 placement trials. Source retrieval remains a separate U37 evaluation. Other media, durable storage, live ranking, prices and production access remain open.</p></section>
<h3>Replay locally from built KS</h3><pre>node scripts/checkpoint-3.mjs --regression</pre><a href="checkpoint-3.md">Engineering notes and commands</a> · <a href="../fixtures/checkpoint-3/decisions.json">Decision refusals</a> · <a href="../fixtures/checkpoint-3/tasks.json">Frozen tasks</a></main></html>\n`;
const file = "features/checkpoint-3.html";
if (process.argv.includes("--record")) writeFileSync(file, html);
assert.equal(readFileSync(file, "utf8").replaceAll("\r\n", "\n"), html);
console.log(file, "matches lab evidence");
