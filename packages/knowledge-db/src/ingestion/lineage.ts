/** Exact-use index over a project journal. The adapter validates each native bundle and
 * supplies the enumerated uses after independent census. This index never admits a claim. */
import { digestBytes } from "@aiengineer/knowledge-operation-protocol";
import { z } from "zod";
import { hash, key, sha, stop, type PathJournal, type StoredEvent } from "./path-journal.js";

const source = z
  .strictObject({
    fragment: key,
    fragmentDigest: sha,
    capture: sha,
    start: z.int().nonnegative(),
    end: z.int().positive(),
    quoteDigest: sha,
    relation: z.enum(["support", "contrary"]),
    rights: key,
    effective: z.iso.date(),
    known: z.iso.date(),
  })
  .refine((s) => s.end > s.start && s.end - s.start <= 65536);
const use = z
  .strictObject({
    id: key,
    anchor: sha,
    assertion: key,
    assertionDigest: sha,
    support: sha,
    judgment: sha,
    sources: z.array(source).min(1).max(64),
  })
  .refine((v) => v.sources.some((s) => s.relation === "support"));
const revision = z.strictObject({
  id: key,
  kind: z.enum(["report", "lesson"]),
  manifest: sha,
  selection: sha,
  body: sha,
  dependsOn: z.array(key).max(64),
  uses: z.array(use).min(1).max(512),
});
export type IndexedUse = z.infer<typeof use>;
export type SourceTrace = z.infer<typeof source>;
export type IndexedRevision = z.infer<typeof revision>;
const registration = "lineage.index";
const correction = "lineage.correct";
export interface LineageAccess {
  // All checks derive from active authority in the host, never the supplied envelope.
  permits(action: "record" | "correct" | "read" | "history", ref: string): boolean;
  verify(value: IndexedRevision): Promise<boolean>;
  acceptsReplacement(fragment: string, replacement: IndexedRevision): Promise<boolean>;
  bytes(source: SourceTrace): Promise<Uint8Array>;
}

