-- The old site's Approve User button: a master admin approves a person who signed up, and a
-- confirmation link is sent to them. One row per approved person.
create table if not exists accounts_approvals (
  person_id text primary key,
  approved_at timestamptz not null default now()
);
