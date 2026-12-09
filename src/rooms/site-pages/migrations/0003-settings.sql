-- The site-wide settings, as the old site's master admins wrote them: whether accounts and posts
-- are frozen, and the nuclear note shown in place of the site. The old site kept one record.
create table if not exists site_pages_settings (
  id text primary key,
  freeze_accounts_activity boolean not null default false,
  freeze_posts_activity boolean not null default false,
  active_nuclear_note boolean not null default false,
  nuclear_note text not null default '',
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);
