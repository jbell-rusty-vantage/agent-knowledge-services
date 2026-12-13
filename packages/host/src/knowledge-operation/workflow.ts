import { sign, type KeyObject } from "node:crypto";
import { z } from "zod";
import {
  WorkflowCatalog,
  WorkflowInput,
  WorkflowFile,
  type WorkflowOffer,
  type WorkflowClaims,
  digestBytes,
} from "@aiengineer/knowledge-operation-protocol";
import {
  PathJournal,
  PathError,
  key,
  sha,
  hash,
  stop,
  dispatchPath,
  pathRoutes,
  type PathRuntime,
  type PathCaller,
  type PathOperation,
  type StoredEvent,
} from "@aiengineer/knowledge-db/path";
import { CredentialRefusal, type KnowledgeCredentialVerifier } from "./auth.js";
import type { CredentialUseStore } from "./ports.js";

const inputs = z
  .array(WorkflowInput)
  .max(32)
  .refine((rows) => new Set(rows.map((r) => r.binding)).size === rows.length);
const seal = z.strictObject({ packetId: z.uuid(), head: key, watermark: key, digest: sha });
const prepare = z.strictObject({ inputs, previous: seal.optional() });
const execution = z.strictObject({
  snapshot: seal,
  params: WorkflowInput.shape.params,
  inputs: z.array(z.strictObject({ name: key, hash: sha, revision: key.nullable() })).max(32),
  placement: z.enum(["tool", "stage"]),
});
const handle = z.strictObject({ operationId: z.uuid() });
const fileRequest = z.strictObject({ file: WorkflowFile });
const result = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("completed"), file: WorkflowFile, level: key }),
  z.strictObject({ state: z.literal("abstained"), reason: key }),
  z.strictObject({ state: z.literal("refused"), reason: key }),
]);
const resolved = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("held"), file: WorkflowFile, revision: key }),
  z.strictObject({ state: z.literal("abstained"), reason: key }),
  z.strictObject({ state: z.literal("missing"), reason: key }),
]);
export type Snapshot = { head: string; watermark: string; items: Record<string, z.infer<typeof resolved>> };
type Invocation = z.infer<typeof execution>;
type Outcome = z.infer<typeof result>;
type WorkIdentity = Pick<
  WorkflowClaims,
  | "sub"
  | "principal"
  | "project"
  | "tenant"
  | "application"
  | "binding"
  | "profile"
  | "catalog"
  | "purpose"
  | "address"
  | "plan"
  | "route"
  | "revision"
  | "operation"
> & { run: string; attempt: number; generation: number };
export interface WorkflowAccess {
  readonly payer: string;
  readonly operations: readonly string[];
  readonly placements: readonly string[];
  readonly actions: readonly string[];
  readonly scope: string;
  readonly routes: readonly string[];
  active(): boolean;
}
export interface WorkflowWake {
  schema: "ks.wake.v1";
  tenant: string;
  application: string;
  binding: string;
  installation: string;
  project: string;
  run: string;
  address: string;
  attempt: number;
  request: string;
  operation: string;
  event: string;
}
/** Sign a hint with a dedicated installation key. The consumer must still recover
 * the durable disposition through the authenticated status route. */
