import { CatalogClient } from "@aiengineer/knowledge-client";
import { AboutReply, catalogDigest, registry } from "@aiengineer/knowledge-contracts";
import type { PublicAdapter } from "../tools/gateway.js";

export type Mounts = Partial<Record<"executor" | "jev", string | undefined>>;

// Origins come exclusively from the host. Each private distribution resolves the
// original bearer again and must agree on the registry and installation tenant.
export async function mountedAdapters(mounts: Mounts, tenant: string, token: string): Promise<PublicAdapter[]> {
  const adapters: PublicAdapter[] = [];
  for (const host of ["executor", "jev"] as const) {
    const url = mounts[host];
    if (!url) continue;
    const origin = new URL(url);
    if (origin.pathname !== "/" || origin.search || origin.hash || origin.username || origin.password)
      throw Error("INVALID_MOUNT");
    const client = new CatalogClient({ host, url, tenant, token });
    try {
      const list = await client.call(
        "system.about",
        { topic: "catalog", limit: 100 },
        undefined,
        AbortSignal.timeout(3000),
      );
      const parsed = AboutReply.safeParse(list.body);
      if (list.status !== 200 || !parsed.success || parsed.data.registryHash !== catalogDigest || parsed.data.next)
        continue;
      const operations = parsed.data.items
        .map((i) => i.key)
        .filter((id) =>
          registry.some(
            (r) =>
              r.id === id &&
              r.mcp &&
              r.verb !== "system" &&
              r.bindings.some(
                (b) => b.host === host && (host === "jev" || b.api.some((p) => p.startsWith("POST /knowledge/"))),
              ),
          ),
        );
      adapters.push({
        host,
        operations,
        invoke: async ({ operation, input, signal }) => {
          const response = await client.call(
            operation,
            input,
            undefined,
            AbortSignal.any([signal, AbortSignal.timeout(30000)]),
          );
          const failed = response.status >= 400;
          const body = failed
            ? {
                code:
                  response.status === 403
                    ? "FORBIDDEN"
                    : response.status >= 500
                      ? "CAPABILITY_NOT_ADMITTED"
                      : "INVALID_CONTRACT",
              }
            : response.body;
          const value =
            body !== null && typeof body === "object" && !Array.isArray(body)
              ? (body as Record<string, unknown>)
              : { items: body };
          return {
            content: [{ type: "text", text: JSON.stringify(value) }],
            structuredContent: value,
            isError: failed,
          };
        },
      });
    } catch {
      // No fallback credential. Exclude unavailable distributions from this request.
    }
  }
  return adapters;
}
