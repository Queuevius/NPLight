-- Password reset codes from Forgot your password, stored only as hashes. Each works once,
-- for six hours, as on the old site.
create table if not exists auth_reset_codes (
  code_hash text primary key,
  person_id text not null references auth_logins (person_id),
  made_at timestamptz not null default now()
);

-- A new email address waiting to be confirmed from its own inbox, as on the old site. The old
-- address stays in use until then. Codes are stored only as hashes and work for one day.
create table if not exists auth_email_changes (
  code_hash text primary key,
  person_id text not null references auth_logins (person_id),
  email text not null,
  made_at timestamptz not null default now()
);
