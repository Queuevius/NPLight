-- Support for Needpedia (LNP42e): a person asks to subscribe, or says they'd like to donate. Tony
-- gets an alert and sets it up by hand for now.
create table if not exists assistants_support (
  id text primary key,
  holder text not null,
  kind text not null,
  email text not null default '',
  said text not null default '',
  at timestamptz not null default now()
);
create index if not exists assistants_support_holder on assistants_support (holder, at);
