-- The old group page remembers who was turned down and who left: neither can ask to join
-- again, only come back through an invitation.
alter table groups_members drop constraint if exists groups_members_status_check;
alter table groups_members add constraint groups_members_status_check
  check (status in ('member', 'requested', 'rejected', 'left'));

-- A layer group sits under the group it is a layer of.
alter table groups_groups add column if not exists parent_id text
  references groups_groups (id) on delete cascade;
create index if not exists groups_groups_parent_idx on groups_groups (parent_id);

-- Invitations sent by the owner of a group, and how each was answered.
create table if not exists groups_invites (
  group_id text not null references groups_groups (id) on delete cascade,
  person_id text not null,
  status text not null check (status in ('pending', 'accepted', 'rejected')),
  at timestamptz not null default now(),
  primary key (group_id, person_id)
);

-- What happened in a group, listed behind the bell on its page: someone asked to join,
-- joined, or left.
create table if not exists groups_notices (
  id text primary key,
  group_id text not null references groups_groups (id) on delete cascade,
  person_id text not null,
  kind text not null check (kind in ('asked', 'joined', 'left')),
  at timestamptz not null default now()
);
create index if not exists groups_notices_group_idx on groups_notices (group_id, at desc);

-- The group's logo picture, kept in the file store.
alter table groups_groups add column if not exists logo_key text;
alter table groups_groups add column if not exists logo_type text;
