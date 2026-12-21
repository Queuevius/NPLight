-- Jolty, the mascot account (LNP50): one post a day on something Tony did that Jolty has not
-- covered yet. Each line is one thing to cover. source is built (a build session), post (one of
-- Tony's own public posts here) or added (typed on the Jolty page). key keeps each thing once.
-- covered_at is set once Jolty posted on it (post_id is that post); skipped ones are left out.
create table if not exists posts_jolty (
  id text primary key,
  source text not null,
  key text not null unique,
  words text not null,
  day text not null default '',
  made_at timestamptz not null default now(),
  covered_at timestamptz,
  post_id text,
  skipped boolean not null default false
);
create index if not exists posts_jolty_open_idx on posts_jolty (made_at)
  where covered_at is null and not skipped;

-- Jolty's settings, one a line: person (the account's ID), on (yes or no), last (the day of
-- the last daily post, in Portland time).
create table if not exists posts_jolty_state (
  name text primary key,
  value text not null
);
