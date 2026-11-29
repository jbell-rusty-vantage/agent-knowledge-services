import { scopedTools } from "../../../lib/contract-runtime";
export default scopedTools("graph-steward", [
  "capture_record",
  "graph_cypher",
  "graph_cypher_delete",
  "graph_plan",
  "graph_read",
  "ledger_read",
  "list_artifacts",
  "read_artifact",
  "report_schema_gap",
  "save_artifact",
]);
