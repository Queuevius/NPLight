-- What program each other server says it runs (needpedia, mastodon...), asked once a week, so the
-- rules for other Needpedia copies and for social media can be told apart.
create table if not exists core_federation_servers (
  host text primary key,
  software text not null,
  seen_at timestamptz not null default now()
);
