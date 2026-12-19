-- People's own servers (LNP42): where commands their BCB writes run, only when they press Run.
-- Needpedia makes the key pair here; the person adds its public line on their server. host_key
-- is the server's own key, kept the first time it answers.
create table if not exists assistants_servers (
  id text primary key,
  person_id text not null,
  name text not null,
  host text not null,
  port integer not null default 22,
  login text not null,
  private_key text not null,
  public_line text not null,
  host_key text not null default '',
  checked text not null default '',
  at timestamptz not null default now()
);
create unique index if not exists assistants_servers_name on assistants_servers (person_id, name);

-- Each press of Run: the command, where it ran, and what came back.
create table if not exists assistants_server_runs (
  id text primary key,
  person_id text not null,
  server_id text not null,
  thread_id text not null,
  message_id text not null,
  n integer not null,
  command text not null,
  exit_code integer,
  output text not null default '',
  cut boolean not null default false,
  why text not null default '',
  at timestamptz not null default now()
);
create index if not exists assistants_server_runs_message on assistants_server_runs (message_id);
create index if not exists assistants_server_runs_thread on assistants_server_runs (thread_id, at);
