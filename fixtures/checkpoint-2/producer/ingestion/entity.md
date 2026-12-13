# ingestion/entity @ 20261120120000
Resolve an identifier
{"feature":"entity","version":1,"schemaHead":"20261120120000","profile":"ai-engineer@1.1.0-lab","profileHash":"sha256:6a09f0cbd976ba86120bd82aa894bbb624cbe483c6612c4cbbcd3d4f6ddf92c3","binding":"aiengineer-postgres@2.0.0","sources":["document"],"decision":"Resolve an identifier","reads":["entity.resolve"],"companions":["capture and locator"],"warning":"No placement recipe qualified.","write":null,"proof":"scripted lab only"}
catalog.entity(id:uuid, tenant_id:uuid, kind:text, display_name:text, slug:text, summary:text?, lifecycle:text, merged_into_id:uuid?, projection_knowledge_seq:bigint?, created_by_receipt_id:uuid, created_at:timestamp with time zone, updated_at:timestamp with time zone, attributes:jsonb)
entity.resolve(text:string) — Find entities by name, alias, or identifier
Workflow → Mission Control
User identity → Product service