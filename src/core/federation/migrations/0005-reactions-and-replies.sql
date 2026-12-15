-- Likes and boosts: the ones other servers send about posts here, and the likes people here send
-- (a vyybe on a post kept for the Fediverse feed, its actor_url then an account here). Kept by
-- the activity address, so taking one back finds it.
create table if not exists core_federation_reactions (
  activity_id text primary key,
  object_id text not null,
  actor_url text not null,
  kind text not null check (kind in ('like', 'boost')),
  emoji text,
  at timestamptz not null default now()
);
create index if not exists core_federation_reactions_object on core_federation_reactions (object_id);
create index if not exists core_federation_reactions_actor on core_federation_reactions (actor_url);

-- Replies other servers send to posts here, and replies to those replies: the post here each
-- belongs to, so the rest of a conversation finds its way.
create table if not exists core_federation_replies (
  object_id text primary key,
  actor_url text not null,
  post_number text not null,
  at timestamptz not null default now()
);
create index if not exists core_federation_replies_actor on core_federation_replies (actor_url);

-- A short ID for each kept post, for the vyybe buttons and reply box under it.
alter table core_federation_posts
  add column if not exists short_id text generated always as (left(md5(object_id), 26)) stored;
create index if not exists core_federation_posts_short on core_federation_posts (short_id);
