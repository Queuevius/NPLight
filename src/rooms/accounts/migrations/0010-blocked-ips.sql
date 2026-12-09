-- The IP addresses an admin has blocked, as on the old site's Blocked IPs list. The old site
-- also cleared the failed sign-in tries of a blocked address; this copy keeps no such list.
create table if not exists accounts_blocked_ips (
  id text primary key,
  ip text not null unique,
  created_at timestamptz not null default now()
);
