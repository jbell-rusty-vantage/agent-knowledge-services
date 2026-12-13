import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { digestCanonical as hash } from "../packages/knowledge-operation-protocol/src/canonical.ts";
import { recordRef } from "../packages/research-core/src/digest.ts";
import { investigate, sources, validateSelection } from "./evidence-selection.mjs";
import { freeze, inspect } from "./evidence-companion.mjs";
import { scratch, patchReplay, bounds, receipts, compatibility } from "./evidence-controls.mjs";

const dir = scratch();
async function exercise(domain) {
  const { earlier, current: e } = await investigate(domain);
  const first = freeze(earlier, "text", "answer/1");
  const historical = inspect(earlier, first, e.scope);
  const text = freeze(e, "text", "answer/2"),
    structured = freeze(e, "structured", "comparison/2");
  const file = freeze(e, "file", "attachment/2"),
    collection = freeze(e, "collection", "rows/2");
  const path = join(dir, `${domain}.txt`);
  writeFileSync(path, file.text);
  const verify = (r) => inspect(e, r, e.scope, sources, readFileSync(path));
  const checks = [text, structured, file, collection].map(verify);
  assert.equal(text.manifest.selection, structured.manifest.selection);
  assert.notEqual(first.digest, text.digest);
  assert.equal(e.supersedes, hash(earlier));
  assert.equal(new Set(e.captures.map((c) => c.fragment.capture.digest)).size, e.captures.length);
  const repeated = freeze(e, "text", "repeated/2", { repeat: true });
  verify(repeated);
  const pair = [repeated.ledger.entries[0], repeated.ledger.entries.at(-1)];
  assert.equal(pair[0].quoteDigest, pair[1].quoteDigest);
  assert.notDeepEqual(pair[0].span, pair[1].span);
  const failures = [];
  function refuse(name, code, fn) {
    let detail;
    assert.throws(fn, (error) => {
      assert.equal(error.message, code, name);
      detail = error.census;
      return true;
    });
    failures.push({ name, code });
    return detail;
  }
  const changed = (value, mutate) => {
    const copy = structuredClone(value);
    mutate(copy);
    return copy;
  };
  const omitted = freeze(e, "text", "answer/held", { omit: 1 });
  const missed = refuse("undeclared finding", "CENSUS_HOLD", () => verify(omitted));
  assert.deepEqual(missed.outcome.reconciliation.unexplainedAuditorOnly, ["scan/1"]);
  refuse("collapsed repeated finding", "CENSUS_HOLD", () =>
    verify(freeze(e, "text", "repeated/held", { repeat: true, omit: 0 })),
  );
  refuse("reused first location", "CENSUS_HOLD", () =>
    verify(
      changed(repeated, (r) => {
        r.ledger.entries.at(-1).span = pair[0].span;
      }),
    ),
  );
  refuse("copied ledger", "WRONG_REVISION", () => verify({ ...structured, ledger: text.ledger }));
  refuse("shifted location", "CENSUS_HOLD", () => verify(changed(text, (r) => r.ledger.entries[0].span.start++)));
  refuse("edited body", "BODY_CHANGED", () => verify({ ...text, text: `${text.text}!` }));
  refuse("wrong tenant", "FORBIDDEN", () => inspect(e, text, { ...e.scope, tenant: "B" }));
  refuse("wrong domain", "FORBIDDEN", () => inspect(e, text, { ...e.scope, binding: "other" }));
  refuse("wrong assertion version", "WRONG_ASSERTION", () =>
    verify(
      changed(text, (r) => {
        r.ledger.entries[0].assertion = first.ledger.entries[0].assertion;
      }),
    ),
  );
  refuse("absent use", "MISSING_USE", () => verify(changed(text, (r) => r.manifest.uses.pop())));
  refuse("swapped support", "WRONG_USE", () =>
    verify(
      changed(text, (r) => {
        r.manifest.uses[0].support = r.manifest.uses[1].support;
      }),
    ),
  );
  refuse("copied field pointer", "WRONG_USE", () =>
    verify(
      changed(structured, (r) => {
        r.manifest.uses[0].anchor.pointer = r.manifest.uses[1].anchor.pointer;
      }),
    ),
  );
  refuse("missing judgment", "MISSING_JUDGMENT", () =>
    verifySelection((f) => {
      delete f[0].judgment;
    }),
  );
  refuse("self assessment", "MISSING_JUDGMENT", () =>
    verifySelection((f) => {
      f[0].judgment.author = "script";
    }),
  );
  function verifySelection(mutate) {
    return validateSelection(
      changed(e, (c) => mutate(c.findings)),
      e.scope,
    );
  }
  refuse("cycle A → B → A", "CIRCULAR_PREMISE", () =>
    verifySelection((f) => {
      for (const i of [0, 1]) f[i].support.required[0].derivedFrom = [recordRef("assertion", f[1 - i].assertion)];
    }),
  );
  refuse("removed contrary", "BROKEN_SUPPORT", () =>
    verifySelection((f) => {
      f.find((x) => x.support.contrary.length).support.contrary = [];
    }),
  );
  const id = e.findings[0].links[0].ref.id;
  refuse("unavailable bytes", "RAW_PARTNER_UNAVAILABLE", () =>
    inspect(
      e,
      structured,
      e.scope,
      sources.filter((d) => d.id !== id),
    ),
  );
  refuse("suppressed source", "RAW_PARTNER_UNAVAILABLE", () =>
    inspect(
      e,
      text,
      e.scope,
      changed(sources, (s) => {
        s.find((d) => d.id === id).revoked = true;
      }),
    ),
  );
  refuse("substituted capture", "RAW_PARTNER_UNAVAILABLE", () =>
    inspect(
      e,
      text,
      e.scope,
      changed(sources, (s) => {
        s.find((d) => d.id === id).capture += "!";
      }),
    ),
  );
  if (e.edges.length)
    refuse("broken ingredient edge", "BROKEN_EDGE", () =>
      inspect(
        e,
        text,
        e.scope,
        changed(sources, (s) => {
          s.find((d) => d.id === "material").links = [];
        }),
      ),
    );
  refuse("new edition with old bundle", "STALE_SELECTION", () => verify(first));
  for (const key of ["unit", "amount"])
    refuse(`changed ${key}`, "WRONG_FIELD", () =>
      verify(
        freeze(e, "structured", "comparison/changed", {
          transform: (rows) => {
            rows.find((f) => f.assertion.value.type === "quantity").assertion.value[key] =
              key === "unit" ? "kg" : "999";
          },
        }),
      ),
    );
  refuse("row swap", "ROW_CHANGED", () =>
    verify(freeze(e, "collection", "rows/swapped", { transform: (rows) => rows.reverse() })),
  );
  refuse("missing row", "MISSING_FINDING", () =>
    verify(freeze(e, "collection", "rows/missing", { transform: (rows) => rows.pop() })),
  );
  refuse("missing attachment", "FILE_UNAVAILABLE", () => inspect(e, file, e.scope, sources));
  writeFileSync(path, "substitute");
  refuse("file substitution", "FILE_UNAVAILABLE", () => verify(file));
  writeFileSync(path, file.text);
  const reduction = collection.manifest.uses.map((u) => ({
    row: u.anchor.row,
    item: u.anchor.item,
    support: u.support,
    occurrence: u.occurrence.id,
  }));
  assert.deepEqual(
    reduction.map((x) => x.row),
    e.findings.map((f) => f.field),
  );
  return {
    domain,
    earlier,
    first,
    historical,
    current: e,
    text,
    structured,
    collection,
    file,
    checks,
    reduction,
    repeated: pair,
    held: {
      revision: omitted.envelope,
      omitted: e.findings[1].field,
      statement: e.findings[1].assertion.proposition,
      census: missed,
      missingJudgment: e.findings[0].field,
    },
    reviewUses: first.manifest.uses.map((u) => u.occurrence.id),
    failures,
  };
}
const code = patchReplay(dir);
const report = {
  version: "checkpoint4.evidence.v1",
  status: "unadmitted",
  domains: await Promise.all(["ai-engineer", "biotech"].map(exercise)),
  code,
  receipt: receipts(code),
  bounds: await bounds(),
  compatibility: compatibility(),
};
const path = "fixtures/domain-evidence/companion.v1.json";
if (process.argv.includes("--record")) writeFileSync(path, `${JSON.stringify(report, null, 2)}\n`);
assert.deepEqual(JSON.parse(readFileSync(path)), report);
console.log(
  "E02 • six forms, two domains, capacity and non-claim controls, ten signed boundary requests.",
  report.domains.map((d) => d.failures.length),
  "refusals.",
  dir,
);
