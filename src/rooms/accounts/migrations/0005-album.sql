-- Each person's photo album, the old site's Pictures page: any number of pictures, oldest first.
create table if not exists accounts_album (
  id text primary key,
  person_id text not null,
  file_key text not null,
  file_type text not null,
  at timestamptz not null default clock_timestamp()
);

create index if not exists accounts_album_person_idx on accounts_album (person_id, at);
