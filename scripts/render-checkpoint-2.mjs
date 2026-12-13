import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
const load = (name) => JSON.parse(readFileSync(`fixtures/checkpoint-2/${name}.json`));
const n = load("navigation"),
  b = load("binding"),
  signed = load("signed-search");
const p = n.producer,
  r = n.independent,
  head = p.second.schemaHead;
const esc = (s) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const code = (x) => `<pre>${esc(typeof x === "string" ? x : JSON.stringify(x, null, 2))}</pre>`;
const fold = (label, value) => `<details><summary>${label}</summary>${code(value)}</details>`;
const portPaths = {
  apply: "bindings/aiengineer-postgres/src/ingestion-apply.ts",
  officialRead: "knowledge-db/src/db-read/snapshot.ts",
  recordedRead: "bindings/aiengineer-postgres/src/domain-ports.ts",
  schemaWorkspace: "knowledge-db/src/schema-workspace/slicer.ts",
  reportProjection: "bindings/aiengineer-postgres/src/report-projection.ts",
  rank: "persistence/src/postgres.ts",
};
const ports = b.proofs
  .map(
    (o) =>
      `<tr><td><a href="../packages/${portPaths[o.port]}">${o.port}</a></td><td>${o.version}</td><td>${o.replay}</td><td><code>${o.proofDigest.slice(7, 23)}</code></td></tr>`,
  )
  .join("");
const scopes = n.matrix
  .map(
    (m) =>
      `<tr><td>${m.slicer}</td><td>${m.kind}</td><td>${m.features.length}</td><td>${m.tokens} / ${m.ceiling}</td><td><meter min="0" max="${m.ceiling}" value="${m.tokens}"></meter></td></tr>`,
  )
  .join("");
