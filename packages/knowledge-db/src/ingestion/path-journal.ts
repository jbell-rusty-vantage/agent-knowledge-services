import { randomUUID } from "node:crypto";
import { digestCanonical, type JsonValue } from "@aiengineer/knowledge-operation-protocol";
import { z } from "zod";

export interface PathSql {
  query(text: string, args?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}
export type PathCaller = {
  id: string;
  kind: string;
  purpose: string;
  origin: { runId?: string; unitAddress?: string; attempt?: number; asserted: boolean };
  project: string;
  tenant: string;
  application: string;
  pin: string;
};
export const key = z.string().min(1).max(128);
export const sha = z.string().regex(/^sha256:[0-9a-f]{64}$/);
export const hash = (value: unknown) => digestCanonical(value as JsonValue);
// The standalone executor bundles its own copy. Installed adapters may import this
// module from another package, so constructor equality alone loses typed refusals.
const pathErrorBrand = Symbol.for("@aiengineer/knowledge-db/path-error/v1");
export class PathError extends Error {
  static is(value: unknown): value is PathError {
    return value instanceof Error && Object.getOwnPropertyDescriptor(value, pathErrorBrand)?.value === true;
  }
  constructor(
    readonly code: string,
    readonly reason: string,
    readonly why?: string,
  ) {
    super(`${code} ${reason}`);
    Object.defineProperty(this, pathErrorBrand, { value: true });
  }
}
export function stop(code: string, reason: string): never {
  throw new PathError(code, reason);
}

export function measured<T extends object>(value: T) {
  const result = { ...value, characters: 0 };
  for (let pass = 0; pass < 6; pass++) {
    const count = Array.from(JSON.stringify(result)).length;
    if (result.characters === count) return result;
    result.characters = count;
  }
  return stop("INVALID_CONTRACT", "reply_size");
}

export const Stored = z.object({
  seq: z.coerce.number().int().positive().safe(),
  event_id: z.uuid(),
  operation: z.string(),
  subject: z.string(),
  actor: z.string(),
  pin: sha,
  purpose: z.string(),
  fingerprint: sha,
  data: z.record(z.string(), z.unknown()),
  response: z.record(z.string(), z.unknown()),
});
export type StoredEvent = z.infer<typeof Stored>;

/** Short-lived unit of work over a single, already-authorized transaction. */
export class PathJournal {
  constructor(
    readonly db: PathSql,
    readonly caller: PathCaller,
    readonly requestId: string,
  ) {}
  get scope() {
    return [this.caller.tenant, this.caller.project];
  }
  async lock() {
    await this.db.query("select pg_advisory_xact_lock(hashtextextended($1,0))", [hash(this.scope)]);
  }
  async query(suffix: string, args: unknown[] = []): Promise<StoredEvent[]> {
    const result = await this.db.query(`select * from ks_path.event where tenant=$1 and project=$2 ${suffix}`, [
      ...this.scope,
      ...args,
    ]);
    return result.rows.map((r) => Stored.parse(r));
  }
  async find(id: string, operation?: string) {
    const [event] = await this.query("and event_id=$3", [z.uuid().parse(id)]);
    if (!event || (operation && event.operation !== operation)) stop("NOT_FOUND", "event");
    return event;
  }
  async history(subject: string) {
    return this.query("and subject=$3 order by seq", [subject]);
  }
  async once(
    operation: string,
    input: unknown,
    run: (id: string) => Promise<{ subject: string; data: object; reply: object }>,
    replay?: (event: StoredEvent) => void | Promise<void>,
  ) {
    const caller = this.caller;
    const fingerprint = hash({ operation, input, caller });
    const [prior] = await this.query("and actor=$3 and request_id=$4", [caller.id, key.parse(this.requestId)]);
    if (prior) {
      if (prior.fingerprint !== fingerprint) stop("CONFLICT", "idempotency");
      await replay?.(prior);
      return prior.response;
    }
    const id = randomUUID();
    const { subject, data, reply } = await run(id);
    const response = measured(reply);
    await this.db.query(
      `insert into ks_path.event
      (tenant,project,actor,request_id,event_id,operation,subject,fingerprint,purpose,origin,pin,data,response)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [
        ...this.scope,
        caller.id,
        this.requestId,
        id,
        operation,
        subject,
        fingerprint,
        caller.purpose,
        JSON.stringify({ kind: caller.kind, ...caller.origin }),
        caller.pin,
        JSON.stringify(data),
        JSON.stringify(response),
      ],
    );
    return response;
  }
}
