-- The number a post had on the old site (needpedia.org), kept when it was imported, so the
-- old address with that number opens the same post here.
alter table posts_posts add column if not exists old_number bigint;

create unique index if not exists posts_posts_old_number_idx on posts_posts (old_number);
