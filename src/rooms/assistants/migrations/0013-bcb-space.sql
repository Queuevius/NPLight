-- LNP37: each person's own small space for pages and files their BCB writes. The bytes live
-- in the copy's files (key assistants/space/ID); this holds the name and size, to count use.
create table if not exists assistants_space_files (
  id text primary key,
  person_id text not null,
  name text not null,
  bytes integer not null,
  type text not null,
  at timestamptz not null default now(),
  unique (person_id, name)
);
