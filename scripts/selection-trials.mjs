// Producer side. No access to evaluation labels, expected answers or prior runs.
import { request } from "../packages/knowledge-db/src/schema-workspace/directory.mjs";
import {
  select,
  rank,
  candidates,
  size,
  hash,
  verifyDirectory,
} from "../packages/knowledge-db/src/schema-workspace/selection.mjs";
import { decisionLab, double } from "./decision-lab.mjs";
import { AttemptLedger } from "../packages/host/src/knowledge-operation/attempt-ledger.mjs";
import { fixture } from "./schema-directory.mjs";
export const strategies = [
  "manual",
  "features",
  "objects",
  "fields",
  "hierarchy",
  "jev",
  "openai-decisions",
  "openai-responses",
];
const modelRoutes = strategies.slice(5);
// Scripted operator vocabulary. Search before explicitly opening the returned handles.
const manualTerms = [
  ["revision_kind", "history"],
  ["known", "history"],
  ["limit", "limit"],
  ["identifier", "identifier"],
  ["relationship", "relationship"],
  ["claim", "claim"],
  ["digest", "digest"],
  ["altitude", "altitude"],
];
export function predicates(directory) {
  return candidates(directory).map((c, i) => ({
    feature: c.feature,
    member: c.id,
    question: { id: `p${i}`, text: `Relevant to this task? ${c.description}` },
  }));
}
export async function decide(directory, task, route, trace, { reverse = false, cap = 8, partial = false } = {}) {
  const rows = predicates(directory);
  if (reverse) rows.reverse();
  const selected = new Set();
  const ledger = new AttemptLedger(cap);
  // Same lexical stand-in for all providers. No learned judgment.
  const known = new Set(rank(directory, task.query).rows.map((r) => r.description));
  for (let i = 0; i < rows.length; i += 32) {
    if (trace.batches.length >= cap) throw Error("INCOMPLETE_BUDGET");
    const group = rows.slice(i, i + 32);
    const payload = { state: task.query, questions: group.map((c) => c.question) };
    const lab = decisionLab({
      id: `${task.mission}/${task.stage}/${task.question}/${i}`,
      route,
      payload,
      ledger,
      reference: route === "openai-responses",
      send(arm, data) {
        const raw = double(arm, data, (q) => (known.has(q.text.slice("Relevant to this task? ".length)) ? 0.9 : 0.1));
        if (partial && i === 32) raw.body.answers.pop();
        return raw;
      },
    });
    const batch = { offset: i, count: group.length, input: hash(payload), inputTokens: size(payload) };
    trace.batches.push(batch);
    const result = await lab.run(lab.input);
    const positives = [];
    for (const r of result.results) {
      if (r.choice ?? r.probability >= 0.5) {
        const member = group.find((c) => c.question.id === r.id);
        selected.add(member.feature);
        positives.push(r.id);
      }
    }
    Object.assign(batch, { receipt: hash(result), outputTokens: size(result), positives });
  }
  return directory.features.filter((f) => selected.has(f.id)).map((f) => f.id);
}
export async function trial(task, strategy, directory) {
  const trace = {
    id: task.id,
    strategy,
    batches: [],
    chosen: [],
    expanded: [],
    lookups: 0,
    inputTokens: 0,
    outputTokens: 0,
  };
  try {
    trace.catalog = directory.catalog;
    const input = request(directory, task);
    trace.input = hash(input);
    if (task.condition === "revoked") fixture(task.role, { grant: { read: false } });
    if (task.condition === "stale") fixture(task.role, { head: "changed" });
    if (task.condition === "edited") {
      const data = structuredClone(directory);
      data.features[0].title = "altered";
      verifyDirectory(data);
    }
    trace.lookups++;
    trace.inputTokens = size(input);
    if (task.ambiguous) throw Error("AMBIGUOUS");
    let ids;
    if (modelRoutes.includes(strategy)) {
      ids = await decide(directory, task, strategy, trace);
    } else if (strategy === "manual") {
      const query =
        manualTerms
          .filter(([term]) => task.query.toLowerCase().includes(term))
          .map(([, word]) => word)
          .join(" ") || task.query;
      const first = select(directory, "schema.search", { ...input, query });
      trace.manualQuery = query;
      trace.considered = first.items.map((item) => item.id);
      ids = first.items.filter((item) => item.id === item.matched).map((item) => item.id);
    } else {
      const { rows, dropped } = rank(
        directory,
        task.query,
        strategy === "hierarchy" ? "fields" : strategy,
        strategy === "hierarchy",
      );
      ids = [...new Set(rows.map((r) => r.feature))];
      if (dropped.length) trace.dropped = dropped;
    }
    const shortlist = directory.features
      .filter((f) => ids.includes(f.id))
      .map((f) => ({ id: f.id, handle: f.handle, summary: f.summary }));
    trace.chosen = ids;
    trace.outputTokens = size(shortlist);
    if (!ids.length) throw Error("ABSTAIN");
    if (trace.outputTokens > Math.min(task.budget, 1500)) throw Error("NARROW_SELECTION");
    trace.lookups++;
    trace.inputTokens += size({ ...input, ids });
    const { slices, receipt } = select(directory, "schema.slice", { ...input, ids });
    trace.outputTokens += size({ slices, receipt });
    if (trace.outputTokens > task.budget) throw Error("NARROW_SELECTION");
    trace.receipt = { ...receipt, strategy: `${strategy}@1` };
    trace.slices = slices.map((s) => s.sliceHash);
    trace.expanded = slices.map((s) => directory.features.find((f) => f.slice.sliceHash === s.sliceHash).id);
    return { trace, slices, shortlist };
  } catch (e) {
    if (
      !["FORBIDDEN", "HEAD_MISMATCH", "INVALID_BUNDLE", "AMBIGUOUS", "ABSTAIN", "NARROW_SELECTION"].includes(e.message)
    )
      throw e;
    trace.stop = e.message;
    return { trace, slices: [], shortlist: [] };
  }
}
