-- The old site's tutorial pop-up: a tutorial's link is the page it pops up on, Show turns it on,
-- and each person sees it once. Changing a tutorial shows it to everyone again, as on the old site.
alter table onboarding_tutorials add column if not exists show boolean not null default true;
alter table onboarding_tutorials add column if not exists updated_at timestamptz not null default now();

create table if not exists onboarding_seen (
  person_id text not null,
  tutorial_id text not null,
  seen_at timestamptz not null default clock_timestamp(),
  primary key (person_id, tutorial_id)
);
