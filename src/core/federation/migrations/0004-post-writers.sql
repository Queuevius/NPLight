-- The account that wrote a kept post, when it came through a group account sharing it, so
-- the writer's own changes and deletes still reach it.
alter table core_federation_posts add column if not exists author_url text;
