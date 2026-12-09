-- Switches the old site set on one person at a time (its user features). Only "invitable" is
-- used so far: it shows Invite Friend and opens the Send invitation page.
create table if not exists accounts_features (
  person_id text not null,
  feature text not null,
  primary key (person_id, feature)
);

-- Invite Friend: an email waiting to become an account. The code in the emailed link is
-- kept only as a hash. Inviting the same email again sends a new link and the old one stops.
create table if not exists accounts_invites (
  email text primary key,
  code_hash text not null unique,
  invited_by text not null,
  made_at timestamptz not null default now()
);
