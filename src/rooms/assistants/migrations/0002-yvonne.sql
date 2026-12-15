-- Yvonne's knowledge: pieces of writing she is given when they fit the question. Part says who
-- it is for (all, greeter, user, volunteer). A piece is its own words, or a post's number, whose
-- words are read when it is used.
create table if not exists assistants_knowledge (
  id text primary key,
  part text not null default 'all',
  title text not null,
  body text not null default '',
  post_number text not null default '',
  at timestamptz not null default now()
);

-- What Yvonne noticed, for the master admin to look over: where (chat, post, comment, message),
-- what she decided, her reason, the words themselves, and where it was.
create table if not exists assistants_yvonne_log (
  id text primary key,
  at timestamptz not null default now(),
  holder text not null default '',
  person_id text,
  source text not null,
  category text not null,
  outcome text not null default '',
  reason text not null default '',
  said text not null default '',
  link text not null default '',
  thread_id text
);

create index if not exists assistants_yvonne_log_at_idx on assistants_yvonne_log (at);
create index if not exists assistants_yvonne_log_holder_idx on assistants_yvonne_log (holder, at);

-- Yvonne switched off for one person or visitor until a moment, and why.
create table if not exists assistants_pauses (
  holder text primary key,
  until timestamptz not null,
  why text not null default ''
);
