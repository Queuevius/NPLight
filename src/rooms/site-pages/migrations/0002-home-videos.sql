-- The home page's videos, as the old site's master admins wrote them: a title and the video's
-- address, shown on the home page. The master admin list shows them oldest first.
create table if not exists site_pages_home_videos (
  id text primary key,
  title text not null default '',
  url text not null default '',
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);
