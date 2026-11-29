import { createHash } from "node:crypto";
import { defineTool } from "eve/tools";
import { z } from "zod";
import { currentMissionId } from "./mission";
import { getText, putText } from "./store";

/**
 * Knowledge Services verification, through its published CLI contract (`knowledge-verify`, packed by
 * `apps/verification-executor` `pack:sandbox` and installed in every sandbox). Evidence enters only
 * through capture; a claim's quote must resolve to exactly one occurrence in its capture
 * (`text_quote`, normalization none). Captures are mirrored to the mission store so the lead and the
 * graph steward can read them and build snapshot/locator declarations from them.
 */

type Ctx = { getSandbox: () => Promise<{ run: (o: { command: string; env?: Record<string, string> }) => Promise<{ exitCode: number; stdout: string; stderr: string }> }> };

const STORE = "/workspace/.verification-store";

export async function kv(ctx: Ctx, args: string, env: Record<string, string> = {}) {
  const sandbox = await ctx.getSandbox();
  const r = await sandbox.run({ command: `knowledge-verify ${args}`, env: { VERIFY_STORE_DIR: STORE, ...env } });
  let json: any = null;
  try {
    json = JSON.parse(r.stdout);
  } catch {
    json = { raw: r.stdout.slice(0, 2000) };
  }
  return { exitCode: r.exitCode, json, stderr: r.stderr.slice(0, 1500) };
}

export const captureIdFor = (key: string) => `c-${createHash("sha256").update(key).digest("hex").slice(0, 16)}`;

async function mirror(ctx: Ctx, captureId: string, record: any) {
  const prefix = `missions/${currentMissionId()}/captures/${captureId}`;
  const read = await kv(ctx, `read ${captureId} --offset 0 --length 400000`);
  const text = typeof read.json?.text === "string" ? read.json.text : typeof read.json?.content === "string" ? read.json.content : null;
  await putText(`${prefix}.json`, JSON.stringify(record, null, 2), "application/json");
  if (text) await putText(`${prefix}.md`, text, "text/markdown; charset=utf-8");
}

function summarize(record: any) {
  return {
    captureId: record.captureId,
    title: record.title,
    finalUrl: record.finalUrl,
    capturedAt: record.capturedAt,
    captureMethod: record.captureMethod,
    sourceKind: record.sourceKind,
    chars: record.characters,
    contentDigest: record.contentArtifact?.digest ?? record.contentDigest,
  };
}

export const capture_url = defineTool({
  description:
    "Capture a web page or API URL into Knowledge Services custody (immutable snapshot with content digest). Every claim you record must cite a captureId and a quote from that capture. HTML is converted to markdown. Returns the captureId.",
  inputSchema: z.object({ url: z.string().url(), captureId: z.string().regex(/^[a-z0-9][a-z0-9._-]{2,80}$/).optional() }),
  async execute({ url, captureId }, ctx) {
    const id = captureId ?? captureIdFor(url);
    const existing = await getText(`missions/${currentMissionId()}/captures/${id}.json`);
    const r = await kv(ctx as unknown as Ctx, `capture "$CAP_URL" --run ${currentMissionId()} --capture-id ${id} --method https_get`, { CAP_URL: url });
    if (r.exitCode !== 0 || r.json?.error) {
      if (existing && String(r.json?.error ?? "").includes("CAPTURE_ID")) return { ok: true, ...summarize(JSON.parse(existing)), note: "already captured" };
      return { ok: false, error: r.json?.error ?? r.stderr, hint: "For pages that need JavaScript use the browser tools, then capture_document with the page text; for APIs fetch JSON with the source tools and capture_document it." };
    }
    await mirror(ctx as unknown as Ctx, id, r.json);
    return { ok: true, ...summarize(r.json) };
  },
});

