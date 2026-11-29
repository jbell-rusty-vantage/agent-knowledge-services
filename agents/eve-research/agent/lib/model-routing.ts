import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { customProvider, gateway, type LanguageModel } from "ai";
import { anthropic } from "eve/models/anthropic";
import { openai } from "eve/models/openai";
import { ModelId } from "./contract-schema.ts";
import type { MissionSpec } from "./mission-schema.ts";

export const nativeAnthropicId = (id: string) => id.replace(/^anthropic\//, "").replace(/\./g, "-");

// An opaque, durable ID is the only model value Eve serializes for a dynamic child.
// The same canonical model can be used on both billing paths in a single worker.
export function contractModelId(model: MissionSpec["model"]): string {
  return model.route?.startsWith("direct-") ? `${model.id}:ks-direct` : model.id;
}

export function leadModel(model: MissionSpec["model"]) {
  if (model.route === "direct-openai") return openai(model.id);
  if (model.route === "direct-anthropic") return anthropic(nativeAnthropicId(model.id));
  return model.id;
}

const installed = Symbol.for("belllabs.eve.model-provider");
function installModelRoutes() {
  const previous = globalThis.AI_SDK_DEFAULT_PROVIDER;
  if (previous && Reflect.get(previous, installed)) return;
  const models: Record<string, LanguageModel> = {};

  // Eve 1.3's dev login broker yields to a custom AI SDK default provider. Capture
  // its ordinary Gateway models first so existing /login sessions retain their transport.
  // Hosted workers use standard Gateway OIDC or their configured AI_GATEWAY_API_KEY.
  let devGateway: ((id: string) => ReturnType<typeof gateway.languageModel> | undefined) | undefined;
  if (process.env.EVE_DEV === "1" && !previous) {
    const require = createRequire(import.meta.url);
    const transport = resolve(dirname(require.resolve("eve")), "internal/model-auth/transport.js");
    devGateway = require(transport).localGatewayModel;
  }
  for (const id of ModelId.options) {
    const local = devGateway?.(id);
    if (local) models[id] = local;
    const route = id.startsWith("openai/") ? "direct-openai" : id.startsWith("anthropic/") ? "direct-anthropic" : undefined;
    if (route) {
      const choice = { id, route, reasoning: "provider-default" } as const;
      models[contractModelId(choice)] = leadModel(choice);
    }
  }
  const router = customProvider({ languageModels: models, fallbackProvider: previous ?? gateway });
  Object.defineProperty(router, installed, { value: true });
  globalThis.AI_SDK_DEFAULT_PROVIDER = router;
}

// Authored modules are loaded independently in Eve model-call and replay workers.
// Install a fixed table per worker. Mission resolution never mutates this table.
installModelRoutes();
