import { digestBytes } from "@aiengineer/knowledge-operation-protocol";
import { z } from "zod";
import { type PathJournal, hash, key, measured, sha, stop, type PathSql, type StoredEvent } from "./path-journal.js";

const subject = z
  .strictObject({
    url: z.string().min(1).max(2000).optional(),
    source: z.string().min(1).max(300).optional(),
    entity: z.string().min(1).max(300).optional(),
    outputs: z.array(key).max(32).optional(),
  })
  .refine((value) => Object.keys(value).length > 0);
export const Preflight = z.strictObject({
  application: key.max(32),
  subject,
  head: key.optional(),
  encounterWatermark: key.optional(),
  only: z.array(key.max(64)).max(16).optional(),
});
const lead = z.strictObject({ url: z.string().min(1).max(2000), title: z.string().min(1).max(500) });
const question = { question: key, observedAt: z.iso.datetime() };
export const SearchEncounter = z.strictObject({
  ...question,
  query: z.string().min(1).max(2000),
  results: z.array(lead).max(50),
});
export const SelectionEncounter = z.strictObject({
  ...question,
  search: z.uuid(),
  choices: z
    .array(
      z.strictObject({
        index: z.int().min(0).max(49),
        action: z.enum(["select", "reject", "contrary"]),
        reason: z.string().min(1).max(500),
      }),
    )
    .min(1)
    .max(50),
});
export const CaptureEncounter = z.strictObject({
  ...question,
  selection: z.uuid(),
  index: z.int().min(0).max(49),
  effectiveAt: z.iso.datetime(),
  rights: key,
  ref: sha,
  edition: key,
  mediaType: key,
  losses: z.array(key).max(32),
});
export const Span = z.strictObject({
  capture: z.uuid(),
  digest: sha,
  start: z.int().nonnegative(),
  end: z.int().positive(),
});
export const Representation = z.strictObject({
  question: key,
  kind: z.enum(["contextualized", "authored"]),
  ref: sha,
  procedure: sha,
  spans: z.array(Span).min(1).max(32),
  losses: z.array(key).max(32),
});
export const CheckExact = z.strictObject({
  question: key,
  span: Span,
  quote: z.string().min(1).max(16384),
  version: key,
  metrics: z.array(key).max(16),
});

export interface EvidenceFiles {
  get(digest: string): Promise<Uint8Array>;
  allows(rights: string, purpose: string): boolean;
}
export interface PreflightRead {
  name: string;
  query: string;
  purpose: string;
  fields: readonly (keyof z.infer<typeof subject>)[];
  execute: (db: PathSql, selection: z.infer<typeof subject>) => Promise<Record<string, unknown>[]>;
}
export const Query = z.strictObject({
  application: key.max(32),
  name: key,
  params: z
    .record(key.max(64), z.union([z.string().max(2000), z.number(), z.boolean(), z.null()]))
    .refine((params) => Object.keys(params).length <= 32),
  head: key.optional(),
  encounterWatermark: key.optional(),
  limit: z.int().min(1).max(2000).default(100),
});
export type NamedQuery = z.infer<typeof Query>;
export interface NamedReads {
  known: readonly string[];
  enabled: readonly string[];
  execute(db: PathSql, input: NamedQuery): Promise<Record<string, unknown>[]>;
}
export const Judgment = z.strictObject({
  question: key,
  verificationId: z.uuid(),
  proposition: z.string().min(1).max(2000),
  role: key,
});
export interface Judge {
  id: string;
  family: string;
  revision: string;
  producerFamily(actor: string): string;
  evaluate(input: {
    quote: string;
    proposition: string;
    role: string;
  }): Promise<{ support: boolean; attribution: boolean; explanation: string; costMicros: number }>;
}

