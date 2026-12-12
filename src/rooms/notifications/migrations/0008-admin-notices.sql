-- Admin notices: messages the old site's master admin sent to admins, one row per notice. The
-- old site's admin_notifications rows are these; the master admin Admin Notifications page
-- lists them with their message, who they are for, and when they were made.
create table if not exists notifications_admin_notices (
  id text primary key,
  message text not null,
  person_id text,
  at timestamptz not null default now()
);
