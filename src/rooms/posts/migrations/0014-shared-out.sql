-- Where a post also goes on social media (LNP47), one line a platform. pieces is a JSON list
-- of the texts (one post, or a thread). state is waiting (for the night program), sent or
-- failed; note says why it failed, link is the new post on the platform.
create table if not exists posts_shared_out (
  id text primary key,
  post_id text not null,
  platform text not null,
  pieces text not null,
  state text not null default 'waiting',
  note text not null default '',
  link text not null default '',
  made_at timestamptz not null default now(),
  done_at timestamptz
);
create index if not exists posts_shared_out_post_idx on posts_shared_out (post_id);
create index if not exists posts_shared_out_waiting_idx on posts_shared_out (made_at)
  where state = 'waiting';
