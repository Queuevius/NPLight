-- Each person's profile picture, as on the old site's account: one per person, the newest kept.
create table if not exists accounts_pictures (
  person_id text primary key,
  file_key text not null,
  file_type text not null,
  at timestamptz not null default now()
);
