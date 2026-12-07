-- Friend requests, as the old site's connection requests: who asked, who they asked, the
-- personal message, and pending, accepted or rejected.
create table if not exists messages_requests (
  id text primary key,
  asker_id text not null,
  target_id text not null,
  note text not null default '',
  status text not null default 'pending',
  at timestamptz not null default now()
);

create index if not exists messages_requests_target_idx on messages_requests (target_id, status);
create index if not exists messages_requests_asker_idx on messages_requests (asker_id, status);

-- Friends: one line for each pair, the person who accepted in person_id, as the old site keeps it.
create table if not exists messages_friends (
  person_id text not null,
  friend_id text not null,
  at timestamptz not null default now(),
  primary key (person_id, friend_id)
);

create index if not exists messages_friends_friend_idx on messages_friends (friend_id);

-- Who each person has blocked.
create table if not exists messages_blocks (
  person_id text not null,
  blocked_id text not null,
  at timestamptz not null default now(),
  primary key (person_id, blocked_id)
);

-- Private conversations between two people, who is in each, and the messages in them.
create table if not exists messages_conversations (
  id text primary key,
  at timestamptz not null default now()
);

create table if not exists messages_members (
  conversation_id text not null,
  person_id text not null,
  primary key (conversation_id, person_id)
);

create index if not exists messages_members_person_idx on messages_members (person_id);

create table if not exists messages_items (
  id text primary key,
  conversation_id text not null,
  person_id text not null,
  body text not null,
  at timestamptz not null default now(),
  read_at timestamptz
);

create index if not exists messages_items_conversation_idx on messages_items (conversation_id, at);
