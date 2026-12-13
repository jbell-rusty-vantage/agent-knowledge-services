// Disposable acquisition and conversion proof. No external server, client, credentials or network.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { normalizeExternalCheckpointResults } from "../apps/verification-executor/src/knowledge/checkpoints-source-import.ts";
import { ExactHttpAcquisitionAdapter, RoutedAcquisitionAdapter } from "../packages/sources/src/index.ts";
import { exampleRequest, exampleStore, examplePolicy, publicResolver } from "../packages/sources/examples/helpers.ts";
import { DeterministicTextConversionProvider } from "../packages/preparation/src/index.ts";

export function importLeads(results, query, put, callId) {
  // The native MCP event is preserved as supplied. The host parser assigns rank, disposition and digest.
  const output = { success: true, data: { web: results.map((row) => ({ ...row, description: "Discovery only" })) } };
  const native = { kind: "tool-result", callId, toolName: "firecrawl__firecrawl_search", output };
  const raw = put(Buffer.from(JSON.stringify(native)));
  const leads = normalizeExternalCheckpointResults("firecrawl", "search", native.output);
  assert.equal(leads.length, results.length);
  assert(leads.every((row) => row.disposition === "unreviewed"));
  assert.throws(
    () => normalizeExternalCheckpointResults("firecrawl", "search", { success: false }),
    /EXTERNAL_PROVIDER_FAILED/,
  );
  return {
    callId,
    query,
    method: native.toolName,
    transport: "simulated_mcp",
    raw,
    leads,
    costMicros: null,
    externalCalls: 0,
    losses: ["snippet_not_evidence", "search_rank_is_not_authority"],
  };
}

export async function fallback() {
  const store = exampleStore();
  const document = "# Availability\n\nOffline sample.\n";
  let transfers = 0;
  const direct = new ExactHttpAcquisitionAdapter(store, examplePolicy, publicResolver, async () => {
    transfers++;
    return new Response(document, { headers: { "content-type": "text/markdown" } });
  });
  // Only exact HTTP was authorized. Neither an upload nor a renderer is installed on this route.
  const configured = [direct];
  const router = new RoutedAcquisitionAdapter(configured);
  assert.throws(() => new RoutedAcquisitionAdapter([direct, direct]), /ACQUISITION_ROUTE_AMBIGUOUS/);
  const request = exampleRequest({ kind: "http", url: "https://example.com/sample" });
  const plan = { ...(await router.plan(request)), admissionId: "local-read-1" };
  for (const [patch, reason] of [
    [{ adapterKey: "external-disabled" }, /UNSUPPORTED_TARGET/],
    [{ adapterVersion: "2" }, /ACQUISITION_ROUTE_CHANGED/],
    [{ normalizedTarget: "https://example.com/other" }, /ACQUISITION_PLAN_CHANGED/],
    [{ policyDigest: "changed" }, /ACQUISITION_PLAN_CHANGED/],
    [{ request: { ...request, renderingPolicy: "required" } }, /UNSUPPORTED_TARGET/],
  ])
    await assert.rejects(router.execute({ ...plan, ...patch }), reason);
  const restricted = exampleRequest({ kind: "upload", uploadId: "private", declaredOrigin: "operator" });
  // Changes to the caller's list cannot widen a sealed worker.
  configured.push({ adapterKey: "injected", supports: () => ({ supported: true }) });
  await assert.rejects(router.plan({ ...restricted, classification: "restricted" }), /UNSUPPORTED_TARGET/);
  await assert.rejects(router.plan({ ...request, renderingPolicy: "required" }), /UNSUPPORTED_TARGET/);
  assert.equal(transfers, 0);
  const result = await router.execute(plan);
  assert.equal(transfers, 1);
  assert((await router.verify(result)).accepted);
  await assert.rejects(
    router.verify({ ...result, plan: { ...plan, adapterVersion: "2" } }),
    /ACQUISITION_ROUTE_CHANGED/,
  );
  const converter = new DeterministicTextConversionProvider(store);
  const profile = {
    profileKey: "local-text",
    version: "1.0.0",
    mediaType: "text/markdown",
    managedProcessingAllowed: false,
  };
  assert(!converter.supports({ ...profile, mediaType: "application/pdf" }));
  assert(converter.supports(profile));
  const sourceArtifact = result.artifacts[0];
  assert.equal(Buffer.from(await store.get(request.tenantId, sourceArtifact.digest)).toString(), document);
  const converted = await converter.convert({ tenantId: request.tenantId, sourceArtifact, profile });
  assert(converted.nodes.length > 0);
  return {
    route: result.captureMethod,
    transfers,
    unauthorizedTransfers: 0,
    externalCalls: 0,
    source: sourceArtifact.digest,
    text: converted.plainTextArtifact.digest,
    fidelity: converted.fidelity.grade,
    costMicros: result.costMicros,
    refused: [
      "missing adapter",
      "wrong version",
      "changed target",
      "changed policy",
      "render required",
      "upload",
      "PDF structure",
      "verification version",
    ],
  };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(await fallback()));
