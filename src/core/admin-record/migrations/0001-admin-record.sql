-- The admin record (rule 7). Add-only: the database itself refuses changes and removals.
-- Each entry carries the fingerprint of the one before it, so a changed entry shows.
create table if not exists core_admin_record (
  id text primary key,
  prev text not null unique,
  fingerprint text not null unique,
  person_id text not null,
  level text not null check (level in ('admin', 'master_admin')),
  through_assistant boolean not null default false,
  action text not null,
  target_id text,
  target_home text,
  note text not null default '',
  at timestamptz not null
);

create or replace function core_admin_record_refuse() returns trigger
language plpgsql as $$
begin
  raise exception 'the admin record is add-only';
end;
$$;

drop trigger if exists core_admin_record_no_change on core_admin_record;
create trigger core_admin_record_no_change
  before update or delete on core_admin_record
  for each row execute function core_admin_record_refuse();

drop trigger if exists core_admin_record_no_truncate on core_admin_record;
create trigger core_admin_record_no_truncate
  before truncate on core_admin_record
  for each statement execute function core_admin_record_refuse();
