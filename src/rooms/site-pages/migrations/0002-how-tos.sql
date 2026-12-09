-- The How Tos page's entries (the body is formatted text), as the old site's master admins
-- wrote them. The page lists them oldest first.
create table if not exists site_pages_how_tos (
  id text primary key,
  title text not null default '',
  body text not null default '',
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);