const card = JSON.parse(p.second.text.split("\n")[2]);
const html = `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>The SDK limit · KS checkpoint 2</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f6f6f1;color:#172e37;font:17px/1.55 system-ui,sans-serif}main,header>div{max-width:980px;padding:26px clamp(18px,5vw,56px);margin:auto}header{color:#f7fbf9;background:#10333d}header a{color:#acebdc}nav{display:flex;gap:20px;flex-wrap:wrap}a{color:#006859;text-underline-offset:3px}small,.tag{font:bold .78rem/1.5 system-ui;letter-spacing:.11em;text-transform:uppercase}header small{color:#91dcc9}h1,h2{font-family:Georgia,serif;line-height:1.13;font-weight:400}h1{font-size:clamp(2rem,5vw,3.6rem);margin:20px 0 10px}h2{font-size:2rem;margin:12px 0}h3{margin:24px 0 8px;font-size:1.16rem}p{max-width:75ch}section{padding:22px 0 32px;border-bottom:1px solid #bdcec8}blockquote,aside{margin:16px 0;padding:16px 20px;background:white;border-left:4px solid #007865}blockquote{font:1.32rem/1.45 Georgia,serif}aside{background:#fff1da;border-color:#ab5c1c}pre,code{font:14px/1.55 Consolas,monospace;overflow-wrap:anywhere;white-space:pre-wrap}pre{background:#102e37;color:#d5f7ef;padding:16px;border-radius:6px;max-height:30rem;overflow:auto}details{border:1px solid #d4ded8;background:white;margin:8px 0;border-radius:6px;padding:12px 15px;min-width:0}summary{color:#09594f;font-weight:600;cursor:pointer}.tag{color:#006859}table{border-collapse:collapse;font-size:.93rem;width:100%;background:white}th,td{padding:10px 12px;border-bottom:1px solid #d7e0de;text-align:left;vertical-align:top}th{color:#466568;font-size:.82rem}td:first-child{font-weight:600}meter{accent-color:#007865;width:100%}.scroll{overflow:auto}li{margin:8px 0}footer{padding:24px 0}a:focus-visible,summary:focus-visible{outline:3px solid #da8128} @media print{pre{max-height:none}details{break-inside:avoid}}
</style>
<header><div><small>BellLabs &nbsp; / &nbsp; Knowledge Services &nbsp; / &nbsp; Review 02</small>
<h1>When did the SDK limit change?</h1>
<p>One source, two clocks and a scoped path from a question to a checkable answer. Synthetic lab · review pending</p>
<nav><a href="#agent">Agent view</a><a href="#time">Readback</a><a href="#engineer">Engineer view</a><a href="#review">Decision</a></nav></div></header>
<main><section id="agent"><span class="tag">01 &nbsp; Agent view</span><h2>Start with the release note</h2>
<blockquote>${esc(p.initial.prompt)}</blockquote>
<p>The producer gets one inspection tool and the ingestion scope. The prompt names no database objects. These two lookups navigate the schema. Resolving the entity and checking evidence are subsequent work.</p>
${fold(`Open the initial context · ${p.budget.initial} estimated tokens`, p.initial)}
<h3>1 &nbsp; Find the feature</h3>
<p><code>knowledge_inspect → schema.search</code> returns <b>${p.first.items[0].title}</b>. Valid time tells us when the change took effect. Knowledge time tells us when the reader could have known it. Semantic similarity alone cannot answer that question.</p>
${fold(`First reply · ${p.budget.search} tokens`, p.first)}
<h3>2 &nbsp; Open the authorized slice</h3>
<p><code>schema.slice → ${p.second.slicer}</code> at head <code>${head}</code>. The slice lists the allowed fields, the governed function and four named reads. The producer may propose a change. Approval stays separate.</p>
${fold(`Exact producer slice · ${p.second.tokens} tokens`, p.second.text)}
${fold(`Exact reader slice · ${r.second.tokens} tokens`, r.second.text)}
<p>With the same harness and scope, removing preview removes the write operation, function and field list. The four reads remain. The separate reader uses the research scope and cannot request the producer slice.</p>
${fold(`Compare preview on and off · ${n.diff.tokens.join(" → ")} tokens`, n.diff)}
<h3>Worked example &nbsp;·&nbsp; Load on demand</h3>
<p><code>entity.resolve</code> returns a single synthetic <code>${n.example.subject.kind}</code>. The pinned vocabulary permits this offering to have a rate limit. An unresolved identity or a library alone stops the proposal. The SDK name by itself establishes no plan or enterprise coverage.</p>
<p>Propose <code>${card.write.intent}</code> for <code>offering_limit</code>, 40 rpm from May 1. Keep the conflict visible. Check the supporting passage and expected reads before preview. The proposal made ${n.example.writes} writes.</p>
${fold("Entity, proposal, expected answers and preview digest", { resolve: n.resolve, ...n.example })}
${fold("Inspect refusal cases", n.failures)}
</section>
<section id="time"><span class="tag">02 &nbsp; Independent readback</span><h2>One date can have two answers</h2>
<blockquote>${esc(r.initial.prompt)}</blockquote>
<p>The independent lookup starts from a question with no expected answer. The release took effect May 1 and entered the fixture on May 3. Sequences 1 and 2 identify the two knowledge states.</p>
${fold(`Fresh reader context · ${r.budget.initial} tokens`, r.initial)}
<p>Browse all six feature routes in the <a href="../fixtures/checkpoint-2/producer/index.json">producer index</a> or <a href="../fixtures/checkpoint-2/reader/index.json">reader index</a>. Follow the selector in each summary to the matching Markdown file.</p>
<div class="scroll"><table><tr><th>Effective date asked</th><th>Known by</th><th>Answer</th><th>Evidence available</th></tr>
<tr><td>May 2</td><td>May 2 · k 1</td><td>${b.recorded.record.rows[0].amount} rpm</td><td>Earlier note only</td></tr>
<tr><td>May 2</td><td>May 4 · k 2</td><td>${n.example.expectations[1].rpm} rpm</td><td>Backdated release</td></tr>
<tr><td>May 4</td><td>May 4 · k 2</td><td>${b.official.record.rows[0].amount} rpm</td><td>Release plus earlier note</td></tr>
<tr><td>Tenant B</td><td>Either</td><td>Denied</td><td>No result</td></tr></table></div>
<p>Use <code>entity.at(entity_id, at, k)</code> for as-of facts. History includes closed rows. <code>facts.locators</code> describes current facts. A historical citation needs the exact authorized capture at the same cutoff.</p>
${fold("May 2 · pinned read after the head advanced", b.recorded)}
${fold("May 4 · current lab read", b.official)}
<h3>Which source deserves weight?</h3>
${n.research.evidence.map((e) => `<details><summary>${e.locator.source} · ${e.role} · learned ${e.learned}</summary><blockquote>${esc(e.text)}</blockquote>${code(e.locator)}</details>`).join("")}
<p>The dated original states the change. Retain the conflicting summary as contrary material. A derivative of a passage contributes no extra independent source. This is a producer judgment awaiting independent assessment.</p>
<aside><b>Enterprise applicability remains open.</b> No plan is specified. Withhold that claim. The preview places <code>sdk-enterprise</code> under the <code>sdk-limit</code> obligation. Durable encounter logging, resume, bundle assembly, assessment and independent reuse remain pending.</aside>
${fold("Question, acceptance condition and proposed gap record", { obligation: n.research.obligation, accept: n.research.accept, gap: n.research.gap, pending: n.research.pending })}
</section>
<section id="engineer"><span class="tag">03 &nbsp; Engineer view</span><h2>Reproduce the boundary checks</h2>
<p>Run from the built KS checkout. The inventory flag requires the sibling AI Engineer sources. Omit both flags for the focused offline replay.</p>
${code("node scripts/checkpoint-2.mjs --regression --inventory")}
<p><a href="../fixtures/checkpoint-2/navigation.json">Navigation receipts</a> · <a href="../fixtures/checkpoint-2/binding.json">Binding receipts</a> · <a href="../packages/contracts/versions/1.1.0.json">K1 candidate delta</a> · <a href="../profiles/ai-engineer/profile.json">Profile</a></p>
<p><code>${card.profile}</code> · <code>${card.binding}</code> · installed archive <code>${b.installed.release}</code>. The lab uses the archive's head. A missing or changed head fails before the ceiling check. Each estimate rounds UTF-8 bytes divided by four up. The producer's complete second reply costs ${p.budget.reply} tokens including metadata.</p>
<details><summary>Nine scopes and six lenses · inspect counts and ceilings</summary><div class="scroll"><table><tr><th>Selector</th><th>Kind</th><th>Cards</th><th>Tokens / cap</th><th>Usage</th></tr>${scopes}</table></div></details>
<p>The <a href="../packages/bindings/aiengineer-postgres/src/schema-projection.ts">binding</a> intersects installed definitions with profile recipes and host grants. The <a href="../packages/knowledge-db/src/schema-workspace/slicer.ts">engine</a> checks the projection and renders the slice. Unknown scopes, excluded objects and oversized slices refuse. The neutral weather fixture blocks imports of named adapters.</p>
<div class="scroll"><table><tr><th>Port · open source</th><th>Proof</th><th>Replay</th><th>Digest prefix</th></tr>${ports}</table></div>
<p>Each port rejects a changed application, tenant, binding, release, schema head or withdrawn port. A recorded read reissues the pinned query and verifies the digest. Changed rows yield <code>${b.changedReplay}</code>. The apply adapter uses a separate synthetic worker and in-memory effect double. Retry and receipt reconstruction return the same logical effect.</p>
${fold("Preview, simulated commit and receipt lookup", b.apply)}
${fold("All six proof digests and exclusions", b.proofs)}
<h3>Trace the paraphrase</h3><blockquote>${esc(b.rank.may4.question)}</blockquote>
<p>The <a href="../packages/application/src/knowledge/retrieval/canonical-retrieval-executor.ts">KS embedding adapter</a> returns a 1,536-dimensional test vector. The <a href="../packages/bindings/aiengineer-postgres/src/domain-ports.ts">domain binding</a> checks the published space, lens, model and index. Compare <code>embedding.output</code> to <code>decodedVectorDigest</code> in the SQL call. They match. The SQL text is real. A transaction double supplies the rows and scores.</p>
${fold("May 4 · embedding and authorized passage references", b.rank.may4)}
${fold("History SQL and bound values · vector represented by hashes", b.rank.sql[0])}
${fold("May 2 · earlier source only", b.rank.may2)}
<p>A missing publication, incompatible index or disallowed lens stops before embedding. A missing or revoked original stops evidence recovery. Signed-in AI Engineer search separately calls <code>api.search_knowledge</code> with corpus or evidence lenses. Its client omits the optional vector. No broader RPC grant was added.</p>
${fold("Signed-in source inventory and exact revisions", signed)}
<aside>Installed SQL execution, index health, ranking quality, provider costs, real-agent effectiveness, production policy, live writes and MC integration remain unproved. The public catalog and release pins are unchanged.</aside></section>
<section id="review"><span class="tag">04 &nbsp; Decision for John</span><h2>What should the agent see first?</h2>
<p>My recommendation is to show the feature, reason, clock requirements, locator requirement, permission and next lookup immediately. Open signatures and permitted fields on the second lookup. Keep example values, raw receipts and wider schema pages on demand.</p>
<p>Would you move anything between those levels? In particular, should the worked example open automatically for a producer?</p></section>
<footer>KS · December 12, 2026 · Local evidence only · Awaiting review</footer></main></html>\n`;
const path = "features/checkpoint-2.html";
if (process.argv.includes("--write")) writeFileSync(path, html);
const hash = (x) => createHash("sha256").update(x).digest("hex");
assert.equal(hash(readFileSync(path, "utf8").replaceAll("\r\n", "\n")), hash(html), "walkthrough drift");
console.log(path, hash(html));
