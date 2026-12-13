// Fresh process. Only an opaque reader grant, application, identifiers and bounded tasks arrive on stdin.
import { readFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import assert from "node:assert/strict";

const { url, application, tenant, token, requests } = JSON.parse(readFileSync(0, "utf8"));
assert.equal(new URL(url).hostname, "127.0.0.1");
const digest = (bytes) => `sha256:${createHash("sha256").update(bytes).digest("hex")}`;
async function send(path, data) {
  const r = await fetch(`${url}/knowledge/${path}`, {
    method: data ? "POST" : "GET",
    redirect: "error",
    headers: { authorization: `Bearer ${token}`, "x-tenant-id": tenant, "x-request-id": randomUUID() },
    body: data ? JSON.stringify(data) : undefined,
  });
  const result = await r.json();
  return { status: r.status, result };
}
const offer = await send("operations");
assert.equal(offer.status, 200);
assert.deepEqual(
  offer.result.operations.map((o) => o.id),
  ["retrieve.query"],
);
const query = async (name, params) => {
  const { status, result } = await send("db_read_intent", { application, name, params });
  if (status !== 200) return { error: result.code, reason: result.reason, status };
  assert.equal(result.omitted.rows, 0);
  return result.rows.map((row) => Object.fromEntries(result.columns.map((c, i) => [c, row[i]])));
};
const answers = [];
for (const { name, params } of requests) {
  const rows = await query(name, params);
  const openings = [];
  if (name === "review.bundle" && Array.isArray(rows)) {
    for (const row of rows) {
      const response = await query("review.source", {
        revision: params.revision,
        use: row.use,
        fragment: row.fragmentDigest,
        history: params.history,
      });
      assert(Array.isArray(response), JSON.stringify(response));
      const bytes = Buffer.from(
        response
          .map((p, i) => {
            assert.equal(p.page, i);
            return p.bytes;
          })
          .join(""),
        "base64",
      );
      assert.equal(digest(bytes), row.capture);
      const quote = bytes.subarray(row.start, row.end);
      assert.equal(digest(quote), row.quoteDigest);
      openings.push({ source: row.fragment, role: row.relation, quote: quote.toString("utf8"), capture: row.capture });
    }
  }
  answers.push({ name, params, rows, openings });
}
const refused = await send("ingest_submit", {});
assert.equal(refused.status, 403);
console.log(JSON.stringify({ answers, writer: refused.status }));
