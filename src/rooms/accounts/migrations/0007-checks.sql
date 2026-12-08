-- The one-time check before a person's first Have, Want or Time Bank post: a code sent to
-- their email. Once checked_at is set they are never asked again.
create table if not exists accounts_checks (
  person_id text primary key,
  code text,
  sent_at timestamptz,
  tries integer not null default 0,
  checked_at timestamptz
);
