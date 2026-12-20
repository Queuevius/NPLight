-- Subscriptions to Needpedia (LNP43c): whole dollars a month for server space, AI credits, or
-- simply a donation. Listed on the Support page and in Settings; a person can stop one.
create table if not exists assistants_subscriptions (
  id text primary key,
  person_id text not null,
  what text not null check (what in ('space', 'ai', 'donate')),
  dollars integer not null check (dollars between 1 and 500),
  status text not null default 'asked' check (status in ('asked', 'active', 'stopped')),
  at timestamptz not null default now(),
  stopped_at timestamptz
);
create index if not exists assistants_subscriptions_person on assistants_subscriptions (person_id, at);
