-- People's own AI keys (LNP41). One key a person; while it works and is under the monthly
-- limit they set here, their AI answers are paid by their key and take none of their credits.
-- spent is this month's cost in dollars (month is like 2026-12); problem is the last error.
create table if not exists assistants_own_keys (
  person_id text primary key,
  ai_key text not null,
  month_limit numeric not null default 5,
  spent numeric not null default 0,
  month text not null default '',
  problem text not null default '',
  outside_limit numeric,
  added_at timestamptz not null default now(),
  used_at timestamptz
);
