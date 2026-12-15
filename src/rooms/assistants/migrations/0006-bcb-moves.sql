-- LNP32: the BCB's own moves. A message it greyed out (no longer needed) fades on the
-- person's screen and isn't sent to the AI again, until they un-grey it.
alter table assistants_messages add column if not exists junk boolean not null default false;

-- Stop: the browser names each message it sends (ask); pressing Stop records that name here,
-- and the answer for it is thrown away and not charged.
create table if not exists assistants_stops (
  ask text primary key,
  holder text not null,
  at timestamptz not null default now()
);

-- Give Feedback under a chat: how it's going, in the person's own words. The master admin
-- reads them on the AI feedback page.
create table if not exists assistants_feedback (
  id text primary key,
  thread_id text,
  holder text not null,
  person_id text,
  assistant text not null default '',
  rating text not null default '',
  words text not null default '',
  at timestamptz not null default now()
);
create index if not exists assistants_feedback_at on assistants_feedback (at desc);
