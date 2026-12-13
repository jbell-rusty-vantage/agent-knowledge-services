// Host-owned in-memory lab journal. No transport or vendor retry logic.
export function deny(code) {
  throw Object.assign(new Error(code), { code });
}
export function proveModel(pin, actual) {
  if (!actual || pin !== actual) deny("MODEL_UNVERIFIED");
  return actual;
}
export class AttemptLedger {
  #entries = new Map();
  #cap;
  constructor(cap) {
    if (!Number.isSafeInteger(cap) || cap < 0) deny("BAD_CAP");
    this.#cap = cap;
  }
  snapshot() {
    return structuredClone([...this.#entries.values()]);
  }
  #settle(entry, cost, usage) {
    if (!Number.isSafeInteger(cost) || cost < 0 || cost > entry.reserved) deny("COST_UNCERTAIN");
    Object.assign(entry, { status: "settled", cost, usage: structuredClone(usage) });
  }
  // Only the host may supply observed settlement, never the caller or model.
  reconcile(key, digest, cost, usage) {
    const entry = this.#entries.get(key);
    if (entry?.status !== "uncertain" || entry.digest !== digest) deny("NO_MATCHING_ATTEMPT");
    this.#settle(entry, cost, usage);
    return this.snapshot().find((e) => e.key === key);
  }
  async run({ key, digest, maximum, authorize, dispatch, decode }) {
    authorize();
    const prior = this.#entries.get(key);
    if (prior) {
      if (prior.digest !== digest) deny("KEY_CONFLICT");
      if (prior.status !== "settled") deny("RECONCILE_FIRST");
      if (prior.failure) deny(prior.failure);
      return structuredClone(prior.result);
    }
    const committed = this.snapshot().reduce((sum, e) => sum + (e.cost ?? e.reserved), 0);
    if (!Number.isSafeInteger(maximum) || maximum < 0 || maximum > this.#cap - committed) deny("SPEND_DENIED");
    const entry = { key, digest, attempt: 1, status: "reserved", reserved: maximum, cost: null, usage: null };
    this.#entries.set(key, entry);
    try {
      const raw = await dispatch();
      this.#settle(entry, raw.cost, raw.usage ?? null);
      authorize();
      entry.result = structuredClone(decode(raw));
      return structuredClone(entry.result);
    } catch (error) {
      if (entry.status === "reserved") entry.status = "uncertain";
      entry.failure = [
        "MODEL_UNVERIFIED",
        "INVALID_OUTPUT",
        "CANCELLED",
        "TIMEOUT",
        "FORBIDDEN",
        "COST_UNCERTAIN",
      ].includes(error.code)
        ? error.code
        : "DELIVERY_UNKNOWN";
      deny(entry.failure);
    }
  }
}
