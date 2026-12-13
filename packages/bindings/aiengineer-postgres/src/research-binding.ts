import { PostgresResearchBinding as SharedStore } from "@aiengineer/knowledge-host/component-postgres";
import type { ComponentDatabase } from "./client.js";

/** Preserve the K05 constructor default at the named boundary. */
export class PostgresResearchBinding extends SharedStore {
  constructor(
    db: ComponentDatabase,
    binding = "aiengineer-postgres",
    options: ConstructorParameters<typeof SharedStore>[2] = {},
  ) {
    super(db, binding, { ...options, application: "ai-engineer" });
  }
}
