-- Kinds of post: subject, problem, idea, quick share, or a layer on another post.
-- Deleting hides a post; an admin can bring it back.
alter table posts_posts add column if not exists post_type text not null default 'quick';
alter table posts_posts add column if not exists parent_id text;
alter table posts_posts add column if not exists layer_kind text;
alter table posts_posts add column if not exists deleted_at timestamptz;

create index if not exists posts_posts_parent_idx on posts_posts (parent_id, post_type);

-- Comments on posts. Deleting hides a comment rather than erasing it.
create table if not exists posts_comments (
  id text primary key,
  post_id text not null references posts_posts (id),
  person_id text not null,
  body text not null,
  at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists posts_comments_post_idx on posts_comments (post_id, at);
