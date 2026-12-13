# ingestion/claim @ 20261120120000
Check claim support
{"feature":"claim","version":1,"schemaHead":"20261120120000","profile":"ai-engineer@1.1.0-lab","profileHash":"sha256:6a09f0cbd976ba86120bd82aa894bbb624cbe483c6612c4cbbcd3d4f6ddf92c3","binding":"aiengineer-postgres@2.0.0","sources":["document"],"decision":"Check claim support","reads":["evidence.claim_support"],"companions":["capture and locator"],"warning":"No placement recipe qualified.","write":null,"proof":"scripted lab only"}
evidence.claim(id:uuid, tenant_id:uuid, claim_type:text, statement:text, structured:jsonb?, status:evidence.claim_status, composite:boolean, atomized_from_id:uuid?, producer_attempt_id:uuid?, superseded_by_id:uuid?, created_by_receipt_id:uuid?, created_at:timestamp with time zone, updated_at:timestamp with time zone, relationship_id:uuid?, producer_origin_digest:text?)
evidence.claim_support(claim_id:uuid) — Segment and occurrence support rows for one claim
Workflow → Mission Control
User identity → Product service