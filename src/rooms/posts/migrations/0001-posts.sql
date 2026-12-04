-- Posts. Each post keeps the address of its home copy, so copies can share posts later.
create table if not exists posts_posts (
  id text primary key,
  home text not null,
  owner_id text not null,
  title text not null,
  body text not null,
  edited_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists posts_posts_updated_idx on posts_posts (updated_at desc);
