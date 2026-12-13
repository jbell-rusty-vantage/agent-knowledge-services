/** Proposal guidance only. The installed profile selects both the card and its evidence checks.
 * Resolve on every render and preview. Never reuse a caller-supplied set of fields. */
import { z } from "zod";
import { digestBytes } from "@aiengineer/knowledge-operation-protocol";
import { hash, key, sha, stop } from "./path-journal.js";

const text = z.string().min(1).max(1800);
const locator = z.strictObject({ capture: sha, start: z.int().nonnegative(), end: z.int().positive(), quote: text });
const examples = { subject: "example:meter", edition: "demo-8" };
const cards = {
  entity: {
    fields: { subject: key, edition: key, identifier: key },
    rule: "Resolve identity and edition together. A matching label alone is ambiguous.",
    sample: { ...examples, identifier: "METER-8" },
    read: "Resolve the identifier and compare the returned edition.",
  },
  relationship: {
    fields: { subject: key, edition: key, predicate: key, object: key, objectEdition: key },
    rule: "Resolve both endpoints and the direction. Equal values do not establish a link.",
    sample: { ...examples, predicate: "uses", object: "example:cell", objectEdition: "demo-3" },
    read: "Follow the edge and compare both endpoint editions.",
  },
  fact: {
    fields: {
      subject: key,
      edition: key,
      field: key,
      amount: z.number(),
      unit: key,
      basis: key,
      effective: z.iso.date(),
      known: z.iso.date(),
    },
    rule: "Keep unit, basis and both clocks. Preserve the previous value at its earlier knowledge cutoff.",
    sample: {
      ...examples,
      field: "capacity",
      amount: 17,
      unit: "Wh",
      basis: "per battery",
      effective: "2025-02-03",
      known: "2025-02-08",
    },
    read: "Read the same valid time before and after the new observation.",
  },
  document: {
    fields: { subject: key, edition: key, mediaType: key, section: key, rights: key },
    rule: "Identify the exact source unit and its rights. Preserve bytes and any conversion losses.",
    sample: { ...examples, mediaType: "text/plain", section: "ratings", rights: "demo" },
    read: "Open the unit by digest, edition and byte range.",
  },
  digest: {
    fields: { subject: key, edition: key, summary: text, procedure: key, losses: z.array(key).max(32) },
    rule: "Link every abstraction to raw bytes. Record omissions and open the original before quoting.",
    sample: {
      ...examples,
      summary: "The meter uses a replaceable cell.",
      procedure: "abstraction@1",
      losses: ["serial number"],
    },
    read: "Resolve the raw partner and reopen the attributed passage.",
  },
  claim: {
    fields: { subject: key, edition: key, statement: text, judgment: sha },
    rule: "Separate a cited proposition from its independent assessment and any later admission.",
    sample: {
      ...examples,
      statement: "The meter uses a replaceable cell.",
      judgment: "<supply independent judgment digest>",
    },
    read: "Open the proposed claim by its receipt, then inspect support and limitations.",
  },
} as const;
export type PlacementKind = keyof typeof cards;
export type PlacementScope = {
  tenant: string;
  application: string;
  project: string;
  actor: string;
  purpose: string;
  head: string;
  profile: string;
};
export type PlacementAccess = PlacementScope & { canPropose: boolean; targets: readonly PlacementKind[] };
export type Timing = "on-demand" | "fields" | "example";
function select(scope: PlacementScope, access: PlacementAccess, kind: PlacementKind) {
  const { canPropose, targets, ...active } = access;
  if (
    !canPropose ||
    targets.length !== 1 ||
    targets[0] !== kind ||
    !Object.hasOwn(cards, kind) ||
    hash(active) !== hash(scope)
  )
    return;
  return cards[kind];
}

export function placementGuide(
  scope: PlacementScope,
  access: PlacementAccess,
  kind: PlacementKind,
  timing: Timing,
  request = false,
) {
  const card = select(scope, access, kind);
  if (!card || (!request && timing === "on-demand")) return;
  const content = {
    version: "placement@1",
    kind,
    required: [...Object.keys(card.fields), "locator"],
    rule: card.rule,
    locator: "Supply your own capture digest, UTF-8 start and exclusive end offsets and exact quote.",
    ...(timing === "example" || request ? { example: card.sample, read: card.read } : {}),
  };
  return { ...content, stamp: hash({ scope, content }) };
}

/** The host supplies the current capture and a domain check, never the model. This preview authorizes no effect. */
export function previewPlacement(
  scope: PlacementScope,
  access: PlacementAccess,
  kind: PlacementKind,
  input: unknown,
  bytes: Uint8Array,
  check: (value: Readonly<Record<string, unknown>>) => boolean,
) {
  const card = select(scope, access, kind);
  if (!card) stop("FORBIDDEN", "placement_scope");
  const result = z.strictObject({ ...card.fields, locator }).safeParse(input);
  if (!result.success) stop("INVALID_CONTRACT", "placement_fields");
  const record = result.data;
  const span = record.locator;
  if (
    digestBytes(bytes) !== span.capture ||
    span.start >= span.end ||
    span.end > bytes.length ||
    !Buffer.from(span.quote).equals(bytes.subarray(span.start, span.end))
  )
    stop("INCOMPLETE_EVIDENCE", "placement_locator");
  const before = hash(record);
  if (!check(structuredClone(record)) || hash(record) !== before) stop("INCOMPLETE_EVIDENCE", "placement_support");
  return {
    status: "proposal" as const,
    kind,
    head: scope.head,
    profile: scope.profile,
    receipt: hash({ scope, kind, record, version: "placement@1" }),
    writes: 0,
  };
}
