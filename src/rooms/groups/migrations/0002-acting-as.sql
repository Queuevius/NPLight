-- Which group each person is speaking for right now, picked in the top bar.
-- No row means they speak for themselves.
create table if not exists groups_acting (
  person_id text primary key,
  group_id text not null references groups_groups (id) on delete cascade
);
