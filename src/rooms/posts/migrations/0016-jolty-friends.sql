-- Everyone Jolty has made friends with once (LNP50d). Someone who unfriends Jolty stays on
-- this list, so Jolty never befriends them again.
create table if not exists posts_jolty_friends (
  person_id text primary key,
  at timestamptz not null default now()
);
