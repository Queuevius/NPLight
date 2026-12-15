-- LNP34: files a person attaches for their BCB to read (Word, LibreOffice, PDF, text and saved
-- web pages). Only their words are kept, not the file. Each one is one of the BCB's reads in
-- that chat: it shows under What I read and can be greyed like the rest. A file goes with its
-- message.
create table if not exists assistants_docs (
  id text primary key,
  message_id text not null references assistants_messages (id) on delete cascade,
  thread_id text not null,
  name text not null,
  kind text not null,
  words text not null,
  size integer not null,
  at timestamptz not null default now()
);
create index if not exists assistants_docs_thread_idx on assistants_docs (thread_id);
