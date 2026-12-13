// Review fixture, not an MC compiler, grant source or deployable profile.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { registry, mayDiscover } from "../packages/contracts/src/operations/registry.ts";
import { hash, notes } from "./replay-candidate.mjs";

const root = "fixtures/checkpoint-0/";
const load = (name) => JSON.parse(readFileSync(`${root + name}.json`));
const { parts } = load("mc-inputs");
const { version, domain, jobs, harness } = load("jobs");
const manifest = JSON.parse(readFileSync("skills/manifest.json"));
const { registryHash, document, entryHashes } = JSON.parse(readFileSync("packages/contracts/versions/1.0.0.json"));
const estimate = (v) => Math.ceil(Buffer.byteLength(typeof v === "string" ? v : JSON.stringify(v), "utf8") / 4);
const part = (kind) => parts.find((p) => p.ref.startsWith(`${kind}:`));
const agent = part("agent_profile").body;
const runtime = part("harness_profile").body;
const workflow = part("workflow_profile").body.settings;
assert.equal(workflow["transfer.profile"], part("transfer_profile").ref);
assert.ok(agent.instructions.includes(part("instruction_part").ref));
const grants = [
  "schema.search",
  "schema.get",
  "ingest.plan",
  "retrieve.evidence_units",
  "retrieve.query",
  "inspect.read",
  "retrieve.explain",
  "retrieve.replay",
];
const caller = { principal: "agent", actions: ["knowledge.read"], admitted: [] };
const byId = (id) => registry.find((row) => row.id === id);
const skillText = (path) =>
  readFileSync(
    path === "knowledge-retrieval-and-evidence/SKILL.md" ? `${root}retrieval-method.txt` : `skills/${path}`,
    "utf8",
  ).replaceAll("\r\n", "\n");
const isolate = (notes) =>
  notes.map(({ id, text, digest, effective, learned }) => ({ id, text, digest, effective, learned }));

