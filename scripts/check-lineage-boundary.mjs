// node --import tsx --test scripts/check-lineage-boundary.mjs
// Controlled await points complement the installed fresh-reader experiment.
import assert from "node:assert/strict";
import test from "node:test";
import { Lineage, PathJournal, hash } from "../packages/knowledge-db/src/path.ts";
import { digestBytes } from "../packages/knowledge-operation-protocol/dist/index.js";

function setup() {
  const content = Buffer.from("π is not three");
  const proof = hash("pin");
  const span = {
    fragment: "ratio",
    fragmentDigest: proof,
    capture: digestBytes(content),
    start: 0,
    end: 2,
    quoteDigest: digestBytes(content.subarray(0, 2)),
    relation: "support",
    rights: "lab",
    effective: "2026-05-01",
    known: "2026-05-02",
  };
  const use = {
    id: "hit",
    anchor: proof,
    assertion: "claim",
    assertionDigest: proof,
    support: proof,
    judgment: proof,
    sources: [span],
  };
  const revision = {
    id: "page",
    kind: "report",
    manifest: proof,
    selection: proof,
    body: proof,
    dependsOn: [],
    uses: [use],
  };
  const caller = {
    id: "reader",
    kind: "service",
    purpose: "review",
    origin: { asserted: false },
    project: "p",
    tenant: "t",
    application: "lab",
    pin: proof,
  };
  const access = {
    permits: () => true,
    permitsSource: () => true,
    bytes: async () => content,
    verify: async () => true,
    acceptsReplacement: async () => true,
  };
  const journal = new PathJournal({ query: async () => ({ rows: [] }) }, caller, "request");
  journal.history = async (id) => [
    {
      subject: id,
      operation: "lineage.index",
      data: revision,
      response: { digest: hash(revision) },
      purpose: caller.purpose,
      pin: proof,
    },
  ];
  const api = new Lineage(journal, access);
  return { access, content, span, use, revision, api, journal, open: () => api.open("page", "hit", proof, true) };
}

test("open returns a private snapshot from one audited read", async () => {
  const { open, access, content, use, span } = setup();
  use.sources.push({ ...span, fragment: "comparison", fragmentDigest: hash("other"), relation: "contrary" });
  const calls = [];
  access.bytes = async (s) => {
    calls.push(s.fragment);
    if (s.fragment === "comparison") {
      const saved = Buffer.from(content);
      content.fill(0);
      return saved;
    }
    return content;
  };
  const original = Buffer.from(content);
  const result = await open();
  assert.deepEqual(calls, ["ratio", "comparison"]);
  assert.deepEqual(Buffer.from(result.bytes), original);
  assert.equal(result.span.end, 2);
});

test("a byte provider cannot rewrite the stored selectors", async () => {
  const { open, access, content } = setup();
  access.bytes = async (span) => {
    const swapped = Buffer.alloc(content.length);
    span.capture = digestBytes(swapped);
    span.quoteDigest = digestBytes(swapped.subarray(0, 2));
    return swapped;
  };
  await assert.rejects(open(), /INCOMPLETE_EVIDENCE partner/);
});

test("duplicate anchors cannot select an arbitrary relationship", async () => {
  const { open, use, span } = setup();
  use.sources.push({ ...span, relation: "contrary" });
  await assert.rejects(open(), /INCOMPLETE_EVIDENCE ambiguous_source/);
});

for (const mode of ["read", "history", "source"]) {
  test(`recheck ${mode} after the final fetch`, async () => {
    const { open, access, content } = setup();
    let live = true;
    access.permits = (action) => live || action !== mode;
    access.permitsSource = () => live || mode !== "source";
    access.bytes = async () => {
      live = false;
      return content;
    };
    await assert.rejects(open(), /SCOPE_DENIED/);
  });
}

for (const replay of [false, true]) {
  test(`recheck author at ${replay ? "receipt replay" : "insert"}`, async () => {
    const { access, revision, api, journal } = setup();
    let live = true;
    access.permits = (action) => live || action !== "record";
    journal.history = async () => {
      live = false;
      return [];
    };
    if (replay)
      journal.once = async (_operation, _entry, _apply, repeat) => {
        live = false;
        repeat();
        return {};
      };
    await assert.rejects(api.record(revision), /SCOPE_DENIED/);
  });
}
