-- Email templates: the wording of the emails the site sends, one row per template. The old
-- site's admin Email Templates page listed these with their name, subject and body.
create table if not exists email_wording_templates (
  id text primary key,
  name text not null,
  subject text not null,
  body text not null,
  at timestamptz not null default now()
);
