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
  // Final synchronous source check must use current grants, including rights
  // on captures other than the requested one. bytes also enforces custody.
  permitsSource(source: SourceTrace): boolean;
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
    const [row] = found;
    if (!row || found.length !== 1) stop("NOT_FOUND", "revision");
    return this.check(row);
  }
  private authorizeSource(span: SourceTrace) {
    if (!this.access.permitsSource(structuredClone(span))) stop("SCOPE_DENIED", "source");
  }
  private async trace(s: SourceTrace) {
    this.authorizeSource(s);
    const bytes = await this.access.bytes(structuredClone(s));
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
  private async authorizeTree(root: IndexedRevision, history: boolean, selected?: SourceTrace) {
    let snapshot: Uint8Array | undefined;
    const checked: IndexedRevision[] = [];
    const queue = [root],
      seen = new Set<string>();
    for (const entry of queue) {
      if (seen.has(entry.id)) continue;
      seen.add(entry.id);
      if (seen.size > 512) stop("INVALID_CONTRACT", "dependency_limit");
      if (history) this.authorize("history", entry.id);
      else if (await this.held(entry.id)) stop("INCOMPLETE_EVIDENCE", "correction");
      checked.push(entry);
      for (const link of entry.uses) {
        for (const span of link.sources) {
          const bytes = await this.trace(span);
          if (selected === span) snapshot = Uint8Array.from(bytes);
        }
      }
      for (const id of entry.dependsOn) if (!seen.has(id)) queue.push(await this.lookup(id));
    }
    // No further asynchronous reads between rechecking this set and delivery.
    const recheck = () => {
      for (const entry of checked) {
        this.authorize("read", entry.id);
        if (history) this.authorize("history", entry.id);
        for (const link of entry.uses) for (const span of link.sources) this.authorizeSource(span);
      }
    };
    return { recheck, snapshot };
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
    const { recheck } = await this.authorizeTree(entry, false);
    const blocked = await this.j.query("and operation=$3 and subject=any($4::text[]) limit 1", [
      correction,
      entry.uses.flatMap((u) => u.sources.map((s) => s.fragmentDigest)),
    ]);
    if (blocked.length) stop("INCOMPLETE_EVIDENCE", "superseded");
    const confirm = () => {
      this.authorize("record", entry.id);
      recheck();
    };
    confirm();
    const reply = await this.j.once(
      registration,
      entry,
      async (id) => {
        if ((await this.j.history(entry.id)).some((e) => e.operation === registration))
          stop("CONFLICT", "immutable_revision");
        confirm();
        return {
          subject: entry.id,
          data: entry,
          reply: { id, digest: hash(entry), status: "restricted", uses: entry.uses.length },
        };
      },
      confirm,
    );
    confirm();
    return reply;
  }
  private async resolve(id: string, historical: boolean) {
    await this.j.lock();
    const entry = await this.lookup(id);
    const held = historical && (await this.held(id));
    const { recheck } = await this.authorizeTree(entry, historical);
    return { entry, held, recheck };
  }
  async read(id: string, historical = false) {
    const { entry, held, recheck } = await this.resolve(id, historical);
    recheck();
    return { entry, held };
  }
  async open(id: string, occurrence: string, fragmentDigest: string, historical = false) {
    await this.j.lock();
    const entry = await this.lookup(id);
    const link = entry.uses.find((u) => u.id === occurrence);
    const matches = link?.sources.filter((s) => s.fragmentDigest === fragmentDigest) ?? [];
    const held = historical && (await this.held(id));
    const [span] = matches;
    const { snapshot, recheck } = await this.authorizeTree(entry, historical, span);
    recheck();
    if (!span || !snapshot) stop("NOT_FOUND", "use");
    if (matches.length !== 1) stop("INCOMPLETE_EVIDENCE", "ambiguous_source");
    return { span, bytes: snapshot, held };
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
    this.authorize("read", fragmentDigest);
    return [...affected];
  }
  async correct(fragmentDigest: string, replacement: string) {
    await this.j.lock();
    this.authorize("correct", fragmentDigest);
    const next = await this.resolve(replacement, false);
    next.recheck();
    if (next.entry.uses.some((u) => u.sources.some((s) => s.fragmentDigest === fragmentDigest)))
      stop("INVALID_CONTRACT", "same_premise");
    if (!(await this.access.acceptsReplacement(fragmentDigest, structuredClone(next.entry))))
      stop("INCOMPLETE_EVIDENCE", "unrelated_premise");
    const input = { fragmentDigest, replacement, digest: hash(next.entry) };
    const affected = await this.affected(fragmentDigest);
    if (!affected.length || affected.includes(replacement)) stop("INVALID_CONTRACT", "correction_target");
    const confirm = () => {
      this.authorize("correct", fragmentDigest);
      this.authorize("read", fragmentDigest);
      for (const id of affected) this.authorize("read", id);
      next.recheck();
    };
    confirm();
    const reply = await this.j.once(
      correction,
      input,
      async (id) => {
        if ((await this.j.history(fragmentDigest)).some((e) => e.operation === correction))
          stop("CONFLICT", "already_corrected");
        confirm();
        return {
          subject: fragmentDigest,
          data: { ...input, affected },
          reply: { id, affected, disposition: "recheck" },
        };
      },
      confirm,
    );
    confirm();
    return reply;
  }
}