export class Lineage {
  constructor(
    private readonly j: PathJournal,
    private readonly access: LineageAccess,
  ) {}
  private authorize(action: Parameters<LineageAccess["permits"]>[0], ref: string) {
    if (!this.access.permits(action, ref)) stop("SCOPE_DENIED", "lineage");
  }
  private check(row: StoredEvent) {
    if (row.pin !== this.j.caller.pin || row.purpose !== this.j.caller.purpose) stop("SCOPE_DENIED", "lineage_profile");
    const entry = revision.parse(row.data);
    if (entry.id !== row.subject || hash(entry) !== row.response.digest) stop("INCOMPLETE_EVIDENCE", "index");
    return entry;
  }
  private async lookup(id: string) {
    this.authorize("read", id);
    const found = (await this.j.history(id)).filter((e) => e.operation === registration);
    if (found.length !== 1) stop("NOT_FOUND", "revision");
    return this.check(found[0]!);
  }
  private async trace(s: SourceTrace) {
    const bytes = await this.access.bytes(s);
    if (
      digestBytes(bytes) !== s.capture ||
      s.end > bytes.byteLength ||
      digestBytes(bytes.subarray(s.start, s.end)) !== s.quoteDigest
    )
      stop("INCOMPLETE_EVIDENCE", "partner");
    return bytes;
  }
  private async held(id: string) {
    const rows = await this.j.query("and operation=$3 and data->'affected' ? $4 limit 1", [correction, id]);
    return rows.length !== 0;
  }
  private async authorizeTree(root: IndexedRevision, history: boolean) {
    const queue = [root],
      seen = new Set<string>();
    for (const entry of queue) {
      if (seen.has(entry.id)) continue;
      seen.add(entry.id);
      if (seen.size > 512) stop("INVALID_CONTRACT", "dependency_limit");
      if (history) this.authorize("history", entry.id);
      else if (await this.held(entry.id)) stop("INCOMPLETE_EVIDENCE", "correction");
      for (const link of entry.uses) for (const span of link.sources) await this.trace(span);
      for (const id of entry.dependsOn) if (!seen.has(id)) queue.push(await this.lookup(id));
    }
    for (const id of seen) {
      this.authorize("read", id);
      if (history) this.authorize("history", id);
    }
  }
  async record(input: IndexedRevision) {
    const entry = revision.parse(input);
    this.authorize("record", entry.id);
    if (
      new Set(entry.uses.map((v) => v.id)).size !== entry.uses.length ||
      entry.dependsOn.includes(entry.id) ||
      new Set(entry.dependsOn).size !== entry.dependsOn.length
    )
      stop("INVALID_CONTRACT", "duplicate");
    await this.j.lock();
    if (!(await this.access.verify(structuredClone(entry)))) stop("INCOMPLETE_EVIDENCE", "verification");
    await this.authorizeTree(entry, false);
    const blocked = await this.j.query("and operation=$3 and subject=any($4::text[]) limit 1", [
      correction,
      entry.uses.flatMap((u) => u.sources.map((s) => s.fragmentDigest)),
    ]);
    if (blocked.length) stop("INCOMPLETE_EVIDENCE", "superseded");
    this.authorize("record", entry.id);
    return this.j.once(registration, entry, async (id) => {
      if ((await this.j.history(entry.id)).some((e) => e.operation === registration))
        stop("CONFLICT", "immutable_revision");
      return {
        subject: entry.id,
        data: entry,
        reply: { id, digest: hash(entry), status: "restricted", uses: entry.uses.length },
      };
    });
  }
  async read(id: string, historical = false) {
    await this.j.lock();
    const entry = await this.lookup(id);
    await this.authorizeTree(entry, historical);
    return { entry, held: await this.held(id) };
  }
  async open(id: string, occurrence: string, fragmentDigest: string, historical = false) {
    const { entry, held } = await this.read(id, historical);
    const link = entry.uses.find((u) => u.id === occurrence);
    const span = link?.sources.find((s) => s.fragmentDigest === fragmentDigest);
    if (!span) stop("NOT_FOUND", "use");
    const bytes = await this.trace(span);
    this.authorize("read", id);
    return { span, bytes, held };
  }
  async affected(fragmentDigest: string) {
    sha.parse(fragmentDigest);
    await this.j.lock();
    this.authorize("read", fragmentDigest);
    const rows = await this.j.query("and operation=$3 order by seq limit 4097", [registration]);
    if (rows.length > 4096) stop("INVALID_CONTRACT", "index_limit");
    // Every dependency must predate its consumer, so one ordered pass is sufficient.
    const affected = new Set<string>();
    for (const row of rows) {
      const e = this.check(row);
      if (
        e.dependsOn.some((id) => affected.has(id)) ||
        e.uses.some((u) => u.sources.some((s) => s.fragmentDigest === fragmentDigest))
      ) {
        this.authorize("read", e.id);
        affected.add(e.id);
      }
    }
    return [...affected];
  }
  async correct(fragmentDigest: string, replacement: string) {
    await this.j.lock();
    this.authorize("correct", fragmentDigest);
    const next = await this.read(replacement);
    if (next.entry.uses.some((u) => u.sources.some((s) => s.fragmentDigest === fragmentDigest)))
      stop("INVALID_CONTRACT", "same_premise");
    if (!(await this.access.acceptsReplacement(fragmentDigest, structuredClone(next.entry))))
      stop("INCOMPLETE_EVIDENCE", "unrelated_premise");
    const input = { fragmentDigest, replacement, digest: hash(next.entry) };
    const affected = await this.affected(fragmentDigest);
    if (!affected.length || affected.includes(replacement)) stop("INVALID_CONTRACT", "correction_target");
    this.authorize("correct", fragmentDigest);
    return this.j.once(correction, input, async (id) => {
      if ((await this.j.history(fragmentDigest)).some((e) => e.operation === correction))
        stop("CONFLICT", "already_corrected");
      return { subject: fragmentDigest, data: { ...input, affected }, reply: { id, affected, disposition: "recheck" } };
    });
  }
}