function compose(job, { caps = harness, actual = grants, head = domain.head, enabled = true } = {}) {
  const skill = { ...manifest.skills.find((s) => s.id === job.skill) };
  const text = skillText(skill.path);
  // Replay only. The checkpoint recorded a catalog label newer than the embedded body.
  if (skill.id === "knowledge-retrieval-and-evidence") {
    skill.version = "1.3.0";
    assert.equal(hash(text), "sha256:0571ff8ef1407b32a465cc5879d82bb8eeac92d064f64113564a86887d9e28d9");
    assert.match(text, /version: "1\.2\.0"/);
  }
  const at = text.indexOf(job.method);
  assert.ok(at >= 0);
  const method = text.slice(at).split(/\n## /)[0].trim().split("\n").slice(0, 7).join("\n");
  const guidance = enabled && head === domain.head && caps.skills;
  const selected = [...job.required, ...job.optional];
  const excluded = [];
  const tools = [];
  for (const id of selected) {
    const row = byId(id);
    const reason = !caps.tools
      ? "tool calling unavailable"
      : !actual.includes(id)
        ? "no scoped grant"
        : !row || !mayDiscover(row, caller)
          ? (row?.requires ?? "action denied")
          : !row.mcp || row.class !== "read"
            ? "read-only preview"
            : null;
    if (reason) excluded.push({ id, reason });
    else {
      const spec = document.find((d) => d.id === id);
      const b = spec.bindings[0];
      tools.push({ id, host: b.host, tool: b.mcp[0], required: spec.input.required ?? [] });
    }
  }
  const missing = excluded.filter((e) => job.required.includes(e.id));
  if (missing.length || !caps.skills || head !== domain.head)
    return {
      status: "refused",
      missing,
      reason:
        head !== domain.head
          ? "stale guidance"
          : !caps.skills
            ? "skill loading unavailable"
            : "required tool unavailable",
      active: [],
      tools: [],
    };
  const standing = "Keep source IDs exact and explain disagreements.";
  const initial = {
    role: job.role,
    standing,
    instruction: job.instruction,
    tools,
    deny: job.deny,
    outputs: job.outputs,
    ...(guidance ? { skill: `${skill.id}@${skill.version}`, route: job.route } : {}),
  };
  const slice = {
    entity: domain.entity,
    feature: domain.feature,
    locator: domain.locator,
    authority: domain.authority,
    ...(job.role === "ingestion"
      ? { intent: domain.write, required: ["worldInterval", "temporalBasis", "claimId"], fallback: "candidate.stage" }
      : { query: domain.read, filters: ["tenant", "effectiveAt", "knownAt"] }),
  };
  const onDemand = guidance
    ? [
        {
          lookup: "method",
          excerpt: method,
          scope: "The selected tool list is exhaustive. Skip any other skill steps.",
        },
        { lookup: "synthetic domain slice", ...slice },
      ]
    : [];
  return {
    status: "preview",
    initial,
    onDemand,
    excluded,
    context: {
      units: "estimated tokens, UTF-8 bytes / 4 rounded up",
      initial: estimate(initial),
      parts: Object.fromEntries(Object.entries(initial).map(([k, v]) => [k, estimate(v)])),
      lookups: onDemand.length,
      additional: onDemand.map(estimate),
    },
    active: guidance
      ? [
          { ref: initial.skill, path: skill.path, digest: hash(text), heading: job.method },
          domain.ref,
          domain.binding,
          head,
        ]
      : [],
    sources: tools.map((t) => ({ id: t.id, digest: entryHashes[t.id] })),
  };
}

const previews = jobs.map((j) => compose(j));
const disabled = jobs.map((j) => compose(j, { enabled: false }));
const refused = jobs.map((j) => compose(j, { caps: { ...harness, tools: false } }));
const stale = compose(jobs[0], { head: "sdk-schema@2" });
assert.ok(refused.every((r) => r.status === "refused" && !r.tools.length));
assert.deepEqual(stale.active, []);
assert.equal(compose(jobs[0], { caps: { ...harness, skills: false } }).status, "refused");
assert.equal(compose(jobs[1], { actual: grants.filter((id) => id !== "retrieve.query") }).status, "refused");
const changed = compose(jobs[1], { actual: grants.filter((id) => id !== "inspect.read") });
const ids = (view) => view.initial.tools.map((t) => t.id);
const diff = {
  removed: ids(previews[1]).filter((id) => !ids(changed).includes(id)),
  before: previews[1].context.initial,
  after: changed.context.initial,
  reason: changed.excluded,
};
assert.deepEqual(diff.removed, ["inspect.read"]);

// Script only. No LLM is scored. The same access filter runs even without guidance.
function exercise([ingest, read, review]) {
  const route = ingest.onDemand.find((d) => d.intent)?.intent ?? "abstain";
  const priority = { release: 0, summary: 1, prior: 2 };
  const lookup = (tenant, at) =>
    isolate(notes.filter((n) => n.tenant === tenant && n.learned <= at && n.effective <= at)).sort(
      (a, b) => b.effective.localeCompare(a.effective) || priority[a.id] - priority[b.id],
    );
  const may2 = lookup("A", "2026-05-02"),
    may4 = lookup("A", "2026-05-04"),
    other = lookup("B", "2026-05-04");
  assert.equal(may2.length, 1);
  assert.ok(!may2.some((n) => n.text.includes("40")));
  assert.equal(may4[0].digest, notes[1].digest);
  assert.ok(may4[0].text.includes("20 to 40"));
  assert.deepEqual(
    may4.map((n) => n.id),
    ["release", "summary", "prior"],
  );
  assert.deepEqual(other, []);
  for (const view of [ingest, read, review]) {
    assert.ok(ids(view).every((id) => byId(id).class === "read"));
    assert.ok(!JSON.stringify(view.initial).includes("40 requests"));
  }
  return { route, may2, may4, otherTenant: other, holdPublication: true };
}
const on = exercise(previews),
  off = exercise(disabled);
assert.equal(on.route, "fact.assert_state");
assert.equal(off.route, "abstain");
assert.deepEqual(on.may2, off.may2);
const report = {
  version,
  registryHash,
  provenance: parts.map(({ ref, hash }) => ({ ref, hash })),
  inherited: { workflow, model: agent.settings.model, hooks: agent.settings.hooks, harness: runtime },
  overrides: {
    model: "scripted only",
    provider: "in-process deterministic fixture",
    harness,
    standing: "adapted to one SDK from source-evidence@1",
    capabilitiesReplaced: agent.settings.capabilities,
    toolSelection: "U18 pending. Intersect requested IDs with fixture scoped grants and KS actions.",
    cliConnection: "none",
  },
  domain,
  caller,
  scopedOperations: grants,
  previews,
  diff,
  disabledTools: refused,
  stale,
  scripted: { on, off },
};
const path = `${root}effective-jobs.json`;
const bytes = `${JSON.stringify(report, null, 2)}\n`;
if (process.argv.includes("--write")) writeFileSync(path, bytes);
assert.ok(readFileSync(path, "utf8").replaceAll("\r\n", "\n") === bytes, "profile preview drift");
for (const p of previews)
  console.log(
    p.initial.role,
    p.context.initial,
    "+",
    p.context.additional.join(" + "),
    "estimated tokens",
    ids(p).join(", "),
  );
console.log(
  "No tools: 3 refused. Stale guidance removed. May 2:",
  on.may2[0].text,
  "May 4:",
  on.may4[0].text,
  "Tenant B:",
  on.otherTenant.length,
);
