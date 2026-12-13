-- 1.2.0 lab companion. Transaction and password provisioning belong to the installer.
-- Apply only to a fresh paired lab, never as a migration in the 2.7.0 release.
create role ks_path_login login noinherit;
create role ks_path_writer nologin;
grant knowledge_verification_reader, ks_path_writer to ks_path_login;
create schema ks_path;
revoke all on schema ks_path from public;
grant usage on schema ks_path to ks_path_writer;
create table ks_path.installation (
 singleton boolean primary key default true check(singleton),
 version text not null check(version = '1.2.0'), digest text not null check(digest ~ '^sha256:[a-f0-9]{64}$'),
 installation_id uuid not null
);
create table ks_path.event (
 seq bigint generated always as identity primary key,
 tenant uuid not null,
 project text not null check(length(project) between 1 and 128),
 actor text not null,
 request_id text not null check(length(request_id) between 1 and 128),
 event_id uuid unique not null,
 operation text not null,
 subject text not null,
 fingerprint text not null check(fingerprint ~ '^sha256:[a-f0-9]{64}$'),
 purpose text not null,
 origin jsonb not null,
 pin text not null check(pin ~ '^sha256:[a-f0-9]{64}$'),
 data jsonb not null,
 response jsonb not null,
 recorded_at timestamptz not null default clock_timestamp(),
 unique(tenant,project,actor,request_id)
);
create index event_subject on ks_path.event(tenant,project,subject,seq);
create index event_watermark on ks_path.event(tenant,project,operation,seq);
alter table ks_path.event enable row level security;
alter table ks_path.event force row level security;
create policy path_scope on ks_path.event to ks_path_writer
 using(tenant = nullif(current_setting('app.tenant_id',true),'')::uuid
 and project = current_setting('ks.project',true));
grant select on ks_path.installation to ks_path_writer;
grant select,insert on ks_path.event to ks_path_writer;
grant usage on sequence ks_path.event_seq_seq to ks_path_writer;
