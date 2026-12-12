// One offline walkthrough. KS checks work standalone. The joint proof needs MC's installed Python environment.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
process.chdir(root);
function run(bin, args) {
  const p = spawnSync(bin, args, { stdio: "inherit" });
  if (p.error) throw p.error;
  if (p.status !== 0) process.exit(p.status ?? 1);
}
for (const name of [
  "replay-operation-baseline",
  "check-operation-registry",
  "check-report-projection",
  "preview-sdk-jobs",
]) {
  run(process.execPath, ["--import", "tsx", `scripts/${name}.mjs`]);
}
const python = resolve(
  "../agentic-mission-control/.venv",
  process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
);
run(python, ["-B", "scripts/check-mc-projection.py"]);
const load = (path) => JSON.parse(readFileSync(path, "utf8"));
const folder = "fixtures/checkpoint-0/";
const views = load(`${folder}effective-jobs.json`);
const manifest = load("packages/contracts/versions/1.0.0.json");
const operation = manifest.document.find((r) => r.id === "operation.status");
const receipt = load("fixtures/operation-baseline/candidate.json");
const cases = readFileSync("fixtures/operation-baseline/replies.jsonl", "utf8")
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line));
const escapeHtml = (text) => String(text).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const show = (obj) => `<pre>${escapeHtml(typeof obj === "string" ? obj : JSON.stringify(obj, null, 2))}</pre>`;
const open = (title, body) => `<details><summary>${escapeHtml(title)}</summary>${body}</details>`;
const section = (title, body) => `<section><h2>${title}</h2>${body}</section>`;

