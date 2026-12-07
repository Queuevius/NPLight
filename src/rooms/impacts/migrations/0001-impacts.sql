-- A person's impacts (the old site's achievements and badges): a badge name and what it was for.
create table if not exists impacts_items (
  id text primary key,
  person_id text not null,
  badge text not null default '',
  description text not null default '',
  at timestamptz not null default now()
);

create index if not exists impacts_items_person_idx on impacts_items (person_id, at);
