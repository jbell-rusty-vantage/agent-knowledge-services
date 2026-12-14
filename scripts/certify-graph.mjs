// Installed lab composition only. A fixture credential cannot authorize a new decision.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bindDomain } from "../packages/research-core/dist/index.js";
import { biotechEffect } from "../packages/bindings/biotech-graph/dist/index.js";
import { certifyBinding, fixtureIdentity, ports } from "./certify-binding.mjs";
import { buildStore, digest, runQuery, profiles } from "./domain-store.mjs";

const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/domain-retrieval/${name}.json`, import.meta.url)));
function requireProof(ok, reason) {
  if (!ok) throw Error(reason);
}

export async function certifyGraph({
  installationId,
  tenant,
  release,
  schemaHead,
  objects,
  verifyHead,
  admission,
  request,
  original,
  receipt,
  read,
  expected,
  uid,
}) {
  const application = "biotech",
    binding = "biotech-graph";
  const pin = { application, binding, release, schemaHead };
  const installed = { ...pin, tenant, ports };
  let active = installed;
  const definition = fixture("comparison").bindings.biotech;
  assert.equal(definition.releaseDigest, release);
  const data = fixture("sources").sources;
  const docs = objects.map(({ id, digest: hash, capture, quote }) => {
    const row = data.find((d) => d.id === id && d.domain === application && d.tenant === "A");
    assert(row?.published && !row.revoked && row.partition === "held-out");
    assert.equal(row.capture, capture);
    assert.equal(row.quote, quote);
    assert.equal(digest(capture), hash);
    return { ...row, tenant };
  });
  const store = await buildStore(docs, { biotech: definition });
  const task = fixture("cases").cases.find((q) => q.id === "label-trial" && q.domain === application);
  const view = { ...task, tenant };
  const { effectKey } = request;
  const pinnedProposal = digest(request);
  const { boundEffectDigest } = biotechEffect(request.intent, original);
  const effect = { effectKey, boundEffectDigest };
  const authenticate = fixtureIdentity({ ...installed, installationId }, effect);
  const calls = {
    apply: request,
    officialRead: uid,
    recordedRead: expected,
    reportProjection: uid,
    schemaWorkspace: definition.version,
    rank: task.id,
  };
  const counters = { checks: 0, writesRequested: 0, reads: 0, ranks: 0 };
  async function head() {
    counters.checks++;
    const current = await verifyHead();
    requireProof(current.release === release, "RELEASE_MISMATCH");
    requireProof(current.schemaHead === schemaHead, "HEAD_MISMATCH");
  }
  async function officialRead(id, actor) {
    requireProof(id === uid, "SCOPE_DENIED");
    await head();
    counters.reads++;
    const current = await read.report(actor, {
      expected,
      useName: "official.publication",
      audience: "biotech-public",
      reportUids: [uid],
    });
    requireProof(current.state === "eligible", "HELD");
    const [row] = current.reports;
    requireProof(row.state === "eligible" && row.report?.uid === uid, "HELD");
    const { reportRevisionRef, ledgerDigest, bodyDigest, structuredBodyDigest } = row.report;
    const { authoritativeEpoch, decisionEpoch } = row.eligibility;
    return {
      uid,
      reportRevisionRef,
      ledgerDigest,
      bodyDigest,
      structuredBodyDigest,
      authoritativeEpoch,
      decisionEpoch,
    };
  }
  const handlers = {
    officialRead,
    async recordedRead(frozen, actor) {
      requireProof(digest(frozen) === digest(expected), "EXACT_REVISION_UNAVAILABLE");
      return officialRead(uid, actor);
    },
    async reportProjection(id, actor) {
      const row = await officialRead(id, actor);
      return { revision: row.reportRevisionRef, kind: expected.reportKindRef, structured: row.structuredBodyDigest };
    },
    async schemaWorkspace(version) {
      requireProof(version === definition.version, "RELEASE_MISMATCH");
      await head();
      return { ...definition, schemaHead };
    },
    async rank(question, actor) {
      requireProof(question === task.id, "SCOPE_DENIED");
      await officialRead(uid, actor);
      counters.ranks++;
      const text = profiles.find((p) => p.name === "text");
      const result = await runQuery(store, docs, view, text, ["raw"]);
      assert(result.packet.ranked.length);
      // A correction during ranking must also hold the packet.
      await officialRead(uid, actor);
      return { channel: text.name, digest: result.digest, ranked: result.packet.ranked };
    },
    async apply(proposal, actor) {
      const sealed = structuredClone(proposal);
      requireProof(
        actor.effect?.effectKey === effectKey &&
          actor.effect.boundEffectDigest === boundEffectDigest &&
          digest(sealed) === pinnedProposal,
        "EFFECT_MISMATCH",
      );
      await head();
      counters.writesRequested++;
      const answer = await admission.admitExactUse(actor, { ...sealed, originatingOrigin: original });
      requireProof(answer.outcome === "admitted", "ADMISSION_REFUSED");
      assert.equal(answer.receipt.dispatchId, receipt.dispatchId);
      assert.equal(answer.receipt.boundEffectDigest, boundEffectDigest);
      return answer.receipt;
    },
  };
  const api = bindDomain(
    pin,
    () => active,
    handlers,
    (actor, port) =>
      actor.origin.installationId === installationId &&
      actor.grants.includes(port === "apply" ? "knowledge.apply" : "knowledge.read"),
  );
  const result = await certifyBinding({
    calls,
    installed,
    api,
    authenticate,
    install: (next) => {
      active = next;
    },
    counters: () => counters,
  });
  assert.deepEqual(result.observations.recordedRead, result.observations.officialRead);
  assert.equal(result.observations.officialRead.reportRevisionRef, expected.reportRevisionId);
  assert.equal(result.observations.reportProjection.structured, expected.structuredBodyDigest);
  assert.equal(counters.writesRequested, 2);
  const initial = structuredClone(counters);
  for (const port of ports) {
    const wrong = await authenticate(port === "apply" ? "rank" : "apply");
    assert(!api.available(wrong).includes(port));
    assert.throws(() => api(wrong, port, calls[port]), /SCOPE_DENIED/);
  }
  await assert.rejects(
    api(await authenticate("apply"), "apply", { ...request, processedEpoch: -1 }),
    /EFFECT_MISMATCH/,
  );
  await assert.rejects(
    api(await authenticate("rank"), "recordedRead", { ...expected, bodyDigest: "other" }),
    /EXACT_REVISION_UNAVAILABLE/,
  );
  assert.deepEqual(counters, initial);
  return {
    proof: { ...result, pin, counters: initial, grantRefusals: ports.length },
    async afterCorrection() {
      for (const port of ["officialRead", "recordedRead", "reportProjection", "rank"]) {
        await assert.rejects(api(await authenticate(port), port, calls[port]), /HELD/);
      }
      assert.equal(counters.ranks, initial.ranks);
      return { held: 4, additionalRanks: 0 };
    },
  };
}