function job(view) {
  const { initial: i, onDemand, context: c } = view;
  const tools = i.tools
    .map((t) => open(`${t.tool}  ·  ${t.id}`, show(manifest.document.find((r) => r.id === t.id).input)))
    .join("");
  return (
    "<article><small>" +
    escapeHtml(i.role) +
    " / " +
    c.initial +
    " tokens at start</small><h3>" +
    escapeHtml(i.instruction) +
    "</h3><p>" +
    escapeHtml(i.route) +
    "</p>" +
    open("Exact starting context", show(i)) +
    open(`1 · Method  /  +${c.additional[0]}`, show(onDemand[0].excerpt) + show(onDemand[0].scope)) +
    open(`2 · Domain slice  /  +${c.additional[1]}`, show(onDemand[1])) +
    open("Tool inputs and exclusions", tools + show(view.excluded)) +
    open("Source pins and context cost", show({ active: view.active, sources: view.sources, context: c })) +
    "</article>"
  );
}
const proof = views.scripted.on;
const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>KS · Catalog and database handoff</title><style>
*{box-sizing:border-box}body{margin:auto;background:#f3f5f2;color:#142f36;font:16px/1.56 system-ui,sans-serif;max-width:1120px;padding:32px 5vw 72px}
header{border-top:5px solid #0b6860;padding:22px 0}h1{font:normal clamp(32px,5vw,56px)/1.06 Georgia,serif;letter-spacing:-1px;margin:18px 0}h2{font:normal 29px Georgia,serif;margin:0 0 18px}h3{font-size:17px;line-height:1.45}p{max-width:82ch}small{color:#08635e;font:bold 12px/1.6 monospace;letter-spacing:1px;text-transform:uppercase}
section{border-top:1px solid #abbdba;padding:25px 0}article{background:white;border:1px solid #dae4df;padding:18px;border-radius:8px;min-width:0}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,265px),1fr));gap:12px}
aside{background:#123b43;color:#fff;padding:16px 22px;border-radius:7px}summary{cursor:pointer;color:#005d5a;font-weight:600;padding:10px 0;overflow-wrap:anywhere}details{border-top:1px solid #d5dfda}details[open]{padding-bottom:12px}pre,code{font:13px/1.55 Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere}pre{background:#e7eeea;padding:12px;max-height:490px;overflow:auto}a{color:#065e5a}b{color:#974515}aside b{color:#fed299}details details{margin-left:10px}li{margin:7px 0}
</style><header><small>BellLabs &nbsp; / &nbsp; Knowledge Services &nbsp; / &nbsp; 00 &nbsp; · &nbsp; Pending John’s review</small>
<h1>What can this agent do?</h1>
<p>The same SDK note reaches three jobs. Open the context each starts with, follow the two lookups and inspect the underlying contracts. All examples are synthetic and offline.</p>
<aside><b>Decision for John</b> &nbsp; Should a reusable job save the selected references and show the resolved tools, exclusions and outputs before launch? I recommend a preset in chat and workflow composition. Recheck grants every time.</aside></header>
${section(
  "01 &nbsp; Three jobs on one harness",
  '<div class="grid">' +
    views.previews.map(job).join("") +
    "</div><p>These are fixture contexts. Each token count estimates UTF-8 bytes divided by four, rounded up. Full transport wrappers and provider overhead are outside these counts.</p>" +
    open(
      "Inherited defaults, overrides and scoped grants",
      show({
        refs: views.provenance,
        inherited: views.inherited,
        overrides: views.overrides,
        grants: views.scopedOperations,
      }),
    ) +
    open(
      "Remove one read grant, disable tools or change the schema head",
      show({ readerChange: views.diff, toolsDisabled: views.disabledTools, stale: views.stale }),
    ),
)}
${section("02 &nbsp; What the reader can see", `<div class="grid"><article><small>Tenant A · May 2</small><p>${escapeHtml(proof.may2[0].text)}</p></article><article><small>Tenant A · May 4</small><p>${escapeHtml(proof.may4[0].text)}</p>Learned May 3. The conflicting summary and prior note remain available.</article><article><small>Tenant B · May 4</small><p>No authorized results.</p></article></div><p>The scripted route selects a dated fact with guidance and abstains without it. Both versions apply the same access filter. This does not measure model quality.</p>${open("Compare guidance on and off, source passages and digests", show(views.scripted))}`)}
${section(
  "03 &nbsp; Poll an operation",
  "<p>On the platform today an agent sees <code>knowledge_promotion_status</code>. Its name obscures that it can poll other authorized operations. The candidate groups <code>operation.status</code> under <code>knowledge_operation</code>. U32 owns gateway wiring.</p><p><strong>Known reference</strong> &nbsp; HTTP 200 · MCP success · CLI 0<br><b>Unknown reference</b> &nbsp; HTTP 404 · MCP error · CLI 2</p>" +
    open("Retained lookup and refusal on all three surfaces", show(cases.slice(0, 6))) +
    open(
      "Class, action, bounds, handler, schema and entry digest",
      show({ ...operation, entryHash: manifest.entryHashes[operation.id] }),
    ),
)}
${section(
  "04 &nbsp; From report to restricted candidate",
  "<p>The seed resolves to Markdown text with <code>subject_entity</code>. It provides no registration authority. The separate signed replay uses a disposable store. One effect produces one receipt, even on retry. A public audience is refused before custody. Only the named judge can read the matching bytes.</p>" +
    open("Seed · report@1", show(load(`${folder}report.json`))) +
    open("Fixture · typed-report@1", show(load(`${folder}typed_candidate.json`))) +
    open("Fixture · evidence_report@2 and topic", show(load(`${folder}rs1.json`))) +
    open("Compatibility vectors and refusal reasons", show(load(`${folder}compatibility.json`))) +
    open("Signed-service result, receipt and denials", show(receipt)),
)}
<footer><a href="checkpoint-0.md">Database handoff and engineering notes</a> &nbsp; / &nbsp; <code>node scripts/checkpoint-0.mjs</code><p>Paired installation, durable readback, live providers and release approval remain open.</p></footer></html>`;
const path = "features/checkpoint-0.html";
if (process.argv.includes("--render")) writeFileSync(path, `${html}\n`);
if (readFileSync(path, "utf8").replaceAll("\r\n", "\n") !== `${html}\n`) throw Error("Review page drift");
console.log("Open features/checkpoint-0.html · John’s review pending");
