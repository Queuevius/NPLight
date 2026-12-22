-- The servers this copy knows (LNP54): other Needpedia copies, the old site, and social media
-- servers a captain cut off. state linked means posts cross. cut is one captain's instant
-- off switch, on this copy only. followed is how this site's follow of that one stands.
create table if not exists network_servers (
  host text primary key,
  kind text not null check (kind in ('needpedia', 'old-site', 'social')),
  state text not null default 'apart' check (state in ('linked', 'apart')),
  cut boolean not null default false,
  cut_by text not null default '',
  cut_why text not null default '',
  followed text not null default 'no',
  follow_tries int not null default 0,
  next_follow timestamptz not null default now(),
  changed_at timestamptz not null default now()
);
-- On-off settings: social (whether this site talks to social media servers), on unless off.
create table if not exists network_settings (
  name text primary key,
  value text not null
);
-- What captains decide together: a server joining, parting or being removed. keeper is the copy
-- that counts the answers. waiting: the asked server hasn't said yes yet. agreed: it said yes
-- here and the keeper is about to open it. members: how many servers the asking side had.
create table if not exists network_asks (
  id text primary key,
  kind text not null check (kind in ('join', 'part', 'remove')),
  keeper text not null,
  subject text not null,
  other text not null default '',
  members int not null default 0,
  by_host text not null,
  by_name text not null,
  why text not null default '',
  state text not null check (state in ('waiting', 'agreed', 'open', 'yes', 'no')),
  going text[] not null default '{}',
  said text not null default '',
  opened_at timestamptz not null default now(),
  ends_at timestamptz not null,
  closed_at timestamptz
);
-- The servers asked, and how many captains each says it has (empty until it says).
create table if not exists network_ask_hosts (
  ask_id text not null references network_asks (id) on delete cascade,
  host text not null,
  capts int,
  primary key (ask_id, host)
);
-- Each captain's answer. started: the ones who asked or agreed first.
create table if not exists network_answers (
  ask_id text not null references network_asks (id) on delete cascade,
  host text not null,
  person text not null,
  name text not null,
  answer text not null,
  why text not null default '',
  at timestamptz not null default now(),
  primary key (ask_id, host, person)
);
-- Notes waiting to go to other copies, sent in order, tried again for two weeks.
create table if not exists network_out (
  id bigserial primary key,
  host text not null,
  note jsonb not null,
  tries int not null default 0,
  next_at timestamptz not null default now(),
  made_at timestamptz not null default now()
);
create index if not exists network_out_host on network_out (host, id);
