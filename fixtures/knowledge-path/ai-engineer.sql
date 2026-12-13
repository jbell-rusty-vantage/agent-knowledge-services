-- The statement processor can call this single governed writer. It cannot insert any row directly.
create role ks_path_claim nologin;
grant usage on schema api to ks_path_claim;
grant execute on function api.record_claim(text,text,text,jsonb,jsonb,jsonb,jsonb,jsonb) to ks_path_claim;
create role ks_path_fetch nologin;
grant usage on schema util,acquisition to ks_path_fetch;
grant execute on function util.current_tenant_id() to ks_path_fetch;
grant select (id,tenant_id,origin_kind,origin_label,tool,tool_version,request_url,final_url,requested_at,completed_at,http_status,outcome,content_sha256,media_type,size_bytes,credits_used,cost_usd,failure_class,prior_capture_id) on acquisition.fetch to ks_path_fetch;
grant ks_path_claim, ks_path_fetch, app_reader to ks_path_login;
grant usage on schema api to ks_path_writer;
grant execute on function api.knowledge_head() to ks_path_writer;

-- Inspect the actual rows created by this function, including the native receipt and exact target list.
-- Roles that can run statements cannot read these tables or this projection.
create function ks_path.claim_rows(rid uuid) returns table(relation text, item jsonb)
language sql stable security definer set search_path='' as $$
 with receipt as (
  select r.* from orchestration.operation_receipt r
  join orchestration.operation_intent i on r.intent_id=i.id
  where r.id=rid and i.tenant_id=util.current_tenant_id()
   and i.payload->>'function'='api.record_claim'
 ), targets as (
  select t.* from orchestration.operation_receipt_target t join receipt r on r.id=t.receipt_id
  where t.tenant_id=util.current_tenant_id()
 ), claims as (
  select c.* from evidence.claim c join receipt r on r.id=c.created_by_receipt_id
  where c.tenant_id=util.current_tenant_id()
 )
 select 'orchestration.operation_intent',to_jsonb(i) from orchestration.operation_intent i join receipt r on i.id=r.intent_id
 union all select 'orchestration.operation_receipt',to_jsonb(r) from receipt r
 union all select 'orchestration.operation_receipt_target',to_jsonb(t) from targets t
 union all select 'evidence.claim',to_jsonb(c) from claims c
 union all select 'evidence.locator',to_jsonb(l) from evidence.locator l join targets t on t.target_table='locator' and t.action='created' and t.target_id=l.id::text where l.tenant_id=util.current_tenant_id()
 union all select 'evidence.claim_evidence_link',to_jsonb(e) from evidence.claim_evidence_link e join claims c on c.id=e.claim_id where e.tenant_id=util.current_tenant_id()
$$;
revoke all on function ks_path.claim_rows(uuid) from public;
grant execute on function ks_path.claim_rows(uuid) to ks_path_writer;
grant usage on schema temporal to ks_path_writer;
grant execute on function temporal.lock_knowledge_head(bigint) to ks_path_writer;
