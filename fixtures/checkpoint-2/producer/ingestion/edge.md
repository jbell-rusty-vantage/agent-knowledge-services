# ingestion/edge @ 20261120120000
Inspect a relationship
{"feature":"edge","version":1,"schemaHead":"20261120120000","profile":"ai-engineer@1.1.0-lab","profileHash":"sha256:6a09f0cbd976ba86120bd82aa894bbb624cbe483c6612c4cbbcd3d4f6ddf92c3","binding":"aiengineer-postgres@2.0.0","sources":["document"],"decision":"Inspect a relationship","reads":["entity.relationships"],"companions":["capture and locator"],"warning":"No placement recipe qualified.","write":null,"proof":"scripted lab only"}
catalog.relationship(id:uuid, tenant_id:uuid, kind:text, from_entity_id:uuid, to_entity_id:uuid, qualifier:text, episode:integer, properties:jsonb, primary_claim_id:uuid?, k_from:bigint, k_to:bigint?, created_at:timestamp with time zone, closed_kind:text?, closed_reason:text?, closed_by_event_id:uuid?)
entity.relationships(entity_id:uuid, kind?:string,null, at?:timestamptz, k?:bigint, direction?:string) — Relationships touching one entity at a world time and knowledge seq
Workflow → Mission Control
User identity → Product service