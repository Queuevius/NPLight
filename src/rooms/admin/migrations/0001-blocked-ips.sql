-- Blocked IPs, as on the old site's Admin Area: an address that may not reach the site,
-- with the person who blocked it and when. The old page listed these rows and let an admin
-- add, change or remove one.
create table if not exists admin_blocked_ips (
  id text primary key,
  address text not null,
  person_id text,
  created_at timestamptz not null default now()
);
