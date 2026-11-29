import { installAgentBrowser } from "@eve/agent-browser/sandbox";
import { VercelSandbox } from "eve/sandbox/vercel";

/**
 * One prepared Vercel Sandbox template for the lead and specialists: agent-browser + Chromium,
 * and a Python statistics stack for trial appraisal (python3-stats tools/meta.py).
 */
export function researchEnvironment() {
  return VercelSandbox.environment({
    prepare: async (sandbox) => {
      await installAgentBrowser(sandbox);
      for (const command of [
        "sudo npm install -g --silent /workspace/vendor/knowledge-verify-0.1.0.tgz && knowledge-verify media-types >/dev/null",
        "sudo apt-get update -qq && sudo apt-get install -y -qq python3-venv poppler-utils",
        "python3 -m venv /workspace/.venv",
        '/workspace/.venv/bin/pip install -q "numpy>=2,<3" "scipy>=1.13" "pandas>=2.2" "statsmodels>=0.14" "pypdf>=5"',
        "sudo ln -sf /workspace/.venv/bin/python /usr/local/bin/python3-stats",
      ]) {
        const result = await sandbox.run({ command });
        if (result.exitCode !== 0) throw new Error(`${command}: ${result.stderr.slice(0, 2000)}`);
      }
    },
  });
}
