import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { digest } from "./domain-store.mjs";
const text = (f) => readFileSync(f, "utf8").replaceAll("\r\n", "\n");
export function inventory() {
  const base = "../../belllabs-design/ai-engineer/database/postgres/provenance/query-ledger/QUERY-LEDGER.json";
  const snapshot = JSON.parse(text(base)),
    lines = text(`${base}l`),
    ledger = lines.trim().split("\n").map(JSON.parse);
  assert.deepEqual(ledger.slice(0, snapshot.length), snapshot);
  const old = JSON.parse(text("fixtures/retrieval-groundwork/ledger.json"));
  assert.equal(digest(lines), old.digestLF);
  const normalized = (r) => r.text.normalize("NFC").trim().toLowerCase().replace(/\s+/g, " ");
  const grouped = Map.groupBy(ledger, normalized);
  const matrix = [...grouped.entries()].map(([q, rows]) => ({
    question: digest(q),
    rows: rows.map((r) => ledger.indexOf(r) + 1),
    levels: new Set(rows.map((r) => r.level)).size,
    verdicts: new Set(rows.map((r) => r.verdict)).size,
  }));
  const workspace = ledger.filter((r) => r.level.startsWith("workspace traversal")).length;
  const reconciliation = {
    ...old,
    jsonRows: snapshot.length,
    jsonDistinct: new Set(snapshot.map(normalized)).size,
    additionalLines: ledger.length - snapshot.length,
    repeatedObservations: ledger.length - grouped.size,
    levelAndText: new Set(ledger.map((r) => digest([r.level, normalized(r)]))).size,
    differingVerdicts: matrix.filter((g) => g.verdicts > 1).length,
    workspace,
    other: ledger.length - workspace,
    proposed: 141,
    imported: 0,
    reason: "No supplied 141-case manifest or document split. Preserve repeated observations for adjudication.",
    matrix,
  };
  const path = "../../biotech/biotech-knowledge-services/schema/pinned/";
  const pin = JSON.parse(text(`${path}PIN.json`));
  const sdl = text(`${path}release/sdl/assembled.graphql`);
  const types = [
    "Product",
    "ProductVariant",
    "Package",
    "LabelVersion",
    "IngredientMaterial",
    "ChemicalSubstance",
    "Study",
    "StudyArm",
    "InterventionComponent",
    "OutcomeDefinition",
    "StudyResult",
    "MerchantListing",
  ];
  const relations = [
    "HAS_VARIANT",
    "HAS_PACKAGE",
    "HAS_LABEL_VERSION",
    "DECLARES_COMPONENT",
    "REALIZES_SUBSTANCE",
    "HAS_ARM",
    "HAS_COMPONENT",
    "ADMINISTERS",
    "RESULT_FOR_ARM",
  ];
  for (const name of types) assert.ok(sdl.includes(`type ${name} implements`), name);
  for (const name of relations) assert.ok(sdl.includes(`@relationship(type: "${name}"`), name);
  const profile = JSON.parse(text("profiles/ai-engineer/profile.json"));
  const ai = JSON.parse(text("fixtures/checkpoint-2/navigation.json")).producer.second;
  const card = JSON.parse(ai.text.split("\n")[2]);
  assert.ok(
    card.write.subjectKinds.includes("model_offering") &&
      card.write.stream === "offering_limit" &&
      card.write.unit === "rpm",
  );
  assert.equal(card.schemaHead, profile.schemaHead);
  const bindings = {
    "ai-engineer": {
      version: profile.release,
      head: profile.schemaHead,
      fingerprint: profile.fingerprint,
      historySubjects: ["orbital-standard"],
      historyType: "model_offering",
      stream: card.write.stream,
      unit: card.write.unit,
      queries: card.reads,
    },
    biotech: {
      version: pin.releaseId,
      releaseDigest: pin.schemaReleaseDigest,
      sdlLF: digest(sdl),
      types,
      relations,
      historySubjects: ["glen"],
      historyType: "LabelVersion",
    },
  };
  return { bindings, reconciliation };
}
