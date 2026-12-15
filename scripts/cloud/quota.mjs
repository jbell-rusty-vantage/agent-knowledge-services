// One published, byte-pinned pair of synthetic editions. The producer
// receives only the visible edition. Reader queries reconstruct from custody.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SupabaseArtifactStore } from "../../packages/core/dist/index.js";
import { dispatchPath, hash, Investigation, PathJournal, stop } from "../../packages/knowledge-db/dist/path.js";
import { digestBytes } from "../../packages/knowledge-operation-protocol/dist/index.js";
import { application, issuerPolicy, requireCheck, root } from "./config.mjs";

const { project, purpose } = issuerPolicy;
const sourceDigest = "sha256:b9367ea18dcc1651e4eb0a9427924363ee735aaa8b80712e54eecc21a00900a1";
const before = "2026-05-02";
const after = "2026-05-04";
export const question = "What is the shared Standard project quota for May 2 as known May 4?";
export const inputPath = "notes/quota.txt";
export const outputPath = "results/answer.txt";

export function editions() {
  const contents = readFileSync(join(root, "fixtures/domain-retrieval/sources.json"), "utf8").replaceAll("\r\n", "\n");
  requireCheck(digestBytes(Buffer.from(contents)) === sourceDigest, "KS_SOURCE_PIN");
  const sources = JSON.parse(contents).sources.filter(
    (s) =>
      s.domain === application &&
      s.tenant === "A" &&
      s.subject === "orbital-standard" &&
      s.published &&
      ["quota-apr", "quota-may"].includes(s.id),
  );
  requireCheck(sources.length === 2, "KS_SOURCE_SELECTION");
  return sources;
}

export function quotaStore(db) {
  return new SupabaseArtifactStore(
    {
      projectUrl: db.url,
      serviceRoleKey: db.secretKey,
      bucket: "source-captures",
      maximumBytes: 4096,
    },
    (url, options) => fetch(url, { ...options, redirect: "error", signal: AbortSignal.timeout(5000) }),
  );
}

function file(path, bytes) {
  return {
    path,
    bytes: bytes.length,
    digest: digestBytes(bytes),
    classification: "internal",
    mediaType: "text/plain",
    terms: "project",
  };
}

export function sourceProfile(tenant, store) {
  const sources = editions().map((s) => ({
    ...s,
    url: `https://local.invalid/${s.id}`,
    ref: digestBytes(Buffer.from(s.capture)),
  }));
  const files = {
    allows: (rights, use) => rights === "lab" && use === purpose,
    async get(ref) {
      if (!sources.some((s) => s.ref === ref)) stop("SCOPE_DENIED", "capture");
      const bytes = await store.get(tenant, ref);
      if (!bytes || digestBytes(bytes) !== ref) stop("INPUT_LOST", "capture");
      return bytes;
    },
  };
  const investigation = {
    files,
    async authorizeCapture(data, url) {
      const source = sources.find((s) => s.url === url);
      if (
        !source ||
        data.ref !== source.ref ||
        data.edition !== source.id ||
        data.rights !== "lab" ||
        data.effectiveAt !== `${source.effective}T00:00:00Z` ||
        data.observedAt !== `${source.learned}T12:00:00Z`
      )
        stop("SCOPE_DENIED", "edition");
    },
    head: async () => sourceDigest,
    reads: [],
  };
  return { sources, investigation };
}

