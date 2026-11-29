import { defineTool } from "eve/tools";
import { z } from "zod";

export const search_evidence_chunks = defineTool({
  description: "Search the host-configured local evidence index. Returns candidate source locators and passages for checking against the original document.",
  inputSchema: z.object({ query: z.string().min(3).max(350) }),
  async execute({ query }) {
    const token = process.env.EVE_LOCAL_EVIDENCE_TOKEN;
    if (!token) return { ok: false, error: "LOCAL_EVIDENCE_INDEX_UNCONFIGURED" };
    const res = await fetch("http://127.0.0.1:14021/search", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(30_000),
      headers: { "content-type": "application/json", authorization: "Bearer " + token },
      body: JSON.stringify({ query }),
    });
    if (!res.ok) return { ok: false, error: "LOCAL_EVIDENCE_SEARCH_" + res.status };
    return res.json();
  },
});
