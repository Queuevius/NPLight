-- Entries in a post's sections: objectives, interested people and related content.
-- Replies point at the entry they answer. Deleted entries are hidden, not removed.
create table if not exists sections_entries (
  id text primary key,
  post_id text not null,
  kind text not null check (kind in ('objective', 'interest', 'related')),
  person_id text not null,
  group_id text,
  parent_id text,
  body text not null,
  at timestamptz not null default clock_timestamp(),
  edited_at timestamptz,
  deleted_at timestamptz
);

create index if not exists sections_entries_post_idx on sections_entries (post_id, kind, at desc);
