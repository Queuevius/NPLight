-- Tokens on a post: a note, a question or a debate, about the whole post or a few words of it.
create table if not exists tokens_tokens (
  id text primary key,
  post_id text not null,
  person_id text not null,
  kind text not null check (kind in ('note', 'question', 'debate')),
  quote text not null default '',
  body text not null,
  at timestamptz not null default clock_timestamp(),
  deleted_at timestamptz
);

create index if not exists tokens_tokens_post_idx on tokens_tokens (post_id, at);

-- Answers to a question, and arguments for, against or neither in a debate.
create table if not exists tokens_replies (
  id text primary key,
  token_id text not null references tokens_tokens (id) on delete cascade,
  person_id text not null,
  side text not null check (side in ('answer', 'for', 'neutral', 'against')),
  body text not null,
  at timestamptz not null default clock_timestamp()
);

create index if not exists tokens_replies_token_idx on tokens_replies (token_id, at);

-- One up or down vote per person on each answer or argument.
create table if not exists tokens_votes (
  reply_id text not null references tokens_replies (id) on delete cascade,
  person_id text not null,
  up boolean not null,
  primary key (reply_id, person_id)
);
