-- Receptionists (LNP38): the outward part of a person's BCB that other people can ask. Off until
-- the person turns it on; their sheet says what it may share, if anything.
create table if not exists assistants_receptionists (
  person_id text primary key,
  on_now boolean not null default false,
  sheet text not null default '',
  updated_at timestamptz not null default now()
);

-- Each conversation someone has with a receptionist. The owner sees every one.
create table if not exists assistants_reception_chats (
  id text primary key,
  owner_id text not null,
  asker text not null,
  asker_person text,
  asker_name text not null default '',
  ip text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists assistants_reception_chats_owner
  on assistants_reception_chats (owner_id, updated_at desc);
create index if not exists assistants_reception_chats_asker
  on assistants_reception_chats (owner_id, asker);

create table if not exists assistants_reception_messages (
  id text primary key,
  chat_id text not null,
  role text not null,
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists assistants_reception_messages_chat
  on assistants_reception_messages (chat_id, created_at);

-- Messages it took for its owner, and questions it found suspicious (kind message or warning).
create table if not exists assistants_reception_notes (
  id text primary key,
  owner_id text not null,
  chat_id text not null,
  kind text not null,
  body text not null,
  seen boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists assistants_reception_notes_owner
  on assistants_reception_notes (owner_id, created_at desc);

-- What each asker used today (AI words written), and what everyone's asks cost today.
create table if not exists assistants_reception_use (
  asker text not null,
  day date not null,
  used integer not null default 0,
  cost double precision not null default 0,
  primary key (asker, day)
);
