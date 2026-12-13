import { z } from "zod";
import { key, sha } from "./path-journal.js";
import { Submit, Preview, Approve, Apply, Finding, ReceiptLookup } from "./admission.js";
import {
  Query,
  Preflight,
  SearchEncounter,
  SelectionEncounter,
  CaptureEncounter,
  CheckExact,
  Judgment,
} from "./investigation.js";
import type { PathOperation } from "../path.js";
const count = z.int().nonnegative();
const size = { characters: count };
const scalar = z.union([z.string().max(2000), z.number(), z.boolean(), z.null()]);
const numberRows = z.strictObject({ rows: count });
const counts = { counts: numberRows, omitted: numberRows };
const pin = { head: key, encounterWatermark: key };
const columns = z.array(key).max(128);
const rows = z.array(z.array(scalar).max(128));
const read = z.strictObject({
  name: key.max(64),
  purpose: z.string().min(1).max(300),
  query: key,
  held: z.boolean(),
  columns,
  rows: rows.max(50),
  ...counts,
});
const encounter = z.strictObject({ encounterId: z.uuid(), ...size });
const strict = z.strictObject;
const id = { intentId: z.uuid() };
const receipt = strict({
  receipt: strict({
    ...id,
    receiptId: z.uuid(),
    statementHash: sha,
    changeSetHash: sha,
    head: key,
    appliedAt: z.iso.datetime(),
    outputRevision: key.nullable(),
    uses: count,
  }),
  ...size,
});
const row = z.record(key, scalar).nullable();
const change = strict({ op: z.enum(["insert", "update", "delete"]), before: row, after: row });
const relation = strict({ name: key, inserted: count, updated: count, deleted: count, rows: z.array(change).max(200) });
const changeSet = strict({ hash: sha, head: key, relations: z.array(relation).max(64), ...counts, ...size });
const field = z.string().max(300);
const rowCheck = strict({
  rule: key,
  id: key,
  rowKey: field,
  path: field,
  outcome: z.boolean(),
  evidenceRef: field.optional(),
});
const postcondition = strict({ name: key, ok: z.boolean(), what: z.string().max(500) });
const origin = strict({
  runId: key.max(64).optional(),
  unitAddress: z.string().max(900).optional(),
  attempt: z.int().positive().optional(),
  asserted: z.boolean(),
});
const intent = Submit.omit({ additionalPurpose: true, idempotencyKey: true }).extend({
  ...id,
  statementHash: sha,
  purpose: z.string().max(500),
  origin,
  state: z.enum(["submitted", "refused"]),
});
export const contracts = {
  "retrieve.query": [Query, strict({ name: key, ...pin, columns, rows: rows.max(2000), ...counts, ...size })],
  "retrieve.preflight": [
    Preflight,
    strict({ packetId: z.uuid(), ...pin, at: z.iso.datetime(), reads: z.array(read).max(16), ...size }),
  ],
  "discover.search": [SearchEncounter, encounter],
  "discover.import": [SearchEncounter, encounter],
  "discover.select": [SelectionEncounter, encounter],
  "inspect.capture_source": [CaptureEncounter, encounter.extend({ digest: sha })],
  "verify.exact": [
    CheckExact,
    strict({
      verificationId: z.uuid(),
      ok: z.boolean(),
      contrary: z.boolean(),
      semanticEligibility: z.boolean(),
      ...size,
    }),
  ],
  "evaluate.judge": [
    Judgment,
    strict({
      judgmentId: z.uuid(),
      judge: key,
      revision: key,
      producerFamily: key,
      family: key,
      sameFamily: z.boolean(),
      support: z.boolean(),
      attribution: z.boolean(),
      explanation: z.string().max(1000),
      costMicros: count,
      ...size,
    }),
  ],
  "ingest.submit": [Submit, strict({ intent, findings: z.array(Finding).max(64), ...size })],
  "ingest.preview": [
    Preview,
    strict({
      ...id,
      changeSet,
      rowChecks: z.array(rowCheck).max(200),
      rowCheckCount: count,
      omittedRowChecks: count,
      rowCheckManifestHash: sha,
      postconditions: z.array(postcondition).max(32),
      ...size,
    }),
  ],
  "ingest.approve": [
    Approve,
    strict({
      ...id,
      approvedBy: strict({ kind: z.literal("human"), id: key }),
      approvedAt: z.iso.datetime(),
      changeSetHash: sha,
      ...size,
    }),
  ],
  "ingest.apply": [Apply, receipt],
  "ingest.receipt": [ReceiptLookup, receipt],
} satisfies Record<PathOperation, [z.ZodType, z.ZodType]>;
