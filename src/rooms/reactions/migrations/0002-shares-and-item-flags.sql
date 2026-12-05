-- Who shared which post.
create table if not exists reactions_shares (
  post_id text not null,
  person_id text not null,
  at timestamptz not null default now(),
  primary key (post_id, person_id)
);

-- Flags on things inside a post, such as a comment or an old version.
create table if not exists reactions_item_flags (
  id text primary key,
  item_kind text not null check (item_kind in ('comment', 'version')),
  item_id text not null,
  post_id text not null,
  person_id text not null,
  reason text not null,
  open boolean not null default true,
  at timestamptz not null default now()
);

create index if not exists reactions_item_flags_item_idx on reactions_item_flags (item_kind, item_id);
