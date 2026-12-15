-- LNP35: each person's look, picked in Settings or by asking Yvonne: one of Tony's 13 looks by
-- its key, custom for their own colors (kept in custom as checked settings), or empty for the
-- usual look.
create table if not exists notifications_looks (
  person_id text primary key,
  skin text not null default '',
  custom text not null default '',
  at timestamptz not null default now()
);
