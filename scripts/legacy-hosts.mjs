// The six private envelope routes stay separate from the operations carried inside K01.
export const protocol = [
  ["invoke", "POST", "invoke", "knowledge_operation_invoke"],
  ["protocol", "GET", "describe"],
  ["invocation", "GET", "operations/:id", "knowledge_operation_get"],
  ["invocation_cancel", "POST", "operations/:id/cancel", "knowledge_operation_cancel"],
  ["effect_receipt", "GET", "receipts/:key", "knowledge_receipt_get"],
  ["invocation_artifact", "GET", "artifacts/:id"],
].map(([name, method, path, tool]) => ({
  id: `protocol.${name}`,
  api: [`${method} /knowledge-operation/v2/${path}`],
  mcp: tool ? [tool] : [],
  cli: [],
}));
export const jev = [
  ["decide"],
  ["submit", "POST /v1/jev/jobs"],
  ["batch", "POST /v1/jev/batches"],
  ["list", "GET /v1/jev/jobs"],
  ["get", "GET /v1/jev/jobs/:id"],
  ["cancel", "POST /v1/jev/jobs/:id/cancel"],
  ["workers"],
].map(([name, route]) => ({
  id: `jev.${name}`,
  api: route ? [route] : [],
  mcp: name === "decide" ? [] : [`jev_${name}`],
  cli: [name],
}));
export const executorRoutes = {
  verify_register_artifact: ["POST /artifacts"],
  verify_capture_file: ["POST /captures"],
  verify_supported_media_types: ["GET /media-types"],
  verify_get_artifact: ["GET /artifacts/:artifactId"],
  verify_list_captures: ["GET /captures"],
};
