-- LNP36b: chat types, as in the Nexus BCB. A chat can be a session of a thread (of_thread holds
-- the thread's key; the first session of the three built-in threads keeps its pin), a normal
-- chat, or a symposium (kind symp) where copies of the person's threads talk together.
alter table assistants_threads add column if not exists of_thread text not null default '';
alter table assistants_threads add column if not exists kind text not null default '';
-- Who said a message in a symposium: Composer, a thread copy, a side talk, a note.
alter table assistants_messages add column if not exists who text not null default '';
-- Threads people start themselves (New Thread), beside the three every BCB has.
create table if not exists assistants_bcb_threads (
  id text primary key,
  person_id text not null,
  title text not null,
  about text not null default '',
  at timestamptz not null default now()
);
