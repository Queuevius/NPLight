-- Project Leapfrog teacher spaces (LNP30): a teacher who signed the Leapfrog agreement, their
-- school details, the private return link that signs them in, and their AI money meter in
-- dollars (Needpedia pays: $10 to start, warnings at 80, 90 and 95 percent, stops at 100).
create table if not exists assistants_leapfrog_teachers (
  person_id text primary key,
  school text not null default '',
  place text not null default '',
  subjects text not null default '',
  contact text not null default '',
  screencast boolean not null default false,
  note text not null default '',
  return_code text not null unique,
  budget double precision not null default 10,
  spent double precision not null default 0,
  warned integer not null default 0,
  joined_at timestamptz not null default now()
);
