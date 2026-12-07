-- How each person wants to hear about each kind of notice: off, the bell only, the bell and an
-- email right away, or the bell and a daily email. No row means the bell only.
create table if not exists notifications_choices (
  person_id text not null,
  kind text not null,
  how text not null check (how in ('off', 'bell', 'instant', 'daily')),
  primary key (person_id, kind)
);

-- When each person's daily email goes out, as hours and minutes (UTC).
create table if not exists notifications_daily (
  person_id text primary key,
  at_time text not null default '10:00'
);
