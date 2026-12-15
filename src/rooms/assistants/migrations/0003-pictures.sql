-- Pictures sent to Yvonne (LNP28): JPEG or PNG, kept in the copy's files under file_key, shown
-- in the chat to its owner and to admins who read chats. A message's pictures go with it.
create table if not exists assistants_pictures (
  id text primary key,
  message_id text not null references assistants_messages (id) on delete cascade,
  thread_id text not null,
  type text not null,
  size integer not null,
  file_key text not null,
  at timestamptz not null default now()
);
create index if not exists assistants_pictures_message_idx on assistants_pictures (message_id);
create index if not exists assistants_pictures_thread_idx on assistants_pictures (thread_id);
