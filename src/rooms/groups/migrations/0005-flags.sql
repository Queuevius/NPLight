-- Flags on groups, as the old Group List's flag button: one per person per group, with a reason,
-- open until an admin looks at it.
create table if not exists groups_flags (
  id text primary key,
  group_id text not null,
  person_id text not null,
  reason text not null,
  open boolean not null default true,
  at timestamptz not null default now()
);

create index if not exists groups_flags_group_idx on groups_flags (group_id, person_id);
