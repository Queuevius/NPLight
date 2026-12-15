-- LNP32b: the BCB switching threads by itself is off unless the person turns it on (Tony: "it's
-- buggy"). A row here means it's on for them.
create table if not exists assistants_auto_switch (
  person_id text primary key,
  at timestamptz not null default now()
);
