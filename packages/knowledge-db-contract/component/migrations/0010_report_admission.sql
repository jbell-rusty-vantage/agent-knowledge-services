-- Revision-bound report admissions. Preceding restricted candidates remain immutable and readable.
alter table knowledge_verification.output_candidate add column evidence jsonb;
create table knowledge_verification.report_capture(
  tenant_id uuid not null, output_revision uuid not null, candidate_id text not null,
  effect_key text not null, claims_revision uuid not null, claims bytea not null,
  primary key(tenant_id,output_revision), unique(tenant_id,effect_key),
  foreign key(tenant_id,candidate_id) references knowledge_verification.output_candidate,
  foreign key(tenant_id,effect_key) references knowledge_verification.effect(tenant_id,effect_key)
);
create trigger report_capture_immutable before update or delete on knowledge_verification.report_capture
  for each row execute function knowledge_verification.refuse_mutation();
alter table knowledge_verification.report_capture enable row level security;
alter table knowledge_verification.report_capture force row level security;
create policy tenant_scope on knowledge_verification.report_capture using(tenant_id=knowledge_verification.current_tenant_id());
grant insert,select on knowledge_verification.report_capture to knowledge_verification_writer;
grant select on knowledge_verification.report_capture to knowledge_verification_reader;
