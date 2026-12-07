-- When each person began tracking each post, for the old Tracking page.
alter table notifications_tracks add column if not exists at timestamptz not null default now();
