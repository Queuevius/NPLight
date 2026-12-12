-- The admin notices master admins write (the old site's AdminNotice records): a notice's words
-- and whether it is active. The old master admin dashboard listed them with New, Edit and
-- Destroy. The page lists them newest first.
create table if not exists admin_notices (
  id text primary key,
  notice text not null default '',
  active boolean not null default false,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);
