-- Site announcements, as on the old site's announcements table: what is new on the site,
-- with a type (new, update, fix), a name, a description and when it was published.
create table if not exists notifications_announcements (
  id text primary key,
  announcement_type text not null,
  name text not null,
  description text not null,
  published_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
