-- Each person's signing keys for the fediverse, made once and kept, so other servers that
-- saved a person's public key can still check that person's posts after a restart.
create table if not exists core_federation_keys (
  name text primary key,
  rsa_private jsonb not null,
  rsa_public jsonb not null,
  ed_private jsonb not null,
  ed_public jsonb not null,
  made_at timestamptz not null default now()
);
