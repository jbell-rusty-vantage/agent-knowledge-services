#!/usr/bin/env node
// The shared launcher owns the isolation boundary. Invoke from the KS root.
import { isAbsolute } from "node:path";
import { inputs, Refusal, requireCheck } from "./cloud/config.mjs";
import { serve } from "./cloud/host.mjs";
import { inspect } from "./cloud/reader.mjs";

const [action, option, state, ...extra] = process.argv.slice(2);
let phase = "arguments";
const step = (name) => {
  phase = name;
};
try {
  if (action === "--help") {
    console.log("node scripts/cloud.mjs serve|status|verify --state ABSOLUTE_TASK_DIRECTORY");
  } else {
    requireCheck(
      ["serve", "status", "verify"].includes(action) &&
        option === "--state" &&
        state &&
        isAbsolute(state) &&
        !extra.length,
      "KS_USAGE",
    );
    process.umask(0o077);
    step("private-state");
    if (action === "serve") {
      const controller = new AbortController();
      for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => controller.abort());
      await serve(inputs(state), controller.signal, step);
    } else {
      const result = await inspect(state, action === "verify", step);
      console.log(JSON.stringify({ ok: true, action, release: result.release }));
    }
  }
} catch (error) {
  // Do not report attacker-controlled SQL, HTTP responses, paths, tokens or environment values.
  const code = error instanceof Refusal ? error.message : "KS_CLOUD_FAILURE";
  console.error(JSON.stringify({ ok: false, phase, code }));
  process.exitCode = 1;
}
