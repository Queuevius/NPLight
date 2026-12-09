-- The AI helper's documents: PDFs the helper can be pointed at, each with a title, a
-- description, a change log, the file's type and the person who added it. Copied from the
-- old site's user_assistant_documents.
create table if not exists assistants_documents (
  id text primary key,
  title text not null default '',
  description text not null default '',
  change_log text not null default '',
  file_name text not null default '',
  file_url text not null default '',
  file_type text not null default '',
  person_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
