#!/usr/bin/env node
// Materializes the biotech schema workspace into the graph steward's sandbox seed, from the BKS repo.
//   node scripts/sync-graph-workspace.mjs [--bks <path-to-biotech-knowledge-services>]
// Copies workspace/ and schema/pinned/, bundles the bks-schema CLI and the intent v2 validator with
// esbuild, copies the BKS agent skills and the example intent, and writes BINDING.json.
import { execFileSync } from "node:child_process";
import { buildSync } from "esbuild";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const argIdx = process.argv.indexOf("--bks");
const bks = resolve(argIdx > 0 ? process.argv[argIdx + 1] : join(root, "../../../../biotech/biotech-knowledge-services"));
const out = join(root, "agent/subagents/graph-steward/sandbox/workspace/bks");
const vendor = [join(root, "agent/sandbox/workspace/vendor"), join(root, "agent/subagents/specialist/sandbox/workspace/vendor")];
if (!existsSync(join(bks, "workspace/manifest.json"))) throw new Error(`no BKS workspace at ${bks}`);

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "packages/schema-workspace/dist"), { recursive: true });
mkdirSync(join(out, "tools"), { recursive: true });
cpSync(join(bks, "workspace"), join(out, "workspace"), { recursive: true });
cpSync(join(bks, "schema/pinned"), join(out, "schema/pinned"), { recursive: true });
mkdirSync(join(out, "examples"), { recursive: true });
cpSync(join(bks, "examples/ingestion-intent.v2.example.json"), join(out, "examples/ingestion-intent.v2.example.json"));
for (const s of ["biotech-schema-explore", "biotech-kg-ingest", "biotech-kg-query"]) {
  cpSync(join(bks, ".agents/skills", s), join(out, "skills", s), { recursive: true });
}
const esbuild = (entry, outfile, banner) =>
  buildSync({
    entryPoints: [join(bks, entry)],
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node22",
    outfile,
    banner: banner ? { js: banner } : undefined,
    logLevel: "warning",
  });
esbuild("packages/schema-workspace/dist/cli.js", join(out, "packages/schema-workspace/dist/bks-schema.mjs"), "import{createRequire}from'module';const require=createRequire(import.meta.url);");
const tmp = join(bks, "packages/contracts/.eve-intent-check.ts");
writeFileSync(tmp, `import { readFileSync } from "node:fs";
import { IngestionIntentV2 } from "./src/intent-v2.ts";
let failed = 0;
for (const file of process.argv.slice(2)) {
  const r = IngestionIntentV2.safeParse(JSON.parse(readFileSync(file, "utf8")));
  if (r.success) console.log(JSON.stringify({ file, ok: true, proposals: r.data.proposals.length }));
  else { failed++; console.log(JSON.stringify({ file, ok: false, issues: r.error.issues.slice(0, 40) })); }
}
process.exit(failed ? 1 : 0);
`);
try {
  esbuild("packages/contracts/.eve-intent-check.ts", join(out, "tools/bks-intent-check.mjs"));
} finally {
  rmSync(tmp, { force: true });
}
const manifest = JSON.parse(readFileSync(join(bks, "workspace/manifest.json"), "utf8"));
const commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: bks }).toString().trim();
const dirty = execFileSync("git", ["status", "--porcelain"], { cwd: bks }).toString().trim().length > 0;
writeFileSync(
  join(out, "BINDING.json"),
  JSON.stringify(
    {
      releaseId: manifest.releaseId ?? manifest.release?.releaseId,
      schemaReleaseDigest: manifest.schemaReleaseDigest ?? manifest.release?.schemaReleaseDigest,
      workspaceFingerprint: manifest.workspaceFingerprint,
      bksCommit: commit,
      bksDirty: dirty,
      syncedAt: new Date().toISOString(),
    },
    null,
    2,
  ),
);
// The KS verification executor tarball for the research sandboxes.
const tgz = resolve(root, "../../apps/verification-executor/dist/sandbox/knowledge-verify-0.1.0.tgz");
if (!existsSync(tgz)) throw new Error(`missing ${tgz}: run pnpm --filter @aiengineer/knowledge-verification-executor build && node apps/verification-executor/scripts/pack-sandbox.mjs`);
for (const v of vendor) {
  mkdirSync(v, { recursive: true });
  cpSync(tgz, join(v, "knowledge-verify-0.1.0.tgz"));
}
console.log(readFileSync(join(out, "BINDING.json"), "utf8"));
