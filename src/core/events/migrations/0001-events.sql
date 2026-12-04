-- The event hub's log (rule 5). Watchers that start late catch up from here.
create table if not exists core_events (
  id text primary key,
  kind text not null,
  person_id text,
  through_assistant boolean not null default false,
  ref_id text,
  ref_home text,
  data jsonb not null default '{}'::jsonb,
  at timestamptz not null
);

create index if not exists core_events_at_idx on core_events (at, id);
