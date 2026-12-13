import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  canonicalJson,
  digestBytes,
  digestCanonical as hash,
} from "../packages/knowledge-operation-protocol/src/canonical.ts";
import { CandidateInput } from "../packages/host/src/knowledge-operation/output-candidate.ts";
import { candidateReplay } from "./replay-candidate.mjs";
import { requireCheck as check } from "./evidence-selection.mjs";

export function scratch() {
  const root = resolve("../../.artifacts/tmp/ks-checkpoint4");
  mkdirSync(root, { recursive: true });
  return mkdtempSync(join(root, "proof-"));
}
export async function bounds() {
  const results = [];
  for (const version of [1, 2]) {
    const input = {
      contentType: `ai-engineer:evidence_report@${version}`,
      outputRevision: "00000000-0000-4000-8000-000000000004",
      ...(version === 1 ? { facets: { subject_entity: "ORB-R1" } } : { facets: { topic: "sdk-limit" } }),
    };
    for (const [count, extra, expected] of [
      [0, 0, "INVALID_ENVELOPE"],
      [1, 0, "restricted_candidate"],
      [128, 0, "restricted_candidate"],
      [129, 0, "INVALID_ENVELOPE"],
      [1, 1, "BUDGET_EXHAUSTED"],
    ]) {
      const assertions = Array.from({ length: count }, (_, i) => `a${i}`);
      const request = {
        ...input,
        body: "é".repeat(16384) + "a".repeat(extra),
        assertions,
        ...(version === 2 ? { evidence: assertions.map((assertion, i) => ({ assertion, span: `s${i}` })) } : {}),
      };
      assert.equal(CandidateInput.safeParse({ ...request, manifest: "unexpected" }).success, false);
      let result;
      try {
        const { receipt, judge, writes } = await candidateReplay(request, 128);
        assert.equal(receipt.details.changeDigest, hash(request));
        assert.equal(receipt.details.servedRevision, input.outputRevision);
        result = { outcome: receipt.details.state, receipt: receipt.digest, judge, writes };
      } catch (error) {
        if (!error.error?.code) throw error;
        result = { outcome: error.error.code };
      }
      assert.equal(result.outcome, expected);
      results.push({ version, count, bytes: Buffer.byteLength(request.body), ...result });
    }
  }
  return results;
}

// Disposable repository with fixed tree, author and timestamps. Never execute supplied patches.
export function patchReplay(dir) {
  const cwd = join(dir, "code");
  mkdirSync(cwd);
  const env = {
    ...process.env,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: "NUL",
    GIT_AUTHOR_DATE: "2026-05-04T00:00:00Z",
    GIT_COMMITTER_DATE: "2026-05-04T00:00:00Z",
  };
  const run = (program, args, input) =>
    execFileSync(program, args, { cwd, env, input, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
  const git = (...args) =>
    run("git", [
      "-c",
      "core.autocrlf=false",
      "-c",
      "user.name=Lab",
      "-c",
      "user.email=lab@example.invalid",
      ...args,
    ]).trim();
  git("init", "--quiet", "--initial-branch=fixture");
  const file = "sum.mjs",
    base = "export const sum = (a,b) => a-b;\n";
  const test =
    "import assert from 'node:assert/strict'; import {sum} from './sum.mjs'; assert.equal(sum(2,3),5); console.log('2 + 3 = 5');\n";
  writeFileSync(join(cwd, file), base);
  writeFileSync(join(cwd, "test.mjs"), test);
  git("add", "--", file, "test.mjs");
  git("commit", "--quiet", "-m", "Isolated arithmetic fixture");
  const commit = git("rev-parse", "HEAD");
  const patch = `--- a/sum.mjs\n+++ b/sum.mjs\n@@ -1 +1 @@\n-${base}+export const sum = (a,b) => a+b;\n`;
  const locator = { base: commit, patch: digestBytes(patch), file, hunk: "@@ -1 +1 @@" };
  const apply = (bytes) => {
    check(git("rev-parse", "HEAD") === locator.base && digestBytes(bytes) === locator.patch, "PATCH_CHANGED");
    run("git", ["apply", "--check", "-"], bytes);
    run("git", ["apply", "-"], bytes);
  };
  assert.throws(() => run(process.execPath, ["test.mjs"]), /AssertionError/);
  assert.throws(() => apply(patch.replace("a+b", "b-a")), /PATCH_CHANGED/);
  apply(patch);
  const verification = {
    test: digestBytes(test),
    result: run(process.execPath, ["test.mjs"]).trim(),
    fileDigest: digestBytes(readFileSync(join(cwd, file))),
    exit: 0,
  };
  assert.equal(verification.result, "2 + 3 = 5");
  return {
    form: "code_change",
    locator,
    patch,
    test,
    verification,
    claim: verification.result,
    evidence: hash({ locator, verification }),
  };
}
export function receipts(code) {
  const effect = {
    operation: "lab.verify",
    target: code.locator.base,
    input: code.locator.patch,
    effectKey: hash(["verify", code.locator]),
    evidence: code.evidence,
  };
  const issue = (observed) => {
    check(observed.disposition === "committed", "EFFECT_UNCONFIRMED");
    const { disposition, ...identity } = observed;
    check(hash(identity) === hash(effect), "EFFECT_CONFLICT");
    return { form: "receipt", ...identity, disposition, receipt: hash(observed) };
  };
  for (const disposition of ["queued", "uncertain"])
    assert.throws(() => issue({ ...effect, disposition }), /EFFECT_UNCONFIRMED/);
  assert.throws(() => issue({ ...effect, target: "other", disposition: "committed" }), /EFFECT_CONFLICT/);
  return {
    simulated: true,
    refusals: ["queued", "uncertain", "target swap"],
    success: issue({ ...effect, disposition: "committed" }),
  };
}
export function compatibility() {
  const source = "Capacity will reach 40 units.";
  const assess = (statement, revision) => {
    const match = /^Capacity will reach (\d+) units\.$/.exec(source);
    const supported = match && statement === `The supplier forecasts capacity of ${match[1]} units.`;
    const body = digestBytes(statement);
    const ledger = {
      body,
      span: [0, statement.length],
      assertion: `capacity/${revision}`,
      use: "forecast attribution",
      capture: digestBytes(source),
      speaker: "supplier",
      horizon: null,
    };
    const bundle = hash({ body, ledger: hash(ledger) });
    return {
      statement,
      revision,
      ledger,
      bundle,
      assessment: {
        bundle,
        author: "fixture-auditor",
        disposition: supported ? "attribution only" : "hold",
        basis: supported ? "Forecast with no stated horizon" : "Capacity forecast does not establish a shipment",
      },
    };
  };
  const failed = assess("40 units shipped.", 1),
    corrected = assess("The supplier forecasts capacity of 40 units.", 2);
  assert.equal(failed.assessment.disposition, "hold");
  assert.equal(corrected.assessment.disposition, "attribution only");
  assert.notEqual(failed.bundle, corrected.bundle);
  const draft = { form: "text", contract: "transient-heading@1", text: "# Questions", assertions: [] };
  const allow = (d) => d.contract === "transient-heading@1" && d.text === "# Questions" && !d.assertions.length;
  assert.ok(allow(draft) && !allow({ ...draft, contract: "report@1" }) && !allow({ ...draft, text: failed.statement }));
  return {
    source,
    failed,
    corrected,
    needsReview: ["shipment estimate", "dependent model"],
    nonClaim: { ...draft, digest: digestBytes(canonicalJson(draft)), delivery: false },
  };
}
