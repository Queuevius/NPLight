-- Time Gigs and time credit, as on the old site (gigs, user_gigs, transactions).
-- A gig is work someone offers credit for; workers are the people who accepted it; a credit
-- row moves time credit to someone (one free credit when they join, or a gig's award).
create table if not exists bartering_gigs (
  id text primary key,
  person_id text not null,
  title text not null,
  area_tag text not null,
  body text not null default '',
  amount double precision not null,
  status text not null default 'pending',
  disabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists bartering_gigs_person on bartering_gigs (person_id);
create table if not exists bartering_workers (
  gig_id text not null,
  person_id text not null,
  created_at timestamptz not null default now(),
  primary key (gig_id, person_id)
);
create table if not exists bartering_credits (
  id text primary key,
  recipient_id text not null,
  actor_id text,
  kind text not null,
  amount double precision not null,
  gig_id text,
  created_at timestamptz not null default now()
);
create index if not exists bartering_credits_recipient on bartering_credits (recipient_id);
create index if not exists bartering_credits_actor on bartering_credits (actor_id);
create table if not exists bartering_pictures (
  id text primary key,
  gig_id text not null,
  file_key text not null,
  file_type text not null,
  created_at timestamptz not null default now()
);
