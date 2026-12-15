-- LNP33: what the BCB read. Each answer keeps the list of notes it was given (its reads), so the
-- person can open them under the answer. A read the BCB (or the person) greyed out stops being
-- sent in that chat until it's un-greyed. Greyed messages and reads carry the BCB's short note.
alter table assistants_messages add column if not exists junk_note text not null default '';

create table if not exists assistants_reads (
  message_id text not null references assistants_messages (id) on delete cascade,
  key text not null,
  title text not null default '',
  primary key (message_id, key)
);

create table if not exists assistants_read_greys (
  thread_id text not null references assistants_threads (id) on delete cascade,
  key text not null,
  note text not null default '',
  at timestamptz not null default now(),
  primary key (thread_id, key)
);
