-- Topics inside a group: talk threads, each with replies under it.
create table if not exists topics_topics (
  id text primary key,
  group_id text not null,
  person_id text not null,
  parent_id text references topics_topics (id) on delete cascade,
  body text not null,
  at timestamptz not null default now(),
  edited_at timestamptz
);
create index if not exists topics_topics_group_idx on topics_topics (group_id, at desc);
