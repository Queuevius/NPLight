-- Which old version a restore brought back.
alter table versions_versions add column if not exists restored_from text;

-- People asking the admins to delete an old version, with their reason.
create table if not exists versions_delete_asks (
  id text primary key,
  version_id text not null,
  person_id text not null,
  reason text not null,
  open boolean not null default true,
  at timestamptz not null default now(),
  unique (version_id, person_id)
);
