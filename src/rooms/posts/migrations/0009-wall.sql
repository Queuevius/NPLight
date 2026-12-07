-- The old site's Wall: a Social media post someone put on another person's Wall.
alter table posts_posts add column if not exists posted_to text;
