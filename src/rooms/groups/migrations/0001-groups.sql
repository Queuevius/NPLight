-- Group accounts.
create table if not exists groups_groups (
  id text primary key,
  name text not null,
  about text not null,
  owner_id text not null,
  join_mode text not null check (join_mode in ('open', 'request')),
  created_at timestamptz not null default now()
);

-- Who is in each group, and who has asked to join.
create table if not exists groups_members (
  group_id text not null references groups_groups (id) on delete cascade,
  person_id text not null,
  status text not null check (status in ('member', 'requested')),
  joined_at timestamptz not null default now(),
  primary key (group_id, person_id)
);

create index if not exists groups_members_person_idx on groups_members (person_id);