// All writes use the existing encounter journal and deterministic request IDs.
// Supplying the same edition twice recovers the prior receipt, including after
// a crash between the capture and the exact-use check.
export async function seed(runtime, store, sources, active) {
  const caller = {
    tenant: runtime.tenant,
    application,
    project,
    purpose,
    pin: runtime.pin,
    kind: "service",
    id: "quota-seeder",
    origin: { asserted: false },
  };
  const grant = {
    caller,
    active,
    actions: [],
    operations: ["discover.import", "discover.select", "inspect.capture_source", "verify.exact"],
  };
  for (const source of sources) {
    requireCheck(active(), "KS_ROUTE_INACTIVE");
    const bytes = Buffer.from(source.capture);
    const input = { tenantId: caller.tenant, bytes, mediaType: "text/markdown" };
    const held = await store.put(input);
    requireCheck(held.digest === source.ref, "KS_SOURCE_PIN");
    const invoke = (operation, data) =>
      dispatchPath(
        runtime,
        grant,
        operation,
        {
          question,
          ...data,
        },
        hash(["cloud-quota@1", operation, source.id]),
      );
    const observedAt = `${source.learned}T12:00:00Z`;
    const search = await invoke("discover.import", {
      observedAt,
      query: source.subject,
      results: [{ url: source.url, title: source.title }],
    });
    const selection = await invoke("discover.select", {
      observedAt,
      search: search.encounterId,
      choices: [{ index: 0, action: "select", reason: "Published Standard R1 project allowance" }],
    });
    const capture = await invoke("inspect.capture_source", {
      observedAt,
      selection: selection.encounterId,
      index: 0,
      effectiveAt: `${source.effective}T00:00:00Z`,
      rights: "lab",
      ref: held.digest,
      edition: source.id,
      mediaType: held.mediaType,
      losses: [],
    });
    const start = bytes.indexOf(source.quote);
    const span = {
      capture: capture.encounterId,
      digest: held.digest,
      start,
      end: start + Buffer.byteLength(source.quote),
    };
    const check = await invoke("verify.exact", { span, quote: source.quote, version: source.id, metrics: [] });
    requireCheck(check.ok && !check.contrary, "KS_EXACT_USE");
  }
}

async function visible(j, investigation, cutoff) {
  if (![before, after].includes(cutoff)) stop("INVALID_CONTRACT", "known");
  // Valid time is fixed at May 2. Observation time changes independently.
  const [encounter] = await j.query(
    `and operation='inspect.capture_source' and purpose=$3 and pin=$4 and subject=$5
     and actor='quota-seeder' and data->>'action'='select'
     and (data->>'effectiveAt')::timestamptz <= '2026-05-02T23:59:59Z'
     and (data->>'observedAt')::timestamptz <= $6::timestamptz
     order by (data->>'effectiveAt')::timestamptz desc,seq desc limit 1`,
    [purpose, j.caller.pin, question, `${cutoff}T23:59:59Z`],
  );
  if (!encounter) stop("NOT_FOUND", "edition");
  const exact = await j.query(
    `and operation='verify.exact' and purpose=$3 and pin=$4 and subject=$5
     and actor='quota-seeder' and data->'span'->>'capture'=$6`,
    [purpose, j.caller.pin, question, encounter.event_id],
  );
  if (exact.length !== 1) stop("INPUT_LOST", "exact");
  const reader = new Investigation(j, investigation);
  const proof = await reader.requireSupport(exact[0].event_id, question);
  const { text, bytes } = await reader.span(proof.span, question);
  if (text !== proof.quote || proof.version !== encounter.data.edition) stop("INPUT_LOST", "quote");
  return {
    edition: proof.version,
    capture: encounter.event_id,
    verification: exact[0].event_id,
    ref: proof.span.digest,
    start: proof.span.start,
    end: proof.span.end,
    text,
    bytes,
  };
}

// A read-only feasibility check over this corpus's single shared project pool.
// Never reserve capacity, accept fractions, or multiply the allowance by actor count.
export function checkAllocation({ text, capture }, { first, second }) {
  if (![first, second].every((rpm) => Number.isSafeInteger(rpm) && rpm >= 0)) stop("INVALID_CONTRACT", "rpm");
  const match = /\b(\d+) requests per minute\b/.exec(text);
  if (!match || !/across all agents|Parallel agents share this pool/.test(text)) stop("INPUT_LOST", "pool");
  const capacity = Number(match[1]);
  if (first + second > capacity) stop("SCOPE_DENIED", "shared_quota");
  return { capture, capacity, remaining: capacity - first - second };
}

