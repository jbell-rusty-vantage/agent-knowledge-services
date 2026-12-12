import { knowledgeToolKinds, verificationSubmitTools } from "@aiengineer/knowledge-contracts";
import type { verificationToolSchemas } from "./tools/executors.js";

export const MCP_TOOL_CATALOG = knowledgeToolKinds;
export type McpToolName = keyof typeof MCP_TOOL_CATALOG;
export const VERIFICATION_MCP_TOOL_NAMES = verificationSubmitTools as readonly (keyof typeof verificationToolSchemas)[];
export const SYSTEM_MCP_TOOL_NAMES = Object.freeze(["knowledge_guide", "knowledge_describe"] as const);
export const FORBIDDEN_MCP_CAPABILITIES = Object.freeze([
  "raw_sql",
  "secret.read",
  "storage.list",
  "publication.approve",
  "publication.publish",
  "capability.admit",
]);
