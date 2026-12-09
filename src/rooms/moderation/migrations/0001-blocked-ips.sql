-- The blocked IP list, as on the old site's admin Blocked IPs pages. Each row is one address
-- that is not allowed to reach the site, with the reason an admin gave.
create table if not exists moderation_blocked_ips (
  id text primary key,
  ip_address text not null,
  reason text not null default '',
  at timestamptz not null default now()
);
