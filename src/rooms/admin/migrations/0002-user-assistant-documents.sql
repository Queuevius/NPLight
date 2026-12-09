-- The documents the AI helper writes for people (the old site's UserAssistantDocument
-- records): a title, a description, a change log, the file itself (a PDF) and who it is for.
-- The old master admin dashboard listed them with New, Edit and Destroy.
create table if not exists admin_user_assistant_documents (
  id text primary key,
  title text not null default '',
  description text not null default '',
  change_log text not null default '',
  file_type text not null default '',
  file_key text,
  person_id text,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);
