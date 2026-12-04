-- What each person gave each post. Rating, Lol and like are separate, so one never clears another.
create table if not exists reactions_given (
  post_id text not null,
  person_id text not null,
  score smallint check (score between 0 and 5),
  lol boolean not null default false,
  liked boolean not null default false,
  primary key (post_id, person_id)
);

-- Flags waiting for an admin, and ones already looked at.
create table if not exists reactions_flags (
  id text primary key,
  post_id text not null,
  person_id text not null,
  reason text not null,
  open boolean not null default true,
  at timestamptz not null default now()
);

create index if not exists reactions_flags_open_idx on reactions_flags (open, at desc);
