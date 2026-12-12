const escapeHtml = (value) => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const details = (title, data) =>
  `<details><summary>${title}</summary><pre>${escapeHtml(JSON.stringify(data, null, 2))}</pre></details>`;
const tags = (ids) => ids.map((id) => `<code>${escapeHtml(id)}</code>`).join(" ");
function tools(list, count) {
  return `<h3>${list.length} tools · ~${count} tokens</h3><p>${tags(list.map((t) => t.name))}</p>${details("Inspect the exact MCP listing", list)}`;
}
export function renderReport({ discovery: d, vector: v, presets: p, mounted }) {
  const e = d.entry,
    s = v.semantic;
  const job = (title, j) =>
    `<article><h3>${title}</h3><small>${j.initial.skill} · ~${j.estimatedTokens} tokens</small><p>${escapeHtml(j.initial.instruction)}</p>${tags(j.initial.tools.map((t) => t.operation))}<p>${escapeHtml(j.initial.route)}</p>${details("Initial instructions and grants", j.initial)}${details("On demand · method and domain", j.onDemand)}</article>`;
  return `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Checkpoint 1 · Knowledge Services</title>
<style>
*{box-sizing:border-box}body{margin:0 auto;background:#f4f3ec;color:#163534;font:16px/1.55 system-ui,sans-serif;max-width:1100px;padding:36px 5% 70px}header{background:#123f3e;color:#f7f7ec;padding:5%;border-radius:16px}small,b,summary,a{color:#10695f}header small,header a{color:#b3ebce}small{letter-spacing:.04em;font-weight:650}h1,h2{font:normal clamp(29px,4vw,46px)/1.12 Georgia,serif;letter-spacing:-.02em;margin:.42em 0}h2{font-size:31px;margin-top:38px}h3{margin:.3em 0}section{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(min(320px,100%),1fr));margin:16px 0}article,aside{background:#fff;padding:21px;border-radius:12px;min-width:0;border:1px solid #dce1db}aside{border-left:4px solid #09a77b;background:#e2f1e6}code,pre{font:13px/1.6 Consolas,monospace;background:#eaf1ef;padding:2px 6px;display:inline-block;border-radius:4px;overflow-wrap:anywhere;max-width:100%;margin:2px 0}pre{display:block;white-space:pre-wrap;max-height:400px;overflow:auto;padding:12px}summary{cursor:pointer;padding:.55em 0;font-weight:600}details{border-top:1px solid #dbe3de;margin-top:8px}.deny{color:#8e3821}blockquote{margin:16px 0;font:21px/1.35 Georgia,serif}nav{display:flex;gap:20px;flex-wrap:wrap}a{font-weight:600}li{margin:.5em 0}
</style>
<header><small>BELL LABS &nbsp; / &nbsp; KNOWLEDGE SERVICES &nbsp; / &nbsp; REVIEW 01</small>
<h1>What can this agent do?</h1>
<p>Follow a request from an empty harness to a verified receipt. Then compare two readers asking about the same SDK. All examples use synthetic data.</p>
<nav><a href="#start">First turn</a><a href="#lookup">One operation</a><a href="#jobs">Task presets</a><a href="#vector">Vector route</a><a href="#proof">Replay</a></nav></header>
<h2 id="start">01 &nbsp; Start with the caller</h2>
<aside>${escapeHtml(d.instructions)}</aside>
<section><article><small>READER</small>${tools(d.reader, d.readerTokens)}</article><article><small>OPERATOR</small>${tools(d.initial, d.tokens)}</article></section>
<p>Counts include the instructions and tool definitions, estimated at four UTF-8 bytes per token. The all-bindings check uses ${d.full.tools.length} tools and ~${d.full.tokens} of 6,000 tokens. Expand a listing to see which operations each group permits.</p>
<h2 id="lookup">02 &nbsp; “Has my operation finished?”</h2>
<article><ol><li>Find a match with <code>ks about --query status</code> or browse <code>${d.workspace.join(" → ")}</code>.</li>
<li>Open <code>ks describe ${e.ref}</code>. The grant is <code>${e.action}</code>. The required field <code>operationId</code> takes a UUID.</li>
<li>Call <code>${e.command} --operation-id &lt;uuid&gt;</code> or <code>${e.tool}</code> with operation <code>${e.id}</code> and the issued context. On completion follow <code>${e.next[0]}</code>.</li></ol>
${details("Compare HTTP, MCP, CLI and workspace", d.lookups)}
${details("Read the shared K1 contract", e)}
<p><b>Completed run</b> · HTTP, MCP and CLI agreed on ${d.status.receipts} receipt. The workspace provides guidance only. On a separate request the operator cancelled queued work. A reader received HTTP 403.</p>
<p class="deny"><strong>As a reader</strong> · ${d.denials[0].id} is absent. Calling it directly returns PERSON_ONLY. The reader also lacks the grant to rank candidates.</p>
${details("Compare denials and recovery guidance", d.denials)}${details("Inspect the loopback gateway", mounted)}</article>
<h2 id="jobs">03 &nbsp; Preview a job before execution</h2>
<p>Select the same preset in chat or a workflow stage. These views illustrate composition from existing references. Only the two reader routes below ran through the checkpoint gateway. The counts here cover the task instructions and selected operations separately from MCP.</p>
<section>${job("Prepare a candidate", p.ingestion)}${job("Review independently", p.review)}${job("Read · named history", p.named)}${job("Read · semantic search", p.semantic)}</section>
${details("Trace the shared profile and instruction references", p.inherited)}
<h2 id="vector">04 &nbsp; “${escapeHtml(v.question)}”</h2>
<section><article><small>MAY 2 · HISTORY</small><blockquote>${escapeHtml(v.named.may2[0].text)}</blockquote>
<p>The named query filters both clocks. Asking this reader to submit a vector search returns <code>${v.named.refusal.code}</code> before embedding. Use history only for a question it can answer.</p>${details("Named evidence and refusal", v.named)}</article>
<article><small>MAY 4 · AUTHORIZED SEARCH</small><blockquote>${escapeHtml(s.quote)}</blockquote>
<p>KS embedded the question once using <code>${s.provider}</code> with ${s.dimensions} dimensions. Two step receipts identify the run. Removing publication access stopped a second embedding.</p>${details("Plan, publication, locator and receipts", s)}</article></section>
<p>The dates and permissions differ. A single synthetic candidate demonstrates routing. It cannot establish a ranking improvement.</p>
<aside><b>Review decision</b> · Should keyword search be the first instruction? We recommend keeping <code>knowledge_about</code> first, with <code>knowledge_guide</code> for browsing and <code>knowledge_describe</code> for the selected contract.</aside>
<h2 id="proof">05 &nbsp; Replay locally</h2>
<pre>node --import tsx scripts/checkpoint-1.mjs</pre>
<nav><a href="../skills/knowledge-retrieval-and-evidence/SKILL.md">Retrieval skill</a><a href="../fixtures/checkpoint-1/review.json">Recorded evidence</a><a href="../scripts/checkpoint-1.mjs">Assertions</a><a href="platform-api-mcp-and-ks.md">Engineer notes</a></nav>
</html>\n`;
}