export function signWorkflowWake(
  message: WorkflowWake,
  signer: { key: KeyObject; kid: string; issuer: string; audience: string },
) {
  if (signer.key.asymmetricKeyType !== "ed25519" || signer.key.type !== "private") throw Error("WAKE_SIGNER");
  const encode = (obj: object) => Buffer.from(JSON.stringify(obj)).toString("base64url");
  const header = encode({ alg: "EdDSA", typ: "ks-wake+jwt", kid: signer.kid });
  const payload = encode({
    ...message,
    issuer: signer.issuer,
    audience: signer.audience,
    issued: Math.floor(Date.now() / 1000),
  });
  const data = `${header}.${payload}`;
  return `${data}.${sign(null, Buffer.from(data), signer.key).toString("base64url")}`;
}
export interface WorkflowProfile {
  // An installed transport only. No caller-supplied address. Timeout reconciliation is authoritative.
  readonly wake?: (message: WorkflowWake) => Promise<void>;
  readonly catalog: WorkflowCatalog;
  readonly runtime: PathRuntime;
  readonly verifier: KnowledgeCredentialVerifier;
  readonly credentials: CredentialUseStore;
  readonly grant: (identity: WorkIdentity) => WorkflowAccess | undefined;
  readonly snapshot: (j: PathJournal, items: WorkflowInput[]) => Promise<Snapshot>;
  readonly compute: (
    j: PathJournal,
    offer: WorkflowOffer,
    input: Invocation,
    snapshot: Snapshot,
    logicalKey: string,
  ) => Promise<Outcome>;
  readonly files: {
    put(identity: WorkIdentity, file: WorkflowFile, bytes: Uint8Array): Promise<void>;
    get(identity: WorkIdentity, file: WorkflowFile): Promise<Uint8Array>;
  };
  readonly chargeMicros: (route: string) => number;
}
function identityOf(c: WorkflowClaims): WorkIdentity {
  const {
    sub,
    principal,
    project,
    tenant,
    application,
    binding,
    profile,
    catalog,
    purpose,
    address,
    plan,
    route,
    revision,
    operation,
  } = c;
  const mission = c.origin.mission;
  if (!mission) stop("SCOPE_DENIED", "origin");
  return {
    sub,
    principal,
    project,
    tenant,
    application,
    binding,
    profile,
    catalog,
    purpose,
    address,
    plan,
    route,
    revision,
    operation,
    run: mission.runId,
    attempt: mission.operationAttempt,
    generation: mission.executionGeneration,
  };
}
function checkParams(offer: WorkflowOffer, params: Invocation["params"]) {
  if (hash(Object.keys(offer.params).sort()) !== hash(Object.keys(params).sort())) stop("INVALID_CONTRACT", "params");
  for (const [name, type] of Object.entries(offer.params)) {
    const value = params[name];
    if (type === "path") WorkflowFile.shape.path.parse(value);
    else if (type === "integer" ? !Number.isSafeInteger(value) : typeof value !== type)
      stop("INVALID_CONTRACT", "params");
  }
}
function bytesMatch(file: WorkflowFile, bytes: Uint8Array) {
  if (file.terms === "display_only" || file.bytes !== bytes.length || file.digest !== digestBytes(bytes))
    stop("INPUT_LOST", "custody");
}
function context(i: WorkIdentity): PathCaller {
  return {
    tenant: i.tenant,
    application: i.application,
    project: i.project,
    pin: i.profile,
    purpose: i.purpose,
    id: i.principal,
    kind: "service",
    origin: { asserted: true, runId: i.run, unitAddress: i.address, attempt: i.attempt },
  };
}
function requireAccess(access: WorkflowAccess | undefined, i: WorkIdentity): WorkflowAccess {
  if (!access?.active() || !access.routes.includes(i.route) || !access.operations.includes(i.operation))
    stop("SCOPE_DENIED", "workflow_grant");
  return access;
}
function assertActive(access: WorkflowAccess) {
  if (!access.active()) stop("SCOPE_DENIED", "revoked");
}
function visible(i: WorkIdentity, g: WorkflowAccess) {
  return hash({
    tenant: i.tenant,
    application: i.application,
    binding: i.binding,
    project: i.project,
    principal: i.principal,
    profile: i.profile,
    catalog: i.catalog,
    purpose: i.purpose,
    scope: g.scope,
    payer: g.payer,
    route: i.route,
  });
}
function checkSnapshot(snapshot: Snapshot, items: WorkflowInput[]) {
  key.parse(snapshot.head);
  key.parse(snapshot.watermark);
  if (hash(Object.keys(snapshot.items).sort()) !== hash(items.map((item) => item.binding).sort()))
    stop("INVALID_CONTRACT", "inventory");
  for (const item of items) {
    const value = resolved.parse(snapshot.items[item.binding]);
    if (value.state === "held" && value.file.terms !== "project") stop("SCOPE_DENIED", "retention");
    if (item.required && value.state === "missing") stop("KNOWLEDGE_REQUIRED", "missing");
  }
  return snapshot;
}
export class WorkflowService {
  readonly catalog: WorkflowCatalog;
  readonly pin: string;
  constructor(readonly profile: WorkflowProfile) {
    this.catalog = WorkflowCatalog.parse(profile.catalog);
    this.pin = hash(this.catalog);
    const runtime = profile.runtime;
    if (
      this.catalog.application !== runtime.application ||
      this.catalog.installation !== runtime.installationId ||
      this.catalog.profile !== runtime.pin
    )
      stop("SCOPE_DENIED", "workflow_catalog");
  }
  private async authenticate(token: string, body: unknown) {
    const p = this.profile;
    const c = await p.verifier.verifyWorkflow(token);
    const mission = c.origin.mission;
    const i = identityOf(c);
    if (
      !mission ||
      mission.missionId !== mission.runId ||
      mission.operationId !== hash(c.address) ||
      mission.lane !== "knowledge" ||
      c.tenant !== p.runtime.tenant ||
      c.application !== this.catalog.application ||
      c.binding !== this.catalog.binding ||
      c.origin.installationId !== this.catalog.installation ||
      c.profile !== this.catalog.profile ||
      c.catalog !== this.pin ||
      hash(body) !== c.requestHash
    )
      stop("SCOPE_DENIED", "workflow_scope");
    const g = requireAccess(p.grant(i), i);
    if (!g.actions.includes(c.action)) stop("SCOPE_DENIED", "action");
    const outcome = await p.credentials.consume(
      { tenant: c.tenant, application: c.application, binding: c.binding, origin: c.origin, grants: g.actions },
      {
        issuer: c.iss,
        jti: c.jti,
        dispatchId: c.dispatchId,
        expiresAt: new Date((c.exp + p.verifier.skewSeconds) * 1000),
        now: new Date(p.verifier.now() * 1000),
      },
    );
    if (outcome !== "consumed") throw new CredentialRefusal(outcome);
    assertActive(g);
    return { c, i, g };
  }
  private offer(id: string, placement: string, route: string, g: WorkflowAccess) {
    const item = this.catalog.offers.find((o) => o.id === id);
    if (
      !item ||
      !g.operations.includes(id) ||
      !g.placements.includes(placement) ||
      !item.placements.some((p) => p === placement)
    )
      stop("SCOPE_DENIED", "offer");
    if (!item.routes.includes(route)) stop("ROUTE_UNAVAILABLE", "route");
    return item;
  }
  private async transaction<T>(
    i: WorkIdentity,
    g: WorkflowAccess,
    request: string,
    work: (j: PathJournal) => Promise<T>,
  ) {
    const runtime = this.profile.runtime;
    const value = await runtime.transaction(async (sql) => {
      await sql.query("set local role ks_path_writer");
      await sql.query("select set_config('ks.project',$1,true)", [i.project]);
      const j = new PathJournal(sql, context(i), request);
      await j.lock();
      const checked = await sql.query(
        "select 1 from ks_path.installation where version='1.2.0' and installation_id=$1 and digest=$2",
        [runtime.installationId, runtime.componentDigest],
      );
      if (!checked.rows.length) stop("SCOPE_DENIED", "installation");
      assertActive(g);
      const result = await work(j);
      assertActive(g);
      return result;
    });
    assertActive(g);
    return value;
  }
  async request(authorization: string | undefined, body: () => Promise<Uint8Array>) {
    return workflowRequest(this, authorization, body);
  }
  async invoke(token: string, body: unknown) {
    const { c, i, g } = await this.authenticate(token, body);
    const p = this.profile;
    if (hash(this.catalog) !== this.pin) stop("SCOPE_DENIED", "catalog_drift");
    if (c.action === "describe") {
      z.strictObject({}).parse(body);
      return {
        pin: this.pin,
        offers: this.catalog.offers.filter((o) => g.operations.includes(o.id) && o.routes.includes(i.route)),
      };
    }
    if (c.action === "path") {
      if (!Object.hasOwn(pathRoutes, c.operation) || c.operation === "ingest.approve" || c.operation === "ingest.apply")
        stop("SCOPE_DENIED", "placement");
      const operation = c.operation as PathOperation;
      if (
        operation === "ingest.submit" &&
        (!i.revision ||
          z.object({ serves: z.object({ outputRevision: key }) }).parse(body).serves.outputRevision !== i.revision)
      )
        stop("SCOPE_DENIED", "revision");
      return dispatchPath(
        p.runtime,
        { caller: context(i), operations: [operation], actions: g.actions, active: () => g.active() },
        operation,
        body,
        c.logicalKey,
      );
    }
    if (c.action === "upload") {
      const { file, content } = fileRequest.extend({ content: z.string().max(1340000) }).parse(body);
      const bytes = Buffer.from(content, "base64");
      if (bytes.toString("base64") !== content) stop("INVALID_CONTRACT", "encoding");
      bytesMatch(file, bytes);
      await p.files.put(i, file, bytes);
      assertActive(g);
      return { file };
    }
    if (c.action === "download") {
      const { file } = fileRequest.parse(body);
      const bytes = await p.files.get(i, file);
      bytesMatch(file, bytes);
      assertActive(g);
      return { file, content: Buffer.from(bytes).toString("base64") };
    }
    return this.transaction(i, g, c.logicalKey, async (j) => {
      if (c.action === "prepare") {
        const { inputs, previous } = prepare.parse(body);
        for (const input of inputs) {
          const offer = this.offer(input.offer, "input", i.route, g);
          checkParams(offer, input.params);
        }
        return j.once(
          "workflow.prepare",
          previous ? { i, inputs, previous } : { i, inputs },
          async (packetId) => {
            if (previous) {
              const prior = await j.find(previous.packetId, "workflow.prepare");
              const original = z.object({ attempt: z.int(), generation: z.int() }).parse(prior.data.i);
              const snapshot = await this.packet(j, prior, i, g);
              if (
                original.attempt >= i.attempt ||
                original.generation !== i.generation ||
                hash(inputs) !== hash(prior.data.inputs) ||
                snapshot.head !== previous.head ||
                snapshot.watermark !== previous.watermark ||
                hash(snapshot) !== previous.digest
              )
                stop("HEAD_MISMATCH", "prior_packet");
              return {
                subject: previous.packetId,
                data: { i, inputs, scope: visible(i, g), previous },
                reply: prior.response,
              };
            }
            const snapshot = checkSnapshot(await p.snapshot(j, inputs), inputs);
            for (const item of Object.values(snapshot.items))
              if (item.state === "held") bytesMatch(item.file, await this.profile.files.get(i, item.file));
            const digest = hash(snapshot);
            return {
              subject: packetId,
              data: { i, inputs, scope: visible(i, g) },
              reply: { packetId, ...snapshot, digest },
            };
          },
          async (e) => {
            await this.packet(j, e, i, g);
          },
        );
      }
      if (c.action === "submit" || c.action === "read") return this.submit(j, i, g, execution.parse(body), c.action);
      // Fence a delayed dispatch even when cancellation wins the race with submit.
      let operationId: string;
      if (c.action === "cancel" && z.strictObject({ byKey: z.literal(true) }).safeParse(body).success) {
        const [held] = await j.query("and actor=$3 and request_id=$4", [i.principal, c.logicalKey]);
        if (!held || held.operation === "workflow.fence")
          return j.once("workflow.fence", { i }, async (id) => ({
            subject: id,
            data: {},
            reply: { state: "cancelled" },
          }));
        operationId = held.event_id;
      } else ({ operationId } = handle.parse(body));
      const original = await j.find(operationId, "workflow.submit");
      if (
        original.data.scope !== visible(i, g) ||
        original.data.offer !== i.operation ||
        original.data.logicalKey !== c.logicalKey
      )
        stop("NOT_FOUND", "operation");
      const events = await j.history(operationId);
      const terminal = events.find((e) => e.operation === "workflow.finish" || e.operation === "workflow.cancel");
      if (hash(original.data.identity) !== hash(i)) stop("SCOPE_DENIED", "consumer");
      if (c.action === "usage") return { usage: terminal?.data.usage ?? null, settled: Boolean(terminal) };
      if (terminal) {
        if (terminal.response.state === "completed" && c.action === "status") {
          const file = WorkflowFile.parse(terminal.response.file);
          bytesMatch(file, await p.files.get(i, file));
        }
        return terminal.response;
      }
      if (c.action === "cancel")
        return new PathJournal(j.db, j.caller, hash(["cancel", operationId])).once(
          "workflow.cancel",
          { operationId },
          async () => ({
            subject: operationId,
            data: {},
            reply: { state: "cancelled", operationId },
          }),
        );
      if (c.action !== "status") stop("FORBIDDEN", "action");
      return original.response;
    });
  }
  private async packet(_j: PathJournal, record: StoredEvent, i: WorkIdentity, g: WorkflowAccess): Promise<Snapshot> {
    if (record.operation !== "workflow.prepare" || record.data.scope !== visible(i, g)) stop("SCOPE_DENIED", "packet");
    const { run, address, plan } = z.object({ run: key, address: z.string(), plan: sha }).parse(record.data.i);
    if (run !== i.run || address !== i.address || plan !== i.plan) stop("SCOPE_DENIED", "plan");
    const { head, watermark, items } = record.response;
    const snap = {
      head: key.parse(head),
      watermark: key.parse(watermark),
      items: z.record(key, resolved).parse(items),
    };
    if (record.response.digest !== hash(snap)) stop("INPUT_LOST", "packet");
    for (const item of Object.values(snap.items))
      if (item.state === "held") bytesMatch(item.file, await this.profile.files.get(i, item.file));
    return snap;
  }
  private async submit(
    j: PathJournal,
    i: WorkIdentity,
    g: WorkflowAccess,
    request: Invocation,
    action: "submit" | "read",
  ) {
    const offer = this.offer(i.operation, request.placement, i.route, g);
    if ((action === "read" && offer.kind !== "read") || (offer.kind === "propose" && !i.revision))
      stop("SCOPE_DENIED", "operation_class");
    checkParams(offer, request.params);
    const receipt = await j.find(request.snapshot.packetId, "workflow.prepare");
    const snapshot = await this.packet(j, receipt, i, g);
    if (
      snapshot.head !== request.snapshot.head ||
      snapshot.watermark !== request.snapshot.watermark ||
      hash(snapshot) !== request.snapshot.digest
    )
      stop("HEAD_MISMATCH", "packet");
    const names = new Set(request.inputs.map((input) => input.name));
    if (names.size !== request.inputs.length) stop("INVALID_CONTRACT", "bindings");
    for (const [name, item] of Object.entries(snapshot.items)) {
      if (item.state === "missing") continue;
      const link = request.inputs.find((entry) => entry.name === name);
      if (!link || (item.state === "held" && (link.hash !== item.file.digest || link.revision !== item.revision)))
        stop("INPUT_LOST", "source");
    }
    const scope = visible(i, g);
    const semantic = hash({
      scope,
      offer,
      snapshot: hash(snapshot),
      params: request.params,
      inputs: [...request.inputs].sort((a, b) => (a.name < b.name ? -1 : 1)),
      producer: offer.kind === "propose" ? i : null,
    });
    return j.once("workflow.submit", { i, request }, async (operationId) => ({
      subject: operationId,
      data: { scope, offer: offer.id, identity: i, request, semantic, logicalKey: j.requestId },
      reply: { state: "pending", operationId, semantic, contract: offer.contract },
    }));
  }

