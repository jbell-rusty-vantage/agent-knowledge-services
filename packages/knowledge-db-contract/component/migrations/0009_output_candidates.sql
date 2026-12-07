-- Restricted MC output custody. Registration does not publish a revision.
create table knowledge_verification.output_candidate (
  tenant_id uuid not null,
  candidate_id text not null,
  effect_key text not null,
  served_revision uuid not null,
  content_type text not null,
  producer text not null,
  origin jsonb not null,
  body bytea not null check (octet_length(body) between 1 and 32768),
  body_digest text not null check (body_digest ~ '^sha256:[0-9a-f]{64}$'),
  subject_entity text not null,
  assertions text[] not null check (cardinality(assertions) between 1 and 128),
  missing_assertions text[] not null,
  primary key (tenant_id,candidate_id),
  unique (tenant_id,served_revision),
  unique (tenant_id,effect_key),
  foreign key (tenant_id,effect_key) references knowledge_verification.effect(tenant_id,effect_key)
);
create trigger output_candidate_immutable before update or delete on knowledge_verification.output_candidate
  for each row execute function knowledge_verification.refuse_mutation();

-- Only the installation's authority provisions or revokes this grant. A producer cannot mint one.
create table knowledge_verification.output_candidate_reader (
  tenant_id uuid not null,
  candidate_id text not null,
  subject text not null,
  credential_ref text not null,
  primary key (tenant_id,candidate_id,subject,credential_ref),
  foreign key (tenant_id,candidate_id) references knowledge_verification.output_candidate
);
alter table knowledge_verification.output_candidate enable row level security;
alter table knowledge_verification.output_candidate force row level security;
alter table knowledge_verification.output_candidate_reader enable row level security;
alter table knowledge_verification.output_candidate_reader force row level security;
create policy tenant_scope on knowledge_verification.output_candidate
  using (tenant_id = knowledge_verification.current_tenant_id());
create policy tenant_scope on knowledge_verification.output_candidate_reader
  using (tenant_id = knowledge_verification.current_tenant_id());
grant insert, select on knowledge_verification.output_candidate to knowledge_verification_writer;
grant select on knowledge_verification.output_candidate, knowledge_verification.output_candidate_reader
  to knowledge_verification_reader;
