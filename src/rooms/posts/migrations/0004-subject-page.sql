-- Subject page features (NP39): private and curated posts, admin switches, posting as a group.
alter table posts_posts add column if not exists private boolean not null default false;
alter table posts_posts add column if not exists curated boolean not null default false;
alter table posts_posts add column if not exists group_id text;
alter table posts_posts add column if not exists switched_off boolean not null default false;
alter table posts_posts add column if not exists editing_off boolean not null default false;
alter table posts_posts add column if not exists layers_off boolean not null default false;

-- People the owner chose: who may see a private post, and who may edit a curated one.
create table if not exists posts_people (
  post_id text not null references posts_posts (id) on delete cascade,
  person_id text not null,
  role text not null check (role in ('see', 'edit')),
  primary key (post_id, person_id, role)
);

-- People asking to see a private post.
create table if not exists posts_access_asks (
  post_id text not null references posts_posts (id) on delete cascade,
  person_id text not null,
  at timestamptz not null default now(),
  primary key (post_id, person_id)
);

-- Resource tags, which anyone signed in can change.
create table if not exists posts_resource_tags (
  post_id text not null references posts_posts (id) on delete cascade,
  tag text not null,
  primary key (post_id, tag)
);

create index if not exists posts_resource_tags_tag_idx on posts_resource_tags (tag);

-- Pictures on a post, in the order they were added.
create table if not exists posts_pictures (
  id text primary key,
  post_id text not null references posts_posts (id) on delete cascade,
  file_key text not null,
  file_type text not null,
  at timestamptz not null default clock_timestamp()
);

create index if not exists posts_pictures_post_idx on posts_pictures (post_id, at);

-- Comments get replies, a group to speak for, and an edit time.
alter table posts_comments add column if not exists parent_id text;
alter table posts_comments add column if not exists group_id text;
alter table posts_comments add column if not exists edited_at timestamptz;

-- Translations of a post. A draft is seen only by whoever asked; a saved one by everyone.
create table if not exists posts_translations (
  post_id text not null references posts_posts (id) on delete cascade,
  lang text not null,
  title text not null,
  body text not null,
  saved boolean not null default false,
  asked_by text not null,
  made_at timestamptz not null default now(),
  primary key (post_id, lang)
);
