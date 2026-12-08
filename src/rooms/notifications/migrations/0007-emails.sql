-- Emails waiting to go out for notices: right away, or in each person's daily email. A row
-- is kept once sent, with when, so the daily email knows when it last went.
create table if not exists notifications_emails (
  id text primary key,
  person_id text not null,
  kind text not null,
  text text not null,
  link text not null,
  how text not null check (how in ('instant', 'daily')),
  at timestamptz not null default clock_timestamp(),
  sent_at timestamptz,
  failed boolean not null default false
);

create index if not exists notifications_emails_waiting_idx on notifications_emails (how, sent_at);
create index if not exists notifications_emails_person_idx on notifications_emails (person_id, how, sent_at);