export interface InvestigationProfile {
  authorizeCapture(input: z.infer<typeof CaptureEncounter>, url: string): Promise<void>;
  files: EvidenceFiles;
  reads: readonly PreflightRead[];
  head: (db: PathSql) => Promise<string>;
}
const discoveries = ["discover.search", "discover.import", "discover.select", "inspect.capture_source"];
const scalar = (value: unknown) => {
  if (value === null || typeof value === "boolean" || typeof value === "number") return value;
  const text = value instanceof Date ? value.toISOString() : typeof value === "string" ? value : JSON.stringify(value);
  return text.slice(0, 2000);
};
function packetRead(name: string, purpose: string, query: string, found: Record<string, unknown>[]) {
  const columns = Object.keys(found[0] ?? {});
  if (columns.length > 128 || columns.some((c) => c.length > 128)) stop("INVALID_CONTRACT", "preflight_columns");
  return {
    name,
    purpose,
    query,
    held: found.length > 0,
    columns,
    rows: found.slice(0, 50).map((row) => columns.map((column) => scalar(row[column]))),
    counts: { rows: found.length },
    omitted: { rows: Math.max(0, found.length - 50) },
  };
}

export class Investigation {
  constructor(
    readonly journal: PathJournal,
    readonly profile: InvestigationProfile,
  ) {}
  async named(raw: unknown, reads: NamedReads) {
    const input = Query.parse(raw);
    const j = this.journal;
    if (input.application !== j.caller.application) stop("SCOPE_DENIED", "application");
    if (!reads.known.includes(input.name)) stop("QUERY_UNKNOWN", "name");
    if (!reads.enabled.includes(input.name)) stop("QUERY_NOT_ALLOWED", "name");
    const head = await this.profile.head(j.db);
    const encounterWatermark = await this.watermark();
    if (input.head && input.head !== head) stop("HEAD_MISMATCH", "knowledge");
    if (input.encounterWatermark && input.encounterWatermark !== encounterWatermark)
      stop("HEAD_MISMATCH", "encounters");
    const found = await reads.execute(j.db, input);
    const columns = Object.keys(found[0] ?? {});
    if (columns.length > 128 || columns.some((c) => c.length > 128)) stop("INVALID_CONTRACT", "columns");
    const rows = [];
    let total = 0;
    for (const entry of found.slice(0, input.limit)) {
      const row = columns.map((c) => scalar(entry[c]));
      total += Array.from(JSON.stringify(row)).length + 1;
      if (total > 400000) break;
      rows.push(row);
    }
    const reply = {
      name: input.name,
      head,
      encounterWatermark,
      columns,
      rows,
      counts: { rows: found.length },
      omitted: { rows: found.length - rows.length },
    };
    let display = measured(reply);
    while (display.characters > 400000 && rows.length) {
      rows.pop();
      reply.omitted.rows++;
      display = measured(reply);
    }
    if ((await this.profile.head(j.db)) !== head) stop("HEAD_MISMATCH", "knowledge");
    return display;
  }
  private async watermark() {
    const j = this.journal;
    const latest = await j.db.query(
      "select coalesce(max(seq),0)::text as n from ks_path.event where tenant=$1 and project=$2 and operation=any($3)",
      [...j.scope, discoveries],
    );
    return String(latest.rows[0]?.n);
  }
  async judge(raw: unknown, judge: Judge) {
    const input = Judgment.parse(raw);
    const validate = async () => this.requireSupport(input.verificationId, input.question);
    return this.journal.once(
      "evaluate.judge",
      input,
      async (id) => {
        const proof = await validate();
        const contributor = await this.journal.find(proof.span.capture);
        const checker = await this.journal.find(input.verificationId);
        if ([checker.actor, contributor.actor, this.journal.caller.id].includes(judge.id))
          stop("FORBIDDEN", "self_judge");
        const subject = input.verificationId;
        const first = (await this.journal.history(subject)).find(
          (e) =>
            e.operation === "evaluate.judge" && e.data.role === input.role && e.purpose === this.journal.caller.purpose,
        );
        if (first) {
          if (hash(first.data) !== hash(input)) stop("CONFLICT", "first_observation");
          return { subject, data: input, reply: first.response };
        }
        const producerFamily = key.parse(judge.producerFamily(contributor.actor));
        const family = key.parse(judge.family);
        const observation = z
          .strictObject({
            support: z.boolean(),
            attribution: z.boolean(),
            explanation: z.string().min(1).max(1000),
            costMicros: z.int().nonnegative(),
          })
          .parse(await judge.evaluate({ quote: proof.quote, proposition: input.proposition, role: input.role }));
        return {
          subject,
          data: input,
          reply: {
            judgmentId: id,
            judge: judge.id,
            revision: judge.revision,
            producerFamily,
            family,
            sameFamily: family === producerFamily,
            ...observation,
          },
        };
      },
      async () => {
        await validate();
      },
    );
  }

