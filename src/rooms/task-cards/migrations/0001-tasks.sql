-- Tasks inside a group, as on the old site: what needs doing, how pressing it is, how long it
-- takes, where, who it is given to, and how far along it is.
create table if not exists task_cards_tasks (
  id text primary key,
  group_id text not null,
  person_id text not null,
  title text not null,
  description text not null default '',
  skills text[] not null default '{}',
  city text not null default '',
  region text not null default '',
  country text not null default '',
  postal_code text not null default '',
  lat double precision,
  long double precision,
  status text not null default 'Available Tasks'
    check (status in ('Available Tasks', 'Under Progress', 'Completed Tasks')),
  priority text not null default 'Casual' check (priority in ('Casual', 'Pressing', 'Urgent')),
  hours numeric(5, 2) not null default 1.0 check (hours > 0 and hours <= 999.99),
  assignee_id text,
  check_back_date date,
  created_at timestamptz not null default now()
);
create index if not exists task_cards_tasks_group_idx on task_cards_tasks (group_id, created_at desc);

-- Pictures added to a task.
create table if not exists task_cards_pictures (
  id text primary key,
  task_id text not null references task_cards_tasks (id) on delete cascade,
  file_key text not null,
  file_type text not null,
  at timestamptz not null default now()
);

-- Comments on a task.
create table if not exists task_cards_comments (
  id text primary key,
  task_id text not null references task_cards_tasks (id) on delete cascade,
  person_id text not null,
  body text not null,
  at timestamptz not null default now(),
  edited_at timestamptz
);
