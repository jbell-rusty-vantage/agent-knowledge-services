// Local bridge at the embedding port. One JSON request and receipt per line; stdout includes vectors.
import { createInterface } from "node:readline";
import { createEmbeddingAdapterFromEnvironment } from "../../dist/index.js";

const adapter = createEmbeddingAdapterFromEnvironment(process.env);
for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  try {
    const request = JSON.parse(line);
    if (line.length > 160_000 || request.inputs.length > 128) throw new Error("LOCAL_BATCH_LIMIT");
    const receipt = await adapter.embedMany({ ...request, maxRetries: 0, timeoutMs: 25_000 });
    console.log(JSON.stringify({ ok: true, receipt }));
  } catch (error) {
    console.log(JSON.stringify({ ok: false, error: String(error.message).slice(0, 300) }));
  }
}
