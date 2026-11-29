import { openOptions } from "../../../lib/contract-sandbox";
import { defineSandbox } from "eve/sandbox";
import { VercelSandbox } from "eve/sandbox/vercel";

// Seeds /workspace/bks (schema workspace, pinned release, bks-schema CLI, intent validator, BKS skills)
// from sandbox/workspace/, synced by scripts/sync-graph-workspace.mjs before every deploy.
export const environment = VercelSandbox.environment({
  prepare: async (sandbox) => {
    const r = await sandbox.run({
      command: "node /workspace/bks/packages/schema-workspace/dist/bks-schema.mjs manifest >/dev/null",
    });
    if (r.exitCode !== 0) throw new Error(`bks-schema check failed: ${r.stderr.slice(0, 1000)}`);
  },
});
export default defineSandbox(async ({ session }) =>
  environment.open({
    env: { BKS_WORKSPACE_DIR: "/workspace/bks/workspace" },
    ...(await openOptions(session, "graph-steward")),
  }),
);
