import type { KnowledgeSqlClient } from "@aiengineer/knowledge-db";

export type SqlClient = KnowledgeSqlClient;
export type BoundedRole =
  | "knowledge_verification_reader"
  | "knowledge_verification_writer"
  | "knowledge_verification_reviewer";
export interface ComponentTransactions {
  transaction<T>(
    scope: { tenantId: string; role: BoundedRole; readOnly?: boolean },
    work: (client: SqlClient) => Promise<T>,
  ): Promise<T>;
}
export type ComponentDatabase = ComponentTransactions;
