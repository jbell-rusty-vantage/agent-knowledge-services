// Scripted routing controls. No evaluator labels in the guide, no model or approval calls.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { placementGuide, previewPlacement, hash } from "../packages/knowledge-db/dist/path.js";
import { digestBytes } from "../packages/knowledge-operation-protocol/dist/index.js";

const docs = JSON.parse(readFileSync("fixtures/domain-retrieval/sources.json", "utf8")).sources;
function history(subject, valid, known) {
  return docs
    .filter(
      (d) =>
        d.subject === subject &&
        d.tenant === "A" &&
        d.published &&
        !d.revoked &&
        d.effective <= valid &&
        d.learned <= known &&
        d.id.startsWith("quota-"),
    )
    .sort((a, b) => b.effective.localeCompare(a.effective))[0];
}
const at = "2026-05-02";
assert.equal(history("orbital-standard", at, at).id, "quota-apr");
assert.equal(history("orbital-standard", at, "2026-05-04").id, "quota-may");
const keys = new Set();
const receipt = [];
for (const [doc, unit, amount, basis, wrong] of [
  ["quota-may", "rpm", 120, "per project", "per agent"],
  ["label-v2", "mg", 100, "elemental per serving", "compound mass"],
]) {
  const d = docs.find((x) => x.id === doc);
  const ai = d.domain === "ai-engineer";
  const base = { subject: d.subject, edition: d.id };
  const capture = Buffer.from(d.capture);
  const start = capture.indexOf(d.quote);
  assert.equal(start, capture.lastIndexOf(d.quote));
  const locator = { capture: digestBytes(capture), start, end: start + Buffer.byteLength(d.quote), quote: d.quote };
  const scope = {
    tenant: "A",
    application: d.domain,
    actor: "fixture-writer",
    purpose: "proposal",
    project: "lab",
    head: "2026-05-04",
    profile: hash([d.domain, "placement@1"]),
  };
  const rows = {
    entity: { identifier: d.ref },
    relationship: ai
      ? { predicate: "shared-by", object: "parallel-agents", objectEdition: d.id }
      : { predicate: "declares-form", object: "magnesium-bisglycinate", objectEdition: "label-v2" },
    fact: { field: ai ? "limit" : "magnesium", amount, unit, basis, effective: d.effective, known: d.learned },
    document: { mediaType: "text/markdown", section: d.title, rights: "fixtures" },
    digest: { summary: d.authored, procedure: "authored@1", losses: ["formatting"] },
    claim: { statement: d.quote, judgment: hash({ source: d.id, judge: "scripted-equality", statement: d.quote }) },
  };
  for (const [kind, fields] of Object.entries(rows)) {
    const expected = { ...base, ...fields, locator };
    const access = { ...scope, canPropose: true, targets: [kind] };
    const preview = (value, active = access) =>
      previewPlacement(scope, active, kind, value, capture, (r) => hash(r) === hash(expected));
    const guide = (when, active = access, more = false) => placementGuide(scope, active, kind, when, more);
    assert.equal(guide("on-demand"), undefined);
    const early = guide("fields"),
      sample = guide("example");
    assert.deepEqual(Object.keys(expected).sort(), early.required.toSorted());
    assert.equal(early.example, undefined);
    assert.deepEqual(sample, guide("on-demand", access, true));
    assert(!JSON.stringify(sample).includes(d.quote));
    assert(!("locator" in sample.example));
    for (const patch of [
      { canPropose: false },
      { targets: [kind, "other"] },
      { tenant: "B" },
      { actor: "reader" },
      { head: "2026-05-02" },
      { profile: hash("other") },
      { project: "different" },
      { purpose: "personal" },
    ]) {
      const changed = { ...access, ...patch };
      assert.equal(guide("example", changed, true), undefined);
      assert.throws(() => preview(expected, changed), /placement_scope/);
    }
    const ok = preview(expected);
    assert.equal(ok.writes, 0);
    assert.deepEqual(preview(expected), ok);
    assert(!keys.has(ok.receipt));
    keys.add(ok.receipt);
    for (const name of early.required) {
      const partial = { ...expected };
      delete partial[name];
      assert.throws(() => preview(partial), /placement_fields/);
    }
    assert.throws(() => preview({ ...expected, owner: "person" }), /placement_fields/);
    assert.throws(() => preview({ ...expected, locator: { ...locator, start: start + 1 } }), /placement_locator/);
    assert.throws(() => preview({ ...sample.example, locator }), /placement_support|placement_fields/);
    if (kind === "fact") {
      assert.throws(() => preview({ ...expected, basis: wrong }), /placement_support/);
      assert.throws(() => preview({ ...expected, known: "2026-05-02", effective: "2026-01-02" }), /placement_support/);
      if (ai) assert.throws(() => preview({ ...expected, amount: 60 }), /placement_support/);
    }
    receipt.push({ application: d.domain, kind, fields: early.stamp, example: sample.stamp, receipt: ok.receipt });
  }
}
console.log(JSON.stringify({ scripted: true, receipts: receipt, digest: hash(receipt) }));