export const capture_document = defineTool({
  description:
    "Capture a document you hold or can download: registry JSON from trial_get, PubMed/Europe PMC XML or full text, a page's text read with the browser, or a PDF by URL (downloaded and converted in the sandbox). Always give the canonical sourceUri. Returns the captureId.",
  inputSchema: z.object({
    sourceUri: z.string().url(),
    content: z.string().optional().describe("Text or JSON to capture verbatim"),
    downloadUrl: z.string().url().optional().describe("A file to download into the sandbox and capture (PDF, DOCX, CSV, JSON, HTML)"),
    filename: z.string().regex(/^[A-Za-z0-9._-]+$/).describe("e.g. NCT01234567.json, paper.pdf, page.md"),
    captureId: z.string().regex(/^[a-z0-9][a-z0-9._-]{2,80}$/).optional(),
  }),
  async execute({ sourceUri, content, downloadUrl, filename, captureId }, ctx) {
    if (!content && !downloadUrl) return { ok: false, error: "give content or downloadUrl" };
    const c = ctx as unknown as Ctx;
    const sandbox = await c.getSandbox();
    const id = captureId ?? captureIdFor(`${sourceUri}#${filename}`);
    const path = `/workspace/inbox/${id}-${filename}`;
    await sandbox.run({ command: "mkdir -p /workspace/inbox" });
    if (content) {
      await (sandbox as any).writeTextFile({ path, content });
    } else {
      const dl = await sandbox.run({ command: `curl -sSL --max-time 90 -A "Mozilla/5.0 (research agent)" -o "${path}" "$DL_URL"`, env: { DL_URL: downloadUrl! } });
      if (dl.exitCode !== 0) return { ok: false, error: `download failed: ${dl.stderr.slice(0, 400)}` };
    }
    let r = await kv(c, `capture-file "${path}" --run ${currentMissionId()} --capture-id ${id} --source-uri "$SRC"`, { SRC: sourceUri });
    let conversion = "executor";
    if ((r.exitCode !== 0 || r.json?.error) && /\.pdf$/i.test(filename)) {
      // The executor converts PDFs through Firecrawl parse; without a working key, fall back to pdftotext and say so.
      const txt = `${path}.txt`;
      const p = await sandbox.run({ command: `pdftotext -layout "${path}" "${txt}"` });
      if (p.exitCode === 0) {
        r = await kv(c, `capture-file "${txt}" --run ${currentMissionId()} --capture-id ${id} --source-uri "$SRC" --media-type text/plain`, { SRC: sourceUri });
        conversion = "pdftotext-fallback";
      }
    }
    if (r.exitCode !== 0 || r.json?.error) return { ok: false, error: r.json?.error ?? r.stderr };
    await mirror(c, id, { ...r.json, conversion });
    return { ok: true, conversion, ...summarize(r.json) };
  },
});

export const locate_quote = defineTool({
  description:
    "Check that a quote occurs exactly once in a capture (the Knowledge Services deterministic gate). status resolved = usable as evidence; ambiguous = lengthen the quote (suggestions given); not_found = the claim is not supported by that capture.",
  inputSchema: z.object({ captureId: z.string(), quote: z.string().min(8).max(600) }),
  async execute({ captureId, quote }, ctx) {
    const r = await kv(ctx as unknown as Ctx, `locate ${captureId} "$Q"`, { Q: quote });
    return r.json;
  },
});

export const search_capture = defineTool({
  description: "Search inside a capture for a phrase; returns offsets and context so you can quote exactly.",
  inputSchema: z.object({ captureId: z.string(), query: z.string().min(2), limit: z.number().int().min(1).max(20).default(5) }),
  async execute({ captureId, query, limit }, ctx) {
    return (await kv(ctx as unknown as Ctx, `search ${captureId} "$Q" --limit ${limit}`, { Q: query })).json;
  },
});

export const read_capture = defineTool({
  description: "Read a window of a capture's text (offset/length in characters).",
  inputSchema: z.object({ captureId: z.string(), offset: z.number().int().min(0).default(0), length: z.number().int().min(200).max(30_000).default(8000) }),
  async execute({ captureId, offset, length }, ctx) {
    return (await kv(ctx as unknown as Ctx, `read ${captureId} --offset ${offset} --length ${length}`)).json;
  },
});

/** Runs the gate for a claim during ledger_record. */
export async function gateClaim(ctx: Ctx, captureId: string | undefined, quote: string | undefined) {
  if (!captureId || !quote) return { status: "no_capture" as const };
  const r = await kv(ctx, `locate ${captureId} "$Q"`, { Q: quote });
  return {
    status: (r.json?.status ?? "error") as string,
    occurrenceCount: r.json?.occurrenceCount,
    selectedContentDigest: r.json?.selectedContentDigest,
    firstOffset: r.json?.firstOffset,
  };
}
