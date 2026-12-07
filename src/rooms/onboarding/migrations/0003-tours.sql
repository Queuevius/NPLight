-- Tours: a tutorial as a series of pages, each with words the AI helper says there. Listed tours
-- show on /tutorials for anyone to find; the AI helper makes unlisted ones for one person.
create table if not exists onboarding_tours (
  id text primary key,
  title text not null,
  listed boolean not null default false,
  person_id text,
  made_by text not null default 'admin',
  at timestamptz not null default clock_timestamp()
);

create table if not exists onboarding_tour_steps (
  tour_id text not null references onboarding_tours (id) on delete cascade,
  n integer not null,
  address text not null,
  words text not null default '',
  primary key (tour_id, n)
);

-- The tour each person is on now, and which step.
create table if not exists onboarding_on_tour (
  person_id text primary key,
  tour_id text not null references onboarding_tours (id) on delete cascade,
  step integer not null default 1,
  since timestamptz not null default clock_timestamp()
);
