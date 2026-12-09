-- Blocked IP addresses, as on the old site's admin Blocked IPs pages: an address that is
-- refused, with a note saying why. Admins add, change and remove them.
create table if not exists moderation_blocked_ips (
  id text primary key,
  ip text not null,
  note text not null default '',
  created_at timestamptz not null default now()
);
