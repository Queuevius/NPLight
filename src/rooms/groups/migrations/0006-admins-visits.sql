-- Members the owner has made admins of the group: they answer requests to be let in, invite people,
-- edit the group's details and run its tasks. Only the owner makes admins or destroys the group.
alter table groups_members add column if not exists admin boolean not null default false;

-- When each person last opened a group's page (at), and the visit before that (before_at),
-- so the Overview can mark what is new since they were last there.
create table if not exists groups_visits (
  group_id text not null references groups_groups (id) on delete cascade,
  person_id text not null,
  at timestamptz not null default now(),
  before_at timestamptz,
  primary key (group_id, person_id)
);
