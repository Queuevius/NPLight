-- Follows across servers. core_federation_follows: people here following someone on another
-- server (pending until that server says yes). core_federation_followers: people on other
-- servers following someone here (always said yes to, as the old site did).
create table if not exists core_federation_follows (
  follow_id text primary key,
  name text not null,
  actor_url text not null,
  status text not null default 'pending',
  made_at timestamptz not null default now(),
  unique (name, actor_url)
);
create index if not exists core_federation_follows_name on core_federation_follows (name, made_at desc);
create table if not exists core_federation_followers (
  name text not null,
  actor_url text not null,
  inbox text not null,
  made_at timestamptz not null default now(),
  primary key (name, actor_url)
);
