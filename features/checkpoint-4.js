// Reads the local, replay-verified review fixture. No storage or network calls.
(() => {
  const data = window.ksReview;
  const el = (id) => document.getElementById(id);
  let domain = 0,
    via = "chat",
    removed = false,
    selected = 1;
  const safe = (v) => String(v).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const pre = (v) => `<pre>${safe(typeof v === "string" ? v : JSON.stringify(v, null, 2))}</pre>`;
  const detail = (title, body) => `<details><summary>${safe(title)}</summary><div>${body}</div></details>`;
  const table = (heads, rows) =>
    `<div class="scroll"><table><thead><tr>${heads.map((h) => `<th>${safe(h)}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((x) => `<td>${safe(x)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  const short = (d) => d.slice(7, 19);
  const list = (items) => `<ul>${items.map((x) => `<li>${safe(x)}</li>`).join("")}</ul>`;
  const stage = (label, title, body) =>
    `<div class="stage"><div class="label">${label}</div><h3>${safe(title)}</h3>${body}</div>`;
  function source(id) {
    const p = data.passages[id],
      l = p.locator;
    return `<details class="source"><summary>${safe(p.title)} · bytes ${l.startOffset}–${l.endOffset}</summary>
 <p>Effective ${p.effective} · Learned ${p.learned} · UTF-8, end exclusive</p><pre>${safe(p.bytes).replace(safe(p.quote), `<mark>${safe(p.quote)}</mark>`)}</pre>
 <p class="mono">Capture ${p.capture}<br>Quote ${l.quoteDigest}</p></details>`;
  }
  const titles = ["Evidence ingestion", "Independent retrieval", "Evidence review"];
  function job(s, j, i) {
    const a = j.settings,
      r = j.removed,
      ai = domain === 0;
    const allow = [
      ai
        ? "Resolve the offering and preview a dated limit."
        : "Trace the label and trial through read-only schema slices.",
      "Rank scoped passages and reopen the original bytes.",
      "Check every finding, its source and contrary evidence.",
    ][i];
    const outputs = [
      ai
        ? "Candidate, plan, expected questions and preview digest"
        : "Comparison proposal, expected questions and preview digest",
      "Frozen packet with ranks, exact passage and gaps",
      "Assessment, uncovered findings and recommendation",
    ][i];
    const deny = [
      "Self-approval, application and publication",
      "Producer notes, answer keys and writes",
      "Producer privileges, approval and admission",
    ][i];
    const tools = table(
      ["Granted operation", "MCP tool"],
      a.tools.map((t) => [t.operation, t.tool]),
    );
    const settings = `<p><b>Standing instruction</b><br>${safe(a.standing)}</p><p><b>Method</b> · ${a.skill}</p>${pre(a.method)}
 <p><b>Route</b> · ${safe(a.route)}</p>${tools}<p class="gap"><b>Excluded</b></p>${table(["Operation", "Reason"], Object.entries(a.excluded))}
 <p class="gap">${a.outputs.join(" · ")}</p>${pre({ chat: j.chat, workflow: j.stage, registry: a.registry, domainPin: a.domainPin })}`;
    const costs = table(
      ["Lookup", "Context", "Est. tokens"],
      [[0, "Starting context", a.initialTokens], ...j.costs.map((c) => [c.step, c.lookup, c.tokens])],
    );
    const extra = [
      detail(
        "Inspect route, slice and sample",
        `<p>${s.cards.map((c) => safe(c.summary)).join(" ")}</p>${pre(s.selection)}${s.slices.map((x) => pre(x.text)).join("")}${detail("Show optional example", pre(s.example))}${detail("Open candidate and preview", pre(s.plan))}`,
      ),
      detail(
        "Inspect ranked packets",
        `<p>Tenant A · valid ${s.packet.at} · known ${s.packet.known}</p>${table(
          ["Rank", "Source"],
          s.packet.ranked.map((h) => [h.rank, h.source]),
        )}${source(s.lead)}${pre(s.packet)}${detail("Gap packet", pre(s.miss))}`,
      ),
      detail("Inspect the review", `${table(["Dimension", "Observation"], s.checklist)}${pre(s.held)}`),
    ][i];
    const block = `<p class="hold"><b>Refused before execution</b><br>Tool calling is unavailable. No operations remain.</p>
 <p class="gap"><b>Required and missing</b></p>${list(r.missing)}<p><b>Removed grants</b></p>${table(
   ["Operation", "Before → after"],
   a.tools.map((t) => [t.operation, "Allowed → blocked"]),
 )}`;
    return `<article class="job ${removed ? "block" : selected === i ? "pick" : ""}"><div class="pad"><div class="label">0${i + 1}　 /　 ${ai ? "AI Engineer" : "Biotech"}</div><h3>${titles[i]}</h3>
 ${
   removed
     ? block
     : `<dl><div><dt>Allowed</dt><dd>${allow}</dd></div><div><dt>Expected output</dt><dd>${outputs}</dd></div><div><dt class="off">Blocked</dt><dd>${deny}</dd></div></dl>
 <p class="gap"><span class="short">${short(j[via])}</span> · ${a.tools.length} grants · ~${a.initialTokens} tokens</p>
 <button class="select" data-job="${i}" aria-label="Select ${titles[i]}" aria-pressed="${i === selected}">${i === selected ? "Selected" : "Select"} for ${via === "chat" ? "chat" : "this stage"}</button>`
 }</div>
 ${removed ? detail("View refusal record", pre(r)) : detail("Tools, skill and versions", settings) + detail("Context by lookup", costs) + extra}</article>`;
  }
  function evidence(s) {
    const ai = domain === 0;
    const p = data.passages[s.lead],
      c = data.passages[s.contrary],
      gap = s.gap;
    const prior = s.earlierPacket.ranked[0].source;
    const revision = (r, i) =>
      detail(
        ["Earlier answer · May 2", "Corrected answer · May 4", "Structured comparison · May 4"][i],
        `<p>${r.revision} · ${r.assertion} · UTF-16 [${r.span.start}, ${r.span.end})</p>${pre(i === 2 ? JSON.parse(r.body) : r.body)}
    ${r.opened.map((h) => source(h.source)).join("")}${pre({ anchor: r.anchor, selection: r.selection, body: r.hash, support: r.support, bundle: r.bundle })}`,
      );
    return `<section id="evidence"><h2>${removed ? "Earlier run · recorded evidence" : "Follow one question through the correction"}</h2>
 <div class="twocol">
 <article class="panel"><div class="label">${s.question.question}　 /　 Valid on May 2, 2026</div>
 ${stage("01　 May 2 · Interrupted", s.before.proposition, `<p>One capture saved. Resume reopens it under the same tenant and schema. Duplicate captures added on retry · 0.</p>${source(prior)}`)}
 ${stage("02　 May 4 · Resumed", s.after.proposition, `<p>Effective May 1 · learned May 3. The earlier use <code>${s.priorUses[0]}</code> needs review.</p><blockquote>${safe(p.quote)}</blockquote>${source(s.lead)}`)}
 ${stage("03　 Challenge", ai ? "Community interpretation" : "Retailer assertion", `<blockquote>${safe(c.quote)}</blockquote><p>${safe(s.judgment.basis)}</p>${source(s.contrary)}${detail("Judgment and uncertainty", pre(s.judgment))}`)}
 </article>
 <article class="panel"><div class="label">Disposition　 /　 Restricted preview</div>
 <div class="good"><b>${ai ? "Allowed · 60 rpm per worker" : "Supported · same elemental amount"}</b><p>${ai ? "Two workers share 120 rpm. Loom 3.2 pins orbital-r1-2026-04-17. Weave owns backoff, so set max_retries=0 and check the prior receipt on resume." : "The label declares 100 mg from bisglycinate in two capsules. LANTERN-8 used 100 mg from citrate in a sachet."}</p></div>
 <div class="hold"><b>${ai ? "Refused · 120 rpm per worker" : "Refused · formula equivalence"}</b><p>${ai ? "That would allocate 240 rpm from one project pool. A second SDK retry loop is also blocked." : "Both the salt and delivery form differ. The trial record cannot establish a retail effect."}</p></div>
 <p><b>Copied example stopped.</b> ${s.example.amount} ${s.example.unit} failed the source check. The corrected candidate uses ${s.after.value.amount} ${s.after.value.unit}. Preview <code>${short(s.plan.previewDigest)}</code> · 0 writes.</p>
 <p><b>Still open · <code>${gap.id}</code></b><br>${ai ? "Enterprise terms are unresolved." : "No supported pediatric fracture finding."} Text returned ${gap.textHits} passages. Retrieval ${gap.retrievalAbstained ? "abstained" : "did not abstain"}. Evidence review withheld the claim.</p>
 ${detail("Open the supporting passages", s.findings.map((f) => `<div class="row"><div class="label">${safe(f.question)}</div><p>${safe(f.statement)}</p>${f.links.map(source).join("")}</div>`).join(""))}
 <h3>What the reviewer caught</h3><p>The ledger omitted <b>${s.held.omitted}</b>. The scan found “${safe(s.held.statement)}” in the body. Removing the judgment for <b>${s.held.missingJudgment}</b> also stopped assembly.</p>
 <p>After correction all ${s.findings.length} findings matched. The text and structured outputs share evidence and have separate anchors. Admission remains pending.</p>
 ${s.revisions.map(revision).join("")}
 </article></div>
 ${detail("Research questions, budgets and receipts", pre(s.investigation) + pre(s.receipts))}
 </section>`;
  }
  function comparison(s) {
    const t = data.timing;
    return `<section id="routes"><h2>Which passage did the reader gain?</h2>
 <article class="panel"><p>${domain === 0 ? "WEAVE-7 gains the SDK retry rule through a link. The plain-language handoff finds both passages with text." : "GM-BG gains the compound register at rank 2 through a link to the material record."} Each served query costs one lookup plus one per reopened source. A dash marks a miss.</p>
 ${table(
   ["Case", "Channel", ...s.comparisons[0].targets.map((t) => t + " rank"), "Lookups"],
   s.comparisons.map((c) => [c.id, c.channel, ...c.ranks.map((r) => r ?? "—"), c.lookups]),
 )}
 ${s.comparisons[0].targets.map(source).join("")}
 <p class="sub">Named history is unavailable on these questions. Across both domains 14 of 90 requests had no named contract. The reader reopened the originals for all 108 derivative hits.</p></article></section>
 <section><h2>Guidance and timing controls</h2><div class="twocol"><article class="panel"><h3>Routing and isolation</h3>
 ${table(
   ["Cards", "Route", "Other tenant hits"],
   s.tests.map((g) => [g.guidance ? "On" : "Off", g.route, g.otherTenantHits]),
 )}
 <p>A changed schema head retired the guidance and left zero active tools. The scripted route stops without a current card.</p>
 ${detail("Stale guidance refusal", pre(s.jobs[0].retired))}
 </article><article class="panel"><h3>U57 · historical SDK timing</h3>
 ${table(
   ["When to load", "First context", "Total"],
   t.map((v, i) => [
     ["On demand", "Fields early", "Fields and example early"][i],
     v.initialTokens,
     v.includingExpansionAndExample,
   ]),
 )}
 <p>Same preview digest in all three trials. Keep explicit selection, deliberate expansion and examples on demand. Token counts are estimates. These scripts establish no performance advantage.</p></article></div></section>`;
  }
  function render() {
    const s = data.studies[domain],
      ai = domain === 0;
    document
      .querySelectorAll("[data-domain]")
      .forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.domain === domain)));
    document
      .querySelectorAll("[data-via]")
      .forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.via === via)));
    const toggle = el("remove");
    toggle.setAttribute("aria-pressed", String(removed));
    toggle.textContent = removed ? "Restore tool calling" : "Remove tool calling";
    el("environment").textContent = removed ? "Harness · tools off" : "One harness · read-only · network off";
    el("review").innerHTML =
      `<div class="context" aria-live="polite"><div class="label">${via === "chat" ? "Chat · selected presets" : "Workflow · selected stage profiles"}　/　${s.pin.version}</div>
 <h3>${ai ? "Which quota and retry policy can the coordinator rely on?" : "Does Glen Mineral match the formula studied in LANTERN-8?"}</h3>
 ${
   removed
     ? `<p class="hold"><b>Capability changed · tools on → off.</b> All three jobs stop. The evidence below belongs to the earlier run.</p>`
     : `<p class="sub">${via === "chat" ? "Chat and workflow resolve to the same settings." : "Each stage matches its chat preset."} The short hashes identify each effective profile.</p>`
 }</div>
 <div class="grid">${s.jobs.map((j, i) => job(s, j, i)).join("")}</div>
 <div class="sub">${ai ? "AI Engineer 0.12.0 · synthetic PostgreSQL binding" : "Biotech v2.4.0 · read-only SDL projection"} · Tenant A · UTF-8 bytes ÷ 4, rounded up · No stored preset</div>
 ${detail("Inherited settings, overrides and binding pins", pre({ inherited: data.inherited, versions: data.refs, overrides: { ...data.overrides, harness: { ...data.overrides.harness, tools: !removed } }, domain: s.pin, ...(ai ? { syntheticProof: data.aiProof } : {}) }))}
 ${evidence(s)}${comparison(s)}`;
    document.querySelectorAll("[data-job]").forEach(
      (b) =>
        (b.onclick = () => {
          selected = +b.dataset.job;
          render();
          document.querySelector(`[data-job="${selected}"]`).focus({ preventScroll: true });
        }),
    );
  }
  document.querySelectorAll("[data-domain]").forEach(
    (b) =>
      (b.onclick = () => {
        domain = +b.dataset.domain;
        render();
      }),
  );
  document.querySelectorAll("[data-via]").forEach(
    (b) =>
      (b.onclick = () => {
        via = b.dataset.via;
        render();
      }),
  );
  el("remove").onclick = () => {
    removed = !removed;
    render();
  };
  render();
})();
