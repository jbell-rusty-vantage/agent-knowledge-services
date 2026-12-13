import { AsyncLocalStorage } from "node:async_hooks";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import {
  DigestSchema,
  OPERATIONS,
  PROTOCOL_VERSION,
  digestBytes,
  digestCanonical,
  originDigest,
  type OperationName,
  type OperationEnvelope,
  type BindingDescriptor,
} from "@aiengineer/knowledge-operation-protocol";
import type { AuthScope } from "@aiengineer/knowledge-research-core";
import { z } from "zod";
import { refusal } from "./errors.js";
import type { InstalledBinding } from "./auth.js";

const Name = z.string().min(1).max(200);
const Pin = z.strictObject({ file: Name, digest: DigestSchema });
const Grant = z.strictObject({
  id: Name,
  subject: Name,
  issuer: Name,
  kind: Name,
  operation: z.enum(OPERATIONS),
  purpose: Name,
  native: Name.nullable(),
  expiresAt: z.iso.datetime(),
});
const Route = z.strictObject({
  tenant: Name,
  application: Name,
  binding: Name,
  installationId: Name,
  database: Name,
  protocol: z.literal(PROTOCOL_VERSION),
  profile: Pin,
  adapter: Pin,
  component: z.strictObject({ name: Name, version: Name, digest: DigestSchema }),
  grants: z.array(Grant).min(1),
});
const Policy = z.strictObject({
  version: z.literal(1),
  revoked: Name,
  routes: z.array(Route).min(1),
});
type Target = z.infer<typeof Route>;
type Access = { route: Target; grant: z.infer<typeof Grant>; scope: AuthScope };
export interface TransactionGuard {
  (tenant: string, database: string, version: string, digest: string): void;
  startup(database: string, version: string, digest: string): void;
}

function denied(): never {
  throw refusal("SCOPE_DENIED", "route or purpose not authorized");
}

function drift(): never {
  throw refusal("SCHEMA_UNSUPPORTED", "approved route bytes changed");
}

// The server assigns the operation purpose for contracts with no purpose field.
// A caller-supplied purpose can only narrow an exact pre-existing grant.
function purposeOf(operation: OperationName, envelope: OperationEnvelope | null): string {
  const value = envelope?.input?.inlinePayload;
  if (value && typeof value === "object" && !Array.isArray(value) && "purpose" in value) {
    if (typeof value.purpose !== "string") denied();
    return value.purpose;
  }
  return operation;
}

/** The host supplies both the policy path and its digest. Tokens, profiles, prompts and
 * request payloads can never select a database. Only revocations change without restart. */
export class RouteAuthority {
  private readonly current = new AsyncLocalStorage<Access>();
  private readonly policy: z.infer<typeof Policy>;

  constructor(
    private readonly file: string,
    private readonly digest: string,
  ) {
    const bytes = readFileSync(file);
    if (digestBytes(bytes) !== digest) drift();
    this.policy = Policy.parse(JSON.parse(bytes.toString("utf8")));
    const ids = this.policy.routes.flatMap((r) => r.grants.map((g) => g.id));
    if (new Set(ids).size !== ids.length) denied();
    for (const route of this.policy.routes) this.verify(route);
  }

  static fromEnv(env: Readonly<Record<string, string | undefined>>): RouteAuthority | undefined {
    const file = env.KS_KNOWLEDGE_ROUTE_FILE?.trim();
    const digest = env.KS_KNOWLEDGE_ROUTE_DIGEST?.trim();
    if (file === undefined && digest === undefined) return undefined;
    if (!file || !digest) denied();
    return new RouteAuthority(resolve(file), digest);
  }

  private verify(route: Target): string[] {
    try {
      const root = dirname(this.file);
      if (digestBytes(readFileSync(this.file)) !== this.digest) drift();
      for (const pin of [route.profile, route.adapter]) {
        if (digestBytes(readFileSync(resolve(root, pin.file))) !== pin.digest) drift();
      }
      return z.array(Name).parse(JSON.parse(readFileSync(resolve(root, this.policy.revoked), "utf8")));
    } catch {
      return drift();
    }
  }

  private target(
    installed: Pick<InstalledBinding, "application" | "binding" | "installationId">,
    tenant: string,
  ): Target {
    const routes = this.policy.routes.filter(
      (r) =>
        r.tenant === tenant &&
        r.application === installed.application &&
        r.binding === installed.binding &&
        r.installationId === installed.installationId,
    );
    if (routes.length !== 1 || !routes[0]) denied();
    return routes[0];
  }

  guardFor(installed: InstalledBinding): TransactionGuard {
    if (!installed.tenants?.length) denied();
    const targets = installed.tenants.map((tenant) => this.target(installed, tenant));
    const verifyStore = (route: Target, database: string, version: string, digest: string) => {
      if (route.database !== database) denied();
      if (
        route.component.name !== `knowledge-verification-${version}` ||
        route.component.version !== "knowledge-verification.v2" ||
        route.component.digest !== digest
      )
        drift();
    };
    const check = (tenant: string, database: string, version: string, digest: string) => {
      const route = this.target(installed, tenant);
      if (this.recheck().route !== route) denied();
      verifyStore(route, database, version, digest);
    };
    return Object.assign(check, {
      startup: (database: string, version: string, digest: string) => {
        for (const route of targets) verifyStore(route, database, version, digest);
      },
    });
  }

  recheck(): Access {
    const access = this.current.getStore();
    if (!access) denied();
    const { route, grant } = access;
    if (this.verify(route).includes(grant.id) || Date.parse(grant.expiresAt) <= Date.now()) denied();
    return access;
  }

  /** Bind a resumed assessment to the original stable caller and grant without retaining bearer data. */
  stamp(): string {
    const { scope, grant } = this.recheck();
    return digestCanonical({ policy: this.digest, grant: grant.id, origin: originDigest(scope.origin) });
  }

  async run<T>(
    scope: AuthScope,
    operation: OperationName,
    envelope: OperationEnvelope | null,
    schema: BindingDescriptor["pinnedSchema"],
    work: () => Promise<T>,
  ): Promise<T> {
    const route = this.target({ ...scope, installationId: scope.origin.installationId }, scope.tenant);
    if (
      route.component.name !== schema.name ||
      route.component.version !== schema.version ||
      route.component.digest !== schema.digest
    )
      drift();
    const purpose = purposeOf(operation, envelope);
    const contract = envelope?.input?.nativeContract;
    const native = contract ? `${contract.name}/${contract.version}` : null;
    const grants = route.grants.filter(
      (g) =>
        g.subject === scope.origin.subject &&
        g.issuer === scope.origin.issuer &&
        g.kind === scope.origin.kind &&
        g.operation === operation &&
        g.purpose === purpose &&
        g.native === native,
    );
    if (grants.length !== 1 || !grants[0] || !scope.grants.includes(operation)) denied();
    return this.current.run({ scope, route, grant: grants[0] }, async () => {
      this.recheck();
      const result = await work();
      if (operation !== "knowledge.apply" && operation !== "report.register") this.recheck();
      return result;
    });
  }
}
