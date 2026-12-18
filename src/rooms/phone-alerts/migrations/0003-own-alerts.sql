-- Alerts for one person (LNP39), such as their receptionist's: empty person_id is the master
-- admin's site-wide alert. Each person gets their own key to read only their own alerts.
alter table phone_alerts_events add column if not exists person_id text;
create index if not exists phone_alerts_events_person on phone_alerts_events (person_id, n);

create table if not exists phone_alerts_keys (
  person_id text primary key,
  key text not null unique,
  made_at timestamptz not null default now()
);
