-- One-time sign-in link codes, stored only as hashes. Each works once, for one day.
create table if not exists auth_link_codes (
  code_hash text primary key,
  person_id text not null references auth_logins (person_id),
  made_at timestamptz not null default now()
);