  /** One durable job per invocation. The supplier must accept its stable semantic key.
   * Database-backed work is atomic; a remote supplier recovers the same key after a crash. */
  async workOne(worker: PathCaller, active: () => boolean) {
    const p = this.profile;
    if (
      worker.tenant !== p.runtime.tenant ||
      worker.application !== p.runtime.application ||
      worker.pin !== p.runtime.pin ||
      !active()
    )
      stop("SCOPE_DENIED", "worker");
    const notice = await p.runtime.transaction(async (db) => {
      await db.query("set local role ks_path_writer");
      await db.query("select set_config('ks.project',$1,true)", [worker.project]);
      const queue = new PathJournal(db, worker, "queue");
      await queue.lock();
      const [job] = await queue.query(`and operation='workflow.submit' and not exists(
     select 1 from ks_path.event terminal where terminal.tenant=$1 and terminal.project=$2
     and terminal.subject=event.subject and terminal.operation in ('workflow.cancel','workflow.finish'))
     order by seq limit 1`);
      if (!job) return false;
      if (
        !(
          await db.query(
            "select 1 from ks_path.installation where installation_id=$1 and digest=$2 and version='1.2.0'",
            [p.runtime.installationId, p.runtime.componentDigest],
          )
        ).rows.length
      )
        stop("SCOPE_DENIED", "installation");
      const i = job.data.identity as WorkIdentity;
      const operationId = job.event_id;
      const journal = new PathJournal(db, worker, hash(["finish", operationId]));
      await journal.once("workflow.finish", { operationId }, async () => {
        const semantic = sha.parse(job.data.semantic);
        const request = execution.parse(job.data.request);
        const g = p.grant(i);
        let value: Outcome;
        let usage: object | null = null;
        let reused: string | null = null;
        try {
          const access = requireAccess(g, i);
          if (
            i.profile !== p.runtime.pin ||
            i.catalog !== this.pin ||
            job.data.scope !== visible(i, access) ||
            !access.actions.includes("submit")
          )
            stop("SCOPE_DENIED", "grant_changed");
          const offer = this.offer(i.operation, request.placement, i.route, access);
          const packet = await this.packet(journal, await journal.find(request.snapshot.packetId), i, access);
          const [cached] = await queue.query(
            "and operation='workflow.finish' and data->>'semantic'=$3 and response->>'state' in ('completed','abstained') order by seq limit 1",
            [semantic],
          );
          if (cached) {
            value = result.parse(cached.data.outcome);
            reused = cached.event_id;
          } else {
            const micros = z.int().nonnegative().parse(p.chargeMicros(i.route));
            if (i.route === "free_only" && micros !== 0) stop("ROUTE_UNAVAILABLE", "free_only");
            value = result.parse(await p.compute(journal, offer, request, packet, semantic));
            usage = { chargeId: hash([semantic, "usage"]), payer: access.payer, micros, currency: "USD", cursor: "1" };
          }
          if (value.state === "completed") {
            const file = value.file;
            if (file.bytes > offer.output.maxBytes || file.mediaType !== offer.output.mediaType)
              stop("INVALID_CONTRACT", "result");
            bytesMatch(file, await p.files.get(i, file));
          }
          assertActive(access);
        } catch (error) {
          if (!(error instanceof PathError)) throw error;
          value = { state: "refused", reason: error.code };
        }
        return {
          subject: operationId,
          data: { usage, outcome: value, semantic, reused },
          reply: {
            ...value,
            operationId,
            semantic,
            reused,
            receipt: journal.requestId,
            contract: job.response.contract,
          },
        };
      });
      if (!active()) stop("SCOPE_DENIED", "worker");
      return {
        schema: "ks.wake.v1",
        tenant: i.tenant,
        application: i.application,
        binding: i.binding,
        installation: p.runtime.installationId,
        project: i.project,
        run: i.run,
        address: i.address,
        attempt: i.attempt,
        request: key.parse(job.data.logicalKey),
        operation: operationId,
        event: journal.requestId,
      } satisfies WorkflowWake;
    });
    if (!notice) return false;
    // Send only after the disposition is durable. An unavailable receiver must never rerun work.
    if (p.wake && active()) await p.wake(notice);
    return true;
  }
}

export async function workflowRequest(
  service: WorkflowService,
  authorization: string | undefined,
  body: () => Promise<Uint8Array>,
) {
  try {
    if (!authorization?.startsWith("Bearer ")) throw new CredentialRefusal("missing");
    const input: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await body()));
    const value = await service.invoke(authorization.slice(7), input);
    return { status: 200, value };
  } catch (error) {
    if (error instanceof CredentialRefusal)
      return { status: 401, value: { code: "UNAUTHORIZED", reason: error.reason } };
    if (error instanceof PathError)
      return {
        status: error.code === "SCOPE_DENIED" ? 403 : error.code === "NOT_FOUND" ? 404 : 409,
        value: { code: error.code, reason: error.reason },
      };
    if (error instanceof z.ZodError || error instanceof SyntaxError)
      return { status: 400, value: { code: "INVALID_CONTRACT" } };
    return { status: 503, value: { code: "KS_UNAVAILABLE" } };
  }
}
