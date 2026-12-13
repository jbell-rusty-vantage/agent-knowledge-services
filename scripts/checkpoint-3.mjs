import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL("../", import.meta.url)));
const commands = ["check-directory", "check-routes", "check-decisions", "check-selection", "render-checkpoint-3"];
if (process.argv.includes("--regression")) commands.unshift("checkpoint-2");
for (const name of commands) {
  const args =
    name === "checkpoint-2"
      ? ["scripts/checkpoint-2.mjs", "--regression", "--inventory"]
      : ["--import", "tsx", `scripts/${name}.mjs`];
  const p = spawnSync(process.execPath, args, { stdio: "inherit" });
  if (p.error) throw p.error;
  if (p.status !== 0) process.exit(p.status ?? 1);
}
