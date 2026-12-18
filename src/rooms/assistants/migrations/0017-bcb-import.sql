-- Chats copied to a BCB (LNP39): source names where each came, such as nexus:ID for a
-- chat on its person's Nexus, so a changed chat replaces its copy instead of adding another.
alter table assistants_threads add column if not exists source text not null default '';
create index if not exists assistants_threads_source on assistants_threads (person_id, source);

-- Each person's key for a program on their own computer that sends chats over.
create table if not exists assistants_import_keys (
  person_id text primary key,
  key text not null unique,
  made_at timestamptz not null default now()
);
