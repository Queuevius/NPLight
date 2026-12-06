-- The admin Posts pages, as on the old site. When an admin last brought a deleted post back,
-- and when an admin destroyed one for good (it stays hidden and can't be brought back).
alter table posts_posts add column if not exists restore_at timestamptz;
alter table posts_posts add column if not exists purged_at timestamptz;

-- Each time a post was deleted: who did it and the old site's reason line.
create table if not exists posts_deletions (
  id text primary key,
  post_id text not null,
  person_id text not null,
  reason text not null,
  at timestamptz not null default now()
);

create index if not exists posts_deletions_post_idx on posts_deletions (post_id);
