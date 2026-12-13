# ingestion/digest @ 20261120120000
Inspect an anchored digest
{"feature":"digest","version":1,"schemaHead":"20261120120000","profile":"ai-engineer@1.1.0-lab","profileHash":"sha256:6a09f0cbd976ba86120bd82aa894bbb624cbe483c6612c4cbbcd3d4f6ddf92c3","binding":"aiengineer-postgres@2.0.0","sources":["document"],"decision":"Inspect an anchored digest","reads":["content.document_digest"],"companions":["capture and locator"],"warning":"No placement recipe qualified.","write":null,"proof":"scripted lab only"}
content.document_digest(id:uuid, tenant_id:uuid, document_version_id:uuid, scope:text, scope_node_id:uuid?, focus_entity_id:uuid?, digest_schema_version:text, producer_identity:text, producer_kind:text, transformation_run_id:uuid?, lifecycle:text, created_at:timestamp with time zone)
Workflow → Mission Control
User identity → Product service