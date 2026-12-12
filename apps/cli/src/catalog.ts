import { readFileSync } from "node:fs";
import { CatalogClient, KnowledgeClient } from "@aiengineer/knowledge-client";
import {
  commandName,
  contractPin,
  operationSummary,
  registry,
  OperationContextSchema,
  UuidSchema,
} from "@aiengineer/knowledge-contracts";
import { KsUsageError, type KsIo } from "./io.js";
import { resolveKsCommand } from "./ks-commands.js";

export const generatedCommands = new Map(
  registry.flatMap((r) => {
    const command = commandName(r);
    return command ? [[command.slice(3), r] as const] : [];
  }),
);

export function canonicalCommand(argv: readonly string[]) {
  const [verb, operation] = argv;
  if (verb === "operation" && ["cancel", "retry", "reconcile"].includes(operation!)) return "operation.control";
  if (
    verb === "about" ||
    (verb === "guide" && operation?.startsWith("workspace")) ||
    (verb === "describe" && operation && /^(operation:[^.]+\.|refusal:)/.test(operation))
  )
    return `system.${verb}`;
  return generatedCommands.get(`${verb} ${operation}`)?.id;
}
export async function runCatalogCommand(
  argv: readonly string[],
  io: KsIo,
  send: typeof fetch,
  delegate: (argv: readonly string[]) => Promise<number>,
) {
  const id = canonicalCommand(argv)!;
  const row = registry.find((r) => r.id === id)!;
  const flags = argv.slice(["about", "guide", "describe"].includes(argv[0]!) ? 1 : 2);
  if (flags.includes("--help") || flags.includes("-h")) {
    io.stdout(
      (id === "operation.control" ? `ks operation ${argv[1]}` : commandName(row)) +
        " — " +
        operationSummary(row) +
        "\nRequired input: " +
        (contractPin(id).input.required ?? []).join(", ") +
        "\n",
    );
    return 0;
  }
  const alias =
    id === "operation.control"
      ? `knowledge operation ${argv[1]}`
      : row.bindings
          .flatMap((b) => b.cli)
          .find((s) => s.startsWith("ks "))
          ?.slice(3);
  const local = alias && resolveKsCommand(alias.split(" "))?.command.profile === "local";
  if (local) {
    const args = [...flags];
    const index = args.indexOf("--profile");
    if (index >= 0) {
      if (args[index + 1] !== "local") throw new KsUsageError("command requires local profile");
      args.splice(index, 2);
    }
    return delegate([...alias.split(" "), ...args]);
  }
  const args = [...flags];
  const take = (key: string) => {
    const i = args.indexOf(key);
    if (i === -1) return undefined;
    const value = args[i + 1];
    if (!value || value.startsWith("--")) throw new KsUsageError(`missing ${key}`);
    args.splice(i, 2);
    return value;
  };
  const requestId = take("--request-id") ?? crypto.randomUUID();
  if (!/^[a-zA-Z0-9._-]{1,128}$/.test(requestId)) throw new KsUsageError("invalid request id");
  const profile = take("--profile");
  const host = take("--host") ?? row.bindings[0]?.host ?? "platform";
  if (host !== "executor" && host !== "platform" && host !== "jev") throw new KsUsageError("unknown host");
  const executor = host === "executor";
  const url =
    take("--url") ??
    take("--base-url") ??
    (executor ? io.env.KNOWLEDGE_EXECUTOR_URL : host === "jev" ? io.env.KNOWLEDGE_JEV_URL : io.env.KNOWLEDGE_API_URL);
  const token = io.env.KNOWLEDGE_API_TOKEN;
  const tenant = take("--tenant") ?? io.env.KNOWLEDGE_TENANT_ID;
  const json = take("--json");
  if (json) args.push("--input", readFileSync(json === "-" ? 0 : json, "utf8"));
  if (profile && !["remote", "local"].includes(profile)) throw new KsUsageError("unknown profile");
  const remote = profile === "remote" || (!profile && (Boolean(url) || row.verb !== "system"));
  if (remote && (!url || !token)) throw new KsUsageError("remote URL and bearer required");
  if (!remote && row.verb !== "system") throw new KsUsageError("command unavailable locally");
  const finish = (body: unknown, status = 200) => {
    (status >= 400 ? io.stderr : io.stdout)(`${JSON.stringify(body)}\n`);
    io.stderr(`request: ${requestId}\n`);
    return status < 400 ? 0 : status === 403 ? 3 : status >= 500 ? 4 : 1;
  };
  if (id === "operation.control" && argv[1] === "cancel") {
    const context = OperationContextSchema.parse(JSON.parse(take("--context") ?? "null"));
    const operationId = UuidSchema.parse(take("--operation-id") ?? args.shift());
    if (context.operationId !== operationId || args.length || (tenant && tenant !== context.tenantId))
      throw new KsUsageError("operation or tenant mismatch");
    const client = new KnowledgeClient({ baseUrl: url!, getAccessToken: () => token!, fetch: send });
    return finish(await client.cancelOperation(operationId, context));
  }
  if (alias && row.verb !== "system" && (id !== "operation.status" || args.includes("--context"))) {
    if (tenant && args.includes("--context") && JSON.parse(args[args.indexOf("--context") + 1]!).tenantId !== tenant)
      throw new KsUsageError("tenant mismatch");
    return delegate([...alias.split(" "), ...args, "--base-url", url!]);
  }
  if (remote && !tenant) throw new KsUsageError("tenant required");
  const client = new CatalogClient(
    remote ? { host, url: url!, token: token!, tenant: tenant!, fetch: send } : undefined,
  );
  const raw = take("--input");
  const input: Record<string, unknown> = raw ? JSON.parse(raw) : {};
  if (!raw) {
    if (id === "system.about") {
      input.topic = take("--topic") ?? "catalog";
      const limit = take("--limit"),
        after = take("--after"),
        query = take("--query") ?? args.shift();
      if (limit) input.limit = Number(limit);
      if (after) input.after = after;
      if (query) input.query = query;
    } else if (id === "system.describe") input.ref = take("--ref") ?? args.shift();
    else if (id === "system.guide") input.topic = take("--topic") ?? args.shift() ?? "workspace";
    else if (id === "operation.status") input.operationId = UuidSchema.parse(take("--operation-id") ?? args.shift());
  }
  if (args.length) throw new KsUsageError("unexpected argument");
  const result = await client.call(id, input, requestId);
  return finish(result.body, result.status);
}
