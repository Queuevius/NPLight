-- The site's tutorials, as the old site's admins wrote them: a name (the old "link") and the
-- formatted text shown under it.
create table if not exists onboarding_tutorials (
  id text primary key,
  link text not null default '',
  content text not null default '',
  at timestamptz not null default now()
);
