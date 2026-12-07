-- The old site's Geomaxing posts: the place on the map each one is about.
alter table posts_posts add column if not exists lat double precision;
alter table posts_posts add column if not exists long double precision;
