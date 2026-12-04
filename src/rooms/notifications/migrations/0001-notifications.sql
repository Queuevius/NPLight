-- Which posts each person tracks.
create table if not exists notifications_tracks (
  person_id text not null,
  post_id text not null,
  primary key (person_id, post_id)
);

create index if not exists notifications_tracks_post_idx on notifications_tracks (post_id);

-- Notices waiting to be read, and ones already seen.
create table if not exists notifications_items (
  id text primary key,
  person_id text not null,
  text text not null,
  link text not null,
  seen boolean not null default false,
  at timestamptz not null default now()
);

create index if not exists notifications_items_person_idx on notifications_items (person_id, at desc);
