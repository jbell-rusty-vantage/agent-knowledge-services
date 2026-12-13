import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { hash, select, refuse } from "./selection.mjs";
const bytes = (dir, file) => readFileSync(join(dir, file));
export function publish(dir, directory, task, expires) {
  mkdirSync(dir);
  const files = {};
  function add(name, value) {
    const data = typeof value === "string" ? value : JSON.stringify(value, null, 2);
    writeFileSync(join(dir, name), data, { flag: "wx" });
    files[name] = hash(data);
  }
  for (const [source, target] of [
    ["selection.mjs", "selection.mjs"],
    ["portable.mjs", "ks.mjs"],
  ])
    add(target, readFileSync(new URL(source, import.meta.url), "utf8").replaceAll("\r\n", "\n"));
  add("directory.json", directory);
  add("task.json", task);
  const links = directory.features.map((f, i) => {
    add(`${i}.md`, f.slice.text);
    return `- [${f.title}](${i}.md) · ${f.summary}`;
  });
  add(
    "README.md",
    [
      "# Authorized snapshot",
      "Node 24+. Verify code and manifest against the issuer's trusted hashes before running. Never use this copy for a current grant or effect. Copies cannot be recalled.",
      'node ks.mjs schema search "SDK limit change" --workspace . --pin <manifest-digest>',
      "node ks.mjs schema slice <handle> --workspace . --pin <manifest-digest>",
      "For another question provide the same --query text on expansion. --request accepts a JSON request. [Descriptions](directory.json)",
      ...links,
    ].join("\n\n"),
  );
  const manifest = JSON.stringify({ scope: directory.scope, catalog: directory.catalog, expires, files }, null, 2);
  writeFileSync(join(dir, "manifest.json"), manifest);
  return hash(manifest);
}
export function open(dir, pin, now = Date.now()) {
  const raw = bytes(dir, "manifest.json");
  if (hash(raw) !== pin) refuse("INVALID_BUNDLE");
  const m = JSON.parse(raw);
  if (!(Date.parse(m.expires) > now)) refuse("EXPIRED");
  const verified = new Map();
  for (const [name, digest] of Object.entries(m.files)) {
    const data = bytes(dir, name);
    if (hash(data) !== digest) refuse("INVALID_BUNDLE");
    verified.set(name, data);
  }
  return { directory: JSON.parse(verified.get("directory.json")), task: JSON.parse(verified.get("task.json")) };
}
if (import.meta.main) {
  try {
    const [group, verb, value, ...args] = process.argv.slice(2);
    const arg = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : undefined);
    if (group !== "schema" || !["search", "slice"].includes(verb) || args.includes("--current"))
      refuse("ONLINE_REQUIRED");
    const { directory, task } = open(arg("--workspace"), arg("--pin"));
    const input =
      value === "--request"
        ? JSON.parse(args[0])
        : verb === "search"
          ? { ...task, query: value }
          : { ...task, query: arg("--query") ?? task.query, ids: [value] };
    console.log(JSON.stringify(select(directory, `schema.${verb}`, input)));
  } catch (error) {
    console.error(error.code && error.code !== "ENOENT" ? error.code : "INVALID_BUNDLE");
    process.exitCode = 1;
  }
}