  async preflight(raw: unknown) {
    const input = Preflight.parse(raw);
    const j = this.journal;
    if (input.application !== j.caller.application) stop("SCOPE_DENIED", "application");
    const definitions = this.profile.reads;
    if (!definitions.length) stop("PREFLIGHT_NONE", "profile");
    if (
      definitions.length > 15 ||
      input.only?.some((name) => name !== "encounters" && !definitions.some((d) => d.name === name))
    )
      stop("INVALID_CONTRACT", "out_of_bounds");
    return j.once(
      "retrieve.preflight",
      input,
      async (packetId) => {
        const head = await this.profile.head(j.db);
        const encounterWatermark = await this.watermark();
        if (input.head && input.head !== head) stop("HEAD_MISMATCH", "knowledge");
        if (input.encounterWatermark && input.encounterWatermark !== encounterWatermark)
          stop("HEAD_MISMATCH", "encounters");
        const reads = [];
        const wanted = (name: string) => !input.only || input.only.includes(name);
        for (const def of definitions) {
          if (
            !wanted(def.name) ||
            (def.fields.length && !def.fields.some((field) => input.subject[field] !== undefined))
          )
            continue;
          const rows = await def.execute(j.db, input.subject);
          reads.push(packetRead(def.name, def.purpose, def.query, rows));
        }
        if (wanted("encounters") && input.subject.url) {
          const rows = await j.query(
            "and operation='inspect.capture_source' and data->>'url'=$3 and seq<=$4 and purpose=$5 order by seq desc",
            [input.subject.url, encounterWatermark, j.caller.purpose],
          );
          const accessible = rows.filter((r) => this.profile.files.allows(String(r.data.rights), j.caller.purpose));
          for (const row of accessible.slice(0, 50)) await this.capture(row.event_id);
          reads.push(
            packetRead(
              "encounters",
              "Prior captures authorized for this purpose",
              "ks.encounters",
              accessible.map((r) => ({
                capture: r.event_id,
                edition: r.data.edition,
                digest: r.data.ref,
                effectiveAt: r.data.effectiveAt,
                observedAt: r.data.observedAt,
                disposition: r.data.action,
              })),
            ),
          );
        }
        if ((await this.profile.head(j.db)) !== head) stop("HEAD_MISMATCH", "knowledge");
        const reply = { packetId, head, encounterWatermark, at: new Date().toISOString(), reads };
        return { subject: packetId, data: { input, head, encounterWatermark }, reply };
      },
      async (event) => {
        const reads = z
          .array(z.object({ name: z.string(), rows: z.array(z.array(z.unknown())) }))
          .parse(event.response.reads);
        for (const row of reads.find((r) => r.name === "encounters")?.rows ?? []) await this.capture(String(row[0]));
      },
    );
  }

  async record(operation: string, raw: unknown) {
    if (!discoveries.includes(operation)) stop("OPERATION_UNKNOWN", "encounter");
    const j = this.journal;
    return j.once(
      operation,
      raw,
      async (id) => {
        const reply = { encounterId: id };
        if (operation === "discover.search" || operation === "discover.import") {
          const data = SearchEncounter.parse(raw);
          return { subject: data.question, data, reply };
        }
        if (operation === "discover.select") {
          const data = SelectionEncounter.parse(raw);
          const search = await this.related(data.search, data.question);
          if (!["discover.search", "discover.import"].includes(search.operation)) stop("INVALID_CONTRACT", "search");
          const leads = SearchEncounter.parse(search.data).results;
          const indices = new Set(data.choices.map((item) => item.index));
          if (data.choices.length !== leads.length || leads.some((_, index) => !indices.has(index)))
            stop("INVALID_CONTRACT", "selection_coverage");
          return { subject: data.question, data, reply };
        }
        const request = CaptureEncounter.parse(raw);
        const decision = await this.related(request.selection, request.question, "discover.select");
        const choice = SelectionEncounter.parse(decision.data);
        const item = choice.choices.find((c) => c.index === request.index);
        if (!item || item.action === "reject") stop("SCOPE_DENIED", "rejected_lead");
        const search = SearchEncounter.parse((await this.related(choice.search, request.question)).data);
        const source = search.results[request.index];
        if (!source) stop("INVALID_CONTRACT", "search_rank");
        if (
          Date.parse(request.observedAt) < Date.parse(choice.observedAt) ||
          Date.parse(choice.observedAt) < Date.parse(search.observedAt)
        )
          stop("INVALID_CONTRACT", "clock");
        await this.profile.authorizeCapture(request, source.url);
        const bytes = await this.bytes(request.ref, request.rights);
        return {
          subject: request.question,
          data: { ...request, url: source.url, action: item.action, bytes: bytes.length },
          reply: { ...reply, digest: request.ref },
        };
      },
      async (stored) => {
        if (operation === "inspect.capture_source") await this.capture(stored.event_id);
      },
    );
  }

