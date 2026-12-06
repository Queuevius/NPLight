-- The AI helper's chats: each chat belongs to a signed-in person or to a visitor (kept by the
-- ID in their browser). Chats copied over keep the old guest token instead.
create table if not exists assistants_threads (
  id text primary key,
  person_id text,
  visitor_id text,
  old_guest text,
  assistant text not null default '',
  title text not null default '',
  last_message text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists assistants_threads_person_idx on assistants_threads (person_id, updated_at desc);
create index if not exists assistants_threads_visitor_idx on assistants_threads (visitor_id, updated_at desc);

create table if not exists assistants_messages (
  id text primary key,
  thread_id text not null references assistants_threads (id) on delete cascade,
  role text not null,
  body text not null,
  ip text not null default '',
  at timestamptz not null default now(),
  -- Keeps messages saved in the same moment in the order they were saved.
  n bigserial
);
create index if not exists assistants_messages_thread_idx on assistants_messages (thread_id, at, n);

-- AI credits left: one line per person (p and their ID) or visitor (v and their ID).
create table if not exists assistants_credits (
  holder text primary key,
  credits integer not null,
  updated_at timestamptz not null default now()
);

-- The instructions each AI helper is given, every version kept; one active version per helper.
create table if not exists assistants_prompts (
  id text primary key,
  helper text not null,
  version integer not null,
  body text not null,
  active boolean not null default false,
  at timestamptz not null default now(),
  unique (helper, version)
);
