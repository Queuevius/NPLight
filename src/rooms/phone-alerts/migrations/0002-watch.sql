-- More for each alert: what only master admins see (who, and why) and a link to look.
alter table phone_alerts_events add column if not exists detail text not null default '';
alter table phone_alerts_events add column if not exists link text not null default '';

-- Writing the AI already checked, with a short mark of its words, so an unchanged post is not
-- checked again.
create table if not exists phone_alerts_checked (
  item text primary key,
  mark text not null,
  at timestamptz not null default clock_timestamp()
);