  private async related(id: string, question: string, operation?: string) {
    const event = await this.journal.find(id, operation);
    if (event.subject !== question || event.purpose !== this.journal.caller.purpose) stop("NOT_FOUND", "encounter");
    return event;
  }
  private async bytes(ref: string, rights: string) {
    const files = this.profile.files;
    if (!files.allows(rights, this.journal.caller.purpose)) stop("SCOPE_DENIED", "rights");
    const bytes = await files.get(sha.parse(ref));
    if (digestBytes(bytes) !== ref) stop("INPUT_LOST", "digest");
    return bytes;
  }
  async capture(id: string) {
    const event = await this.journal.find(id, "inspect.capture_source");
    if (event.purpose !== this.journal.caller.purpose) stop("SCOPE_DENIED", "purpose");
    const bytes = await this.bytes(String(event.data.ref), String(event.data.rights));
    return { event, bytes };
  }
  async span(input: z.infer<typeof Span>, question: string) {
    const { event, bytes } = await this.capture(input.capture);
    if (
      event.subject !== question ||
      event.data.ref !== input.digest ||
      input.end <= input.start ||
      input.end > bytes.length
    )
      stop("INVALID_CONTRACT", "span");
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(input.start, input.end));
    return { text, event, bytes };
  }
  async represent(raw: unknown) {
    const input = Representation.parse(raw);
    const validate = async () => {
      if (input.kind === "authored" && new Set(input.spans.map((s) => hash(s))).size < 2)
        stop("POSTCONDITION_FAILED", "summary_support");
      for (const span of input.spans) await this.span(span, input.question);
      if (digestBytes(await this.profile.files.get(input.ref)) !== input.ref) stop("INPUT_LOST", "representation");
    };
    return this.journal.once(
      "representation.record",
      input,
      async (id) => {
        await validate();
        return {
          subject: input.question,
          data: input,
          reply: { representationId: id, manifest: hash(input), digest: input.ref },
        };
      },
      validate,
    );
  }

  async verify(raw: unknown) {
    const input = CheckExact.parse(raw);
    const check = async () => {
      const { text, event, bytes } = await this.span(input.span, input.question);
      const buf = Buffer.from(bytes);
      const ok =
        text === input.quote &&
        buf.indexOf(input.quote) === input.span.start &&
        buf.lastIndexOf(input.quote) === input.span.start &&
        input.version === event.data.edition &&
        input.metrics.every((value) => text.split(/[^\p{L}\p{N}_.-]+/u).includes(value));
      return { ok, contrary: event.data.action === "contrary" };
    };
    return this.journal.once(
      "verify.exact",
      input,
      async (id) => {
        const result = await check();
        return {
          subject: input.question,
          data: input,
          reply: { verificationId: id, ...result, semanticEligibility: result.ok },
        };
      },
      async () => {
        await check();
      },
    );
  }

  async requireSupport(id: string, question: string) {
    const proof: StoredEvent = await this.related(id, question, "verify.exact");
    if (proof.response.ok !== true || proof.response.contrary !== false) stop("POSTCONDITION_FAILED", "exact_support");
    const input = CheckExact.parse(proof.data);
    await this.span(input.span, question);
    return input;
  }
}
