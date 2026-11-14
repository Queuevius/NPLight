-- Sign-in tables (rule 2). Tokens and device keys are stored only as SHA-256 hashes.
create table if not exists auth_logins (
  person_id text primary key,
  email text not null unique,
  password_hash text not null,
  sign_out_on_close boolean not null default false
);

create table if not exists auth_devices (
  id text primary key,
  person_id text not null references auth_logins (person_id),
  key_hash text not null unique,
  name text not null,
  last_seen_at timestamptz not null default now()
);

create table if not exists auth_sessions (
  id text primary key,
  token_hash text not null unique,
  person_id text not null references auth_logins (person_id),
  device_id text not null references auth_devices (id),
  ends_with_browser boolean not null default false,
  renewed_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index if not exists auth_devices_person_idx on auth_devices (person_id);
create index if not exists auth_sessions_token_idx on auth_sessions (token_hash);
create index if not exists auth_sessions_person_idx on auth_sessions (person_id);
create index if not exists auth_sessions_device_idx on auth_sessions (device_id);
