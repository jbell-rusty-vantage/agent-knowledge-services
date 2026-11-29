import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { get, list, put } from "@vercel/blob";

/**
 * Durable mission storage. On Vercel it is a private Blob store (BLOB_READ_WRITE_TOKEN);
 * in local development it is `.missions/` beside the project. Specs, the evidence ledger
 * and every deliverable live here, so nothing important depends on the model context or
 * the sandbox surviving compaction or idle stop.
 */

const useBlob = () => !process.env.EVE_LOCAL_STORE && Boolean(process.env.BLOB_READ_WRITE_TOKEN);
const localRoot = () => process.env.EVE_LOCAL_STORE ?? join(process.cwd(), ".missions");

function safePath(path: string): string {
  if (!/^[a-zA-Z0-9._/-]+$/.test(path) || path.includes("..")) throw new Error(`Unsafe store path: ${path}`);
  return path.replace(/^\/+/, "");
}

export async function putText(
  path: string,
  content: string,
  contentType = "text/plain; charset=utf-8",
): Promise<string> {
  const p = safePath(path);
  if (useBlob()) {
    const blob = await put(p, content, {
      access: "private",
      contentType,
      allowOverwrite: true,
      addRandomSuffix: false,
    });
    return blob.pathname;
  }
  const file = join(localRoot(), p);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, content, "utf8");
  return p;
}

export async function getText(path: string): Promise<string | null> {
  const p = safePath(path);
  if (useBlob()) {
    try {
      const res = await get(p, { access: "private", useCache: false });
      if (!res || !res.stream) return null;
      return await new Response(res.stream).text();
    } catch (err) {
      if (String(err).toLowerCase().includes("not found")) return null;
      throw err;
    }
  }
  try {
    return await readFile(join(localRoot(), p), "utf8");
  } catch {
    return null;
  }
}

export async function listPaths(prefix: string): Promise<{ path: string; size: number; uploadedAt?: string }[]> {
  const p = safePath(prefix);
  if (useBlob()) {
    const out: { path: string; size: number; uploadedAt?: string }[] = [];
    let cursor: string | undefined;
    do {
      const page = await list({ prefix: p, cursor, limit: 1000 });
      for (const b of page.blobs) out.push({ path: b.pathname, size: b.size, uploadedAt: b.uploadedAt.toISOString() });
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
    return out;
  }
  const out: { path: string; size: number }[] = [];
  async function walk(dir: string, rel: string) {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) await walk(join(dir, e.name), r);
      else out.push({ path: r, size: (await readFile(join(dir, e.name))).length });
    }
  }
  await walk(join(localRoot(), p), p.replace(/\/$/, ""));
  return out;
}

/** Appends one JSON line to a ledger file. Read-modify-write; ledgers are per mission and per writer. */
export async function appendJsonl(path: string, record: unknown): Promise<number> {
  const existing = (await getText(path)) ?? "";
  const next = `${existing}${JSON.stringify(record)}\n`;
  await putText(path, next, "application/x-ndjson");
  return next.split("\n").filter(Boolean).length;
}

export async function readJsonl<T = unknown>(path: string): Promise<T[]> {
  const text = (await getText(path)) ?? "";
  return text
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as T);
}
