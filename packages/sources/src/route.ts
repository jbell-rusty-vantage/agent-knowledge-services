import type {
  AcquisitionAdapter,
  AcquisitionPlan,
  AcquisitionRequest,
  AcquisitionResult,
  AcquisitionVerification,
  AdmittedAcquisitionPlan,
  SupportDecision,
} from "./types.js";

export class RoutedAcquisitionAdapter implements AcquisitionAdapter {
  readonly adapterKey = "routed";
  readonly version = "1.0.0";
  constructor(private readonly adapters: readonly AcquisitionAdapter[]) {
    if (adapters.length === 0) throw new Error("ACQUISITION_ROUTER_EMPTY");
    if (new Set(adapters.map((entry) => entry.adapterKey)).size !== adapters.length)
      throw new Error("ACQUISITION_ROUTE_AMBIGUOUS");
    this.adapters = [...adapters];
  }
  supports(request: AcquisitionRequest): SupportDecision {
    return (
      this.matching(request)?.supports(request) ?? {
        supported: false,
        reason: "no acquisition adapter for target",
      }
    );
  }
  async plan(request: AcquisitionRequest): Promise<AcquisitionPlan> {
    return this.require(this.matching(request)).plan(request);
  }
  async execute(plan: AdmittedAcquisitionPlan): Promise<AcquisitionResult> {
    // Only planning may select an adapter. A changed route requires a new decision.
    const snapshot = structuredClone(plan);
    const adapter = this.pinned(snapshot);
    if (!adapter.supports(snapshot.request).supported) throw new Error("UNSUPPORTED_TARGET");
    const current = await adapter.plan(snapshot.request);
    if (
      current.adapterKey !== snapshot.adapterKey ||
      current.adapterVersion !== snapshot.adapterVersion ||
      current.normalizedTarget !== snapshot.normalizedTarget ||
      current.policyDigest !== snapshot.policyDigest
    )
      throw new Error("ACQUISITION_PLAN_CHANGED");
    return adapter.execute(snapshot);
  }
  async verify(result: AcquisitionResult): Promise<AcquisitionVerification> {
    return this.pinned(result.plan).verify(result);
  }
  private matching(request: AcquisitionRequest): AcquisitionAdapter | undefined {
    return this.adapters.find((adapter) => adapter.supports(request).supported);
  }
  private pinned(plan: AcquisitionPlan): AcquisitionAdapter {
    const adapter = this.require(this.adapters.find((candidate) => candidate.adapterKey === plan.adapterKey));
    if (adapter.version !== plan.adapterVersion) throw new Error("ACQUISITION_ROUTE_CHANGED");
    return adapter;
  }
  private require(adapter: AcquisitionAdapter | undefined): AcquisitionAdapter {
    if (!adapter) throw new Error("UNSUPPORTED_TARGET");
    return adapter;
  }
}
