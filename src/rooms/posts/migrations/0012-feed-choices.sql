-- What each person wants to see in their Friends Feed. A longest of 0 means any length;
-- pictures is all, with (only posts with pictures) or without (only text posts). Tags and
-- vyybes are comma lists; a post is hidden once it got hide_at or more of a hidden vyybe.
create table if not exists posts_feed_choices (
  person_id text primary key,
  longest integer not null default 0,
  pictures text not null default 'all',
  only_tags text not null default '',
  hide_tags text not null default '',
  hide_vyybes text not null default '',
  hide_at integer not null default 3
);
