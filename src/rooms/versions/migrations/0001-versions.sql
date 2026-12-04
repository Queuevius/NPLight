-- Every saved state of every post. Rows are only ever added.
create table if not exists versions_versions (
  id text primary key,
  post_id text not null,
  title text not null,
  body text not null,
  by_id text not null,
  at timestamptz not null default clock_timestamp()
);

create index if not exists versions_versions_post_idx on versions_versions (post_id, at desc);
