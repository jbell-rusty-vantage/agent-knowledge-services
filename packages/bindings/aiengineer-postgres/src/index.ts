// K05: AI Engineer PostgreSQL binding over the knowledge_verification component.
export * from "./client.js";
export * from "@aiengineer/knowledge-host/component-postgres";
export { PostgresResearchBinding } from "./research-binding.js";

export * from "./seal-keys.js";
// Its K01 backend registration (Sprint OC R5): the component backend both PostgreSQL bindings compose from, the native
// ingestion apply port and `BACKEND`.
export * from "./component-backend.js";
export * from "./ingestion-apply.js";
export * from "./read-intent-port.js";
export * from "./backend.js";
export * from "./report-projection.js";
export * from "./schema-projection.js";
export * from "./domain-ports.js";
