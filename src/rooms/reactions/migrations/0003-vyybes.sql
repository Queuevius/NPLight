-- Vyybes people gave: a person, a thing and one vyybe. A thing is a post or a time bank gig.
-- A person can give a thing several vyybes, each once.
create table if not exists reactions_vyybes (
  item_kind text not null check (item_kind in ('post', 'gig')),
  item_id text not null,
  person_id text not null,
  vyybe text not null,
  at timestamptz not null default now(),
  primary key (item_kind, item_id, person_id, vyybe)
);

create index if not exists reactions_vyybes_person_idx on reactions_vyybes (person_id);

-- Each person's own Vyybe Meter: the vyybes they picked, as a comma list. No row means the
-- starting meter.
create table if not exists reactions_meters (
  person_id text primary key,
  vyybes text not null
);