export function quotaOperations(runtime, store, sources, allow) {
  const lookup = (j, cutoff) => visible(j, runtime.investigation, cutoff);
  const queries = ["quota.history", "quota.receipt", "quota.allocation"];
  const reads = {
    known: queries,
    enabled: queries,
    async execute(db, input) {
      const caller = { tenant: runtime.tenant, project, purpose, pin: runtime.pin };
      const j = new PathJournal(db, caller, "reader");
      if (input.name === "quota.allocation" && Object.keys(input.params).sort().join() === "first,known,second") {
        return [checkAllocation(await lookup(j, input.params.known), input.params)];
      }
      if (input.name === "quota.history" && Object.keys(input.params).join() === "known") {
        const { bytes: _bytes, ...result } = await lookup(j, input.params.known);
        return [result];
      }
      if (
        input.name !== "quota.receipt" ||
        Object.keys(input.params).join() !== "run" ||
        typeof input.params.run !== "string" ||
        !input.params.run
      )
        stop("INVALID_CONTRACT", "query");
      const jobs = await j.query(
        `and operation='workflow.submit' and purpose=$3 and pin=$4 and data->>'offer'='quota_lookup@1'
          and data->'identity'->>'run'=$5`,
        [purpose, runtime.pin, input.params.run],
      );
      if (jobs.length !== 1) stop("NOT_FOUND", "run");
      const [job] = jobs;
      const finished = (await j.history(job.event_id)).filter((e) => e.operation === "workflow.finish");
      if (finished.length !== 1 || finished[0].response.state !== "completed") stop("NOT_FOUND", "receipt");
      const result = finished[0];
      const charged = result.data.reused ? await j.find(result.data.reused, "workflow.finish") : result;
      if (
        charged.data.usage?.micros !== 0 ||
        charged.data.usage.payer !== issuerPolicy.payer ||
        charged.data.semantic !== job.data.semantic ||
        charged.response.file.digest !== result.response.file.digest
      )
        stop("SCOPE_DENIED", "cost");
      const packet = await j.find(job.data.request.snapshot.packetId, "workflow.prepare");
      // MC signs a stage-specific plan digest, distinct from its launch approval hash.
      const identity = job.data.identity;
      if (
        !allow(identity) ||
        identity.address !== "quota" ||
        packet.data.i.run !== identity.run ||
        packet.data.i.plan !== identity.plan ||
        packet.data.i.address !== identity.address ||
        packet.data.scope !== job.data.scope ||
        packet.response.digest !== job.data.request.snapshot.digest ||
        result.data.semantic !== job.data.semantic ||
        result.response.operationId !== job.event_id ||
        result.actor !== "quota-worker"
      )
        stop("SCOPE_DENIED", "lineage");
      const source = Object.values(packet.response.items)[0];
      const reopened = await lookup(j, after);
      if (
        source?.revision !== reopened.capture ||
        source.file.digest !== reopened.ref ||
        result.response.file.digest !== digestBytes(Buffer.from(reopened.text))
      )
        stop("INPUT_LOST", "lineage");
      return [
        {
          operationId: job.event_id,
          receipt: result.response.receipt,
          capture: source.revision,
          digest: result.response.file.digest,
          reused: result.data.reused,
          micros: 0,
        },
      ];
    },
  };
  return {
    reads,
    files: {
      put: async () => stop("SCOPE_DENIED", "upload"),
      async get(i, item) {
        if (!allow(i)) stop("SCOPE_DENIED", "actor");
        const selected = sources.find((s) => s.id === "quota-may");
        // No caller-chosen object keys. Expose only this profile's single input and result.
        const bytes =
          item.path === inputPath
            ? await runtime.investigation.files.get(selected.ref)
            : item.path === outputPath && item.digest === digestBytes(Buffer.from(selected.quote))
              ? await store.get(runtime.tenant, item.digest)
              : null;
        if (!bytes || hash(file(item.path, bytes)) !== hash(item)) stop("SCOPE_DENIED", "file");
        return bytes;
      },
    },
    async snapshot(j, inputs) {
      if (inputs.length !== 1 || inputs[0].offer !== "quota_source@1" || inputs[0].params.path !== inputPath)
        stop("SCOPE_DENIED", "quota_input");
      const seen = await lookup(j, after);
      return {
        head: runtime.pin,
        watermark: seen.verification,
        items: {
          [inputs[0].binding]: { state: "held", file: file(inputPath, seen.bytes), revision: seen.capture },
        },
      };
    },
    async compute(j, offer, request, snapshot) {
      if (offer.id !== "quota_lookup@1" || request.params.question !== question || request.inputs.length !== 1)
        stop("SCOPE_DENIED", "quota_question");
      const seen = await lookup(j, after);
      const source = Object.values(snapshot.items)[0];
      if (
        source?.state !== "held" ||
        source.revision !== seen.capture ||
        source.file.digest !== seen.ref ||
        snapshot.watermark !== seen.verification ||
        snapshot.head !== runtime.pin
      )
        stop("HEAD_MISMATCH", "quota");
      const bytes = Buffer.from(seen.text);
      const held = await store.put({ tenantId: runtime.tenant, bytes, mediaType: "text/plain" });
      if (held.digest !== digestBytes(bytes)) stop("INPUT_LOST", "result");
      return { state: "completed", level: "exact", file: file(outputPath, bytes) };
    },
  };
}
