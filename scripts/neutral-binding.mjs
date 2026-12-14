import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { registerHooks } from "node:module";
// Fail if the neutral exercise starts depending on a named profile or adapter.
const guard = registerHooks({
  resolve(specifier, context, next) {
    const result = next(specifier, context);
    if (/\/bindings\/|\/profiles\/ai-engineer\//.test(result.url)) throw Error("named dependency");
    return result;
  },
});
try {
  const { bindDomain } = await import("../packages/research-core/src/ports/domain.ts");
  const pin = { application: "weather", binding: "local-weather", release: "fixture@1", schemaHead: "one" };
  const scope = { tenant: "A", ...pin, origin: { tenantId: "A", applicationId: "weather" } };
  const { PostgresResearchBinding } = await import("../packages/host/src/component-postgres/research-binding.ts");
  let reads = 0;
  const db = {
    async transaction(tx, work) {
      assert.equal(tx.tenantId, "A");
      assert.equal(tx.role, "knowledge_verification_reader");
      assert.equal(tx.readOnly, true);
      reads++;
      return work({ query: async () => ({ rows: [{ epoch: "7" }] }) });
    },
  };
  const store = new PostgresResearchBinding(db, pin.binding, { application: pin.application });
  const actor = { ...scope, origin: { tenantId: "A", applicationId: pin.application } };
  assert.equal(await store.currentEpoch(actor), 7);
  assert.throws(() => store.currentEpoch({ ...actor, binding: "other" }), /SCOPE_DENIED/);
  assert.throws(
    () =>
      store.currentEpoch({ ...actor, application: "foreign", origin: { ...actor.origin, applicationId: "foreign" } }),
    /SCOPE_DENIED/,
  );
  await assert.rejects(store.loadAssertions(actor, [{ tenant: "B", binding: pin.binding }]), /SCOPE_DENIED/);
  await assert.rejects(store.loadFragments(actor, [{ tenant: "A", binding: "foreign" }]), /SCOPE_DENIED/);
  assert.equal(reads, 1);
  const { certifyBinding, ports, fixtureIdentity } = await import("./certify-binding.mjs");
  const records = new Map();
  // The fixture signs a single fixed-shape proposal. Production uses the v2 native effect digest.
  function exact({ id, temperature }) {
    assert.equal(typeof id, "string");
    assert(Number.isSafeInteger(temperature));
    const body = JSON.stringify([scope.tenant, pin, id, temperature]);
    return { effectKey: id, boundEffectDigest: `sha256:${createHash("sha256").update(body).digest("hex")}` };
  }
  const proposal = { id: "day-1", temperature: 12 };
  const signFor = (input) => fixtureIdentity(scope, exact(input));
  const authenticate = signFor(proposal);
  const permit = (actor, port) => actor.grants.includes(port === "apply" ? "knowledge.apply" : "knowledge.read");
  const handlers = {
    apply: (input, actor) => {
      const { id, temperature } = input;
      const wanted = exact(input);
      if (actor.effect?.effectKey !== wanted.effectKey || actor.effect.boundEffectDigest !== wanted.boundEffectDigest)
        throw Error("EFFECT_MISMATCH");
      if (records.has(id) && records.get(id) !== temperature) throw Error("CONTENT_CONFLICT");
      records.set(id, temperature);
      return id;
    },
    officialRead: (id) => records.get(id),
    recordedRead: ({ id, at }) => (at === 1 ? records.get(id) : undefined),
    reportProjection: (id) => ({ ref: id }),
    schemaWorkspace: () => ["temperature"],
    rank: () => [...records.keys()],
  };
  const installed = { ...pin, tenant: "A", ports };
  let active = installed;
  const call = bindDomain(pin, () => active, handlers, permit);
  const reader = await authenticate("officialRead");
  const preview = await fixtureIdentity(scope)("apply");
  for (const identity of [reader, preview]) {
    assert(!call.available(identity).includes("apply"));
    assert.throws(() => call(identity, "apply", proposal), /SCOPE_DENIED/);
  }
  const changed = { ...proposal, temperature: 14 };
  const first = await authenticate("apply");
  assert.deepEqual(call.available(first), ["apply"]);
  assert.throws(() => call(first, "apply", changed), /EFFECT_MISMATCH/);
  assert.equal(records.size, 0);
  const id = call(await authenticate("apply"), "apply", proposal);
  assert.equal(call(reader, "officialRead", id), 12);
  assert.equal(call(reader, "recordedRead", { id, at: 1 }), 12);
  assert.deepEqual(call(reader, "reportProjection", id), { ref: id });
  assert.deepEqual(call(reader, "schemaWorkspace", {}), ["temperature"]);
  assert.deepEqual(call(reader, "rank", {}), [id]);
  assert.throws(() => call({ ...reader, application: "other" }, "officialRead", id), /SCOPE_DENIED/);
  const unsupported = bindDomain(pin, () => active, { officialRead: handlers.officialRead }, permit);
  assert.deepEqual(unsupported.available(reader), ["officialRead"]);
  assert.throws(() => unsupported(reader, "rank", {}), /PORT_UNAVAILABLE/);
  const calls = {
    apply: { id, temperature: 12 },
    officialRead: id,
    recordedRead: { id, at: 1 },
    reportProjection: id,
    schemaWorkspace: {},
    rank: {},
  };
  await certifyBinding({
    calls,
    installed,
    api: call,
    authenticate,
    install: (next) => {
      active = next;
    },
    counters: () => [reads, ...records.entries()],
  });
  const another = await signFor(changed)("apply");
  assert.throws(() => call(another, "apply", changed), /CONTENT_CONFLICT/);
  assert.equal(call(reader, "officialRead", id), 12);
  assert.equal(records.size, 1);
  console.log("Neutral weather binding loaded without named imports. Six ports certified with one fixture record.");
} finally {
  guard.deregister();
}
