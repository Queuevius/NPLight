-- Receptionist alerts and shut-off (LNP39). For each situation (a message taken, a suspicious
-- question, someone new asking, a flood of questions): send it to the phone app or not, and
-- whether the receptionist turns itself off until its person checks. The bell and email choice
-- for each situation is kept with the other notice choices.
create table if not exists assistants_reception_alerts (
  person_id text not null,
  kind text not null,
  phone boolean not null default false,
  stop boolean not null default false,
  primary key (person_id, kind)
);

-- When a receptionist turned itself off, and why, until its person switches it back on.
alter table assistants_receptionists add column if not exists stopped_at timestamptz;
alter table assistants_receptionists add column if not exists stopped_why text not null default '';
