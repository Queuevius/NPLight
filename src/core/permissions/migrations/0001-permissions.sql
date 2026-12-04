-- Levels above ordinary sign-in (rules 1 and 16). No line here means an ordinary person.
create table if not exists core_levels (
  person_id text primary key references auth_logins (person_id),
  level text not null check (level in ('admin', 'master_admin')),
  set_at timestamptz not null default now()
);
