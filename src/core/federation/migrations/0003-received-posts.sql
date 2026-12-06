-- Posts from people followed on other servers, kept as they arrive (and the newest few read
-- once when a follow is said yes to), for the Fediverse feed. The words are cleaned the same
-- way as every post here before they are kept.
create table if not exists core_federation_posts (
  object_id text primary key,
  actor_url text not null,
  author text not null,
  content text not null,
  url text not null,
  hashtags text[] not null default '{}',
  published timestamptz not null,
  got_at timestamptz not null default now()
);
create index if not exists core_federation_posts_actor on core_federation_posts (actor_url, published desc);
