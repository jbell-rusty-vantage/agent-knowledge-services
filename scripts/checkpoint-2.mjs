import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("../", import.meta.url)));
const steps = ["check-qualifier-projection", "check-schema", "check-binding", "render-checkpoint-2"];
if (process.argv.includes("--inventory")) steps.push("inventory-signed-search");
if (process.argv.includes("--regression"))
  steps.push(
    "replay-operation-baseline",
    "check-operation-registry",
    "check-report-projection",
    "preview-sdk-jobs",
    "checkpoint-1",
    "retrieval-groundwork",
  );
for (const step of steps) {
  const p = spawnSync(process.execPath, ["--import", "tsx", `scripts/${step}.mjs`], { stdio: "inherit" });
  if (p.error) throw p.error;
  if (p.status !== 0) process.exit(p.status ?? 1);
}
