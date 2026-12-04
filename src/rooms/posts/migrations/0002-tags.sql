-- The #tags in each post, kept small and lowercase so a tag search is fast.
create table if not exists posts_tags (
  post_id text not null references posts_posts (id) on delete cascade,
  tag text not null,
  primary key (post_id, tag)
);

create index if not exists posts_tags_tag_idx on posts_tags (tag);
