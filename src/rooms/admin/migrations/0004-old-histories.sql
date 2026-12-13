-- needpedia.org's own admin history (the old AdminHistory records), copied by
-- tools/import-admin-histories.ts so master admins see what admins did before NP Light. Like
-- the admin record, add-only: the database refuses changes and removals. The words shown on a
-- person's Admin History are worked out when copied: lead (after the admin's name), the link's
-- words and address (empty when the old thing is gone) and tail.
create table if not exists admin_old_histories (
  id text primary key,
  old_number bigint not null,
  person_id text not null,
  action text not null default '',
  target_type text not null default '',
  target_id text not null default '',
  message text not null default '',
  ip_address text not null default '',
  lead text not null default '',
  link_text text not null default '',
  link_href text not null default '',
  tail text not null default '',
  at timestamptz not null,
  updated_at timestamptz not null
);

create index if not exists admin_old_histories_person on admin_old_histories (person_id, at);

create or replace function admin_old_histories_refuse() returns trigger
language plpgsql as $$
begin
  raise exception 'the old admin history is add-only';
end;
$$;

drop trigger if exists admin_old_histories_no_change on admin_old_histories;
create trigger admin_old_histories_no_change
  before update -- changes and removals both refused
    or delete on admin_old_histories
  for each row execute function admin_old_histories_refuse();

drop trigger if exists admin_old_histories_no_truncate on admin_old_histories;
create trigger admin_old_histories_no_truncate
  before truncate on admin_old_histories
  for each statement execute function admin_old_histories_refuse();
