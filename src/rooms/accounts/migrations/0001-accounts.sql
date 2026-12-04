-- Each person's public name. The name is also their fediverse handle.
create table if not exists accounts_people (
  person_id text primary key,
  name text not null unique
);
