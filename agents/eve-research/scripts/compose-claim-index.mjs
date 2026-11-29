// Prepare a contract for indexing source-attributed claim text alongside typed fixture proposals.
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";

const [store, out] = process.argv.slice(2);
if (!out) throw Error("Usage: node scripts/compose-claim-index.mjs CAPTURE_STORE OUTPUT");
const read = (p) => readFileSync(p, "utf8").replace(/^\uFEFF/, "");
const hash = (s) => "sha256:" + createHash("sha256").update(s).digest("hex");
const id = "r3-claim-index-20261123";
const files = {};
const crosswalk = [];
const pins = JSON.parse(read("reviews/batch-r2-1/intents/r2-dx-adjudication--elysium-health.intent.json")).pins;
for (const [cohort, source] of [
  ["dx", "r2-dx-adjudication-2026-11"],
  ["science", "r2-supplement-science-2026-11"],
]) {
  const claims = read("results/" + source + "/ledger.jsonl")
    .trim()
    .split(/\r?\n/)
    .map(JSON.parse)
    .filter((c) => c.kind === "claim" && c.verification?.status === "resolved");
  for (let start = 0; start < claims.length; start += 35) {
    const name = cohort + "-" + String(start + 1).padStart(3, "0");
    const intent = {
      schemaVersion: "biotech-knowledge-intent.v2",
      intentId: id + "-" + name,
      pins,
      context: {
        actor: { kind: "agent", id: "eve-fixture-index" },
        run: { system: "eve", runId: id, missionId: id, operationId: name },
        activityKind: "INGESTION",
      },
      basis: {
        creationOnly: { reason: "Index attributed fixture propositions for review by stable content identity." },
      },
      sources: [],
      subjects: [],
      proposals: [],
    };
    const sources = new Map();
    for (const [offset, c] of claims.slice(start, start + 35).entries()) {
      const n = start + offset + 1;
      const cap = join(store, "missions", source, "captures", c.captureId);
      const m = JSON.parse(read(cap + ".json"));
      const quote = c.quote,
        digest = c.verification.selectedContentDigest;
      if (hash(quote) !== digest || c.verification.occurrenceCount !== 1)
        throw Error("Invalid resolved locator " + c.id);
      const src = sources.get(c.captureId) ?? {
        ref: "s" + sources.size,
        source: {
          canonicalUri: m.finalUrl,
          sourceKind: m.conversion === "pdftotext-fallback" ? "PDF" : m.sourceKind.toUpperCase(),
        },
        snapshot: {
          retrievedAt: m.capturedAt,
          observedAt: m.capturedAt,
          contentHash: m.contentArtifact.digest,
          contentHashBasis:
            m.captureMethod === "file_text" && m.conversion !== "pdftotext-fallback"
              ? "STORED_EXCERPT_TEXT"
              : "TOOL_RENDITION",
          captureMethod: m.captureMethod === "https_get" ? "http-capture/1" : "mission-control/1",
          captureMethodDescription:
            "Round-two knowledge-verify " +
            m.captureMethod +
            " capture " +
            c.captureId +
            ". Digest identifies its stored content artifact.",
          captureCompleteness: m.captureMethod === "file_text" ? "PARTIAL_EXCERPT" : "UNKNOWN",
        },
        locators: [],
      };
      sources.set(c.captureId, src);
      const loc = "l" + n,
        pid = "p" + n;
      src.locators.push({
        ref: loc,
        selectorKind: "TEXT_QUOTE",
        selector: { basis: "raw-capture/v1", type: "TextQuoteSelector", exact: quote },
        exact: quote,
        expectedSelectedContentDigest: digest,
      });
      // Index what the source literally says. Ledger interpretation stays in the crosswalk.
      const proposition = c.entity + " | " + quote;
      const duplicate = intent.subjects.find(
        (s) => s.properties.proposition.trim().replace(/\s+/g, " ") === proposition.trim().replace(/\s+/g, " "),
      );
      const ref = duplicate?.ref ?? "c" + n;
      if (!duplicate)
        intent.subjects.push({
          ref,
          mode: "new",
          nodeType: "Claim",
          name: proposition.replace(/\s+/g, " ").slice(0, 60) + " [" + hash(proposition).slice(7, 19) + "]",
          properties: { proposition, claimType: "OTHER" },
          onMatch: "use_existing",
        });
      intent.proposals.push({
        proposalId: pid,
        kind: "assessment.record",
        assessmentKind: "QUALITY",
        status: "PROPOSED",
        methodVersion: "knowledge-verify/text-quote/v1",
        about: [ref],
        evidence: [loc],
        uidSegment: "fixture-r3-" + cohort + "-" + n + "-" + digest.slice(7, 23),
        summary: "Quote resolved once in capture " + c.captureId + ".",
        rationale: c.id,
      });
      crosswalk.push({
        cohort,
        ordinal: n,
        claimId: c.id,
        captureId: c.captureId,
        entity: c.entity,
        slot: c.slot,
        statement: c.statement,
        quoteDigest: digest,
        mirrorContainsQuote: read(cap + ".md").includes(quote),
        intent: name + ".json",
        proposal: pid,
      });
    }
    intent.sources = [...sources.values()];
    files[name + ".json"] = JSON.stringify(intent);
  }
}
const spec = {
  schemaVersion: "eve-agent-contract.v1",
  id,
  title: "Source-attributed fixture claim index",
  objective:
    "Stage the exact source-attributed propositions for all 573 verified fixture occurrences as a distinct evidence index, independent of their typed clinical or commercial interpretation.",
  instructions:
    "Load the claim-index skill, find its .json files under the skill directory in the sandbox, and copy each to /workspace/<name>.json then save_artifact graph/intents/<name>.json using sandboxPath. Submit graph_plan once per input (parallelize tool calls), log outcomes. Do not edit quoted evidence or use any apply operation. Save report.md with exact coverage and failed filenames. Keep replies brief; do not read file contents into model context. The intent payloads were deterministically prepared from quote-gated ledgers. This phase stages source claims, not the clinical or financial assertions they may imply.",
  modelProvider: "gateway",
  model: { id: "openai/gpt-6.2-sol", reasoning: "low" },
  tools: ["save_artifact", "graph_plan"],
  skills: [
    {
      name: "claim-index",
      description: "Exact ingestion intents for the verified fixture proposition index.",
      content:
        "Each .json sibling is ready for plan-only validation. Use bash to find this skill directory and copy into /workspace. Do not change the files.",
      files,
    },
  ],
  successCriteria: ["Plan the staged source-attributed claims and report the status of each file."],
  outputs: [{ name: "report.md", description: "Verified and incomplete plans" }],
  budget: { maxCostUsd: 0.7, maxNewInputTokens: 150000 },
  compaction: { compactAtTokens: 80000 },
};
if (Buffer.byteLength(JSON.stringify(spec)) > 895000) throw Error("Claim index contract exceeds admission size");
writeFileSync(out, JSON.stringify(spec));
writeFileSync(out + ".crosswalk.jsonl", crosswalk.map((c) => JSON.stringify(c)).join("\n") + "\n");
console.log(
  Object.keys(files).length,
  "intents",
  crosswalk.length,
  "occurrences",
  Buffer.byteLength(JSON.stringify(spec)),
  "bytes",
);
