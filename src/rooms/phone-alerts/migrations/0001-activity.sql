-- How busy NP Light is, for the master admin Activity page and the phone alerts.
-- One sample a minute, kept two weeks: people on the site, robots, and the machine's load.
create table if not exists phone_alerts_samples (
  at timestamptz primary key default clock_timestamp(),
  people integer not null default 0,
  robots integer not null default 0,
  pages integer not null default 0,
  busy integer not null default 0,
  memory integer not null default 0,
  swap integer not null default 0,
  disk integer not null default 0,
  old_people integer
);

-- What happened, for the phone app to tell Tony: each row is one alert, numbered in order.
create table if not exists phone_alerts_events (
  n bigint generated always as identity primary key,
  at timestamptz not null default clock_timestamp(),
  kind text not null,
  level integer not null default 0,
  people integer not null default 0,
  said text not null default ''
);

-- Small remembered values: the level now, which warnings are on, the old site's last report.
create table if not exists phone_alerts_state (
  name text primary key,
  value text not null default ''
);
