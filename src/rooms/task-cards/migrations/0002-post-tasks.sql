-- Tasks on Idea and Subject posts (LNP45c). Tony: "Idea and Subject posts really should have a
-- section to list tasks and Yvonne should be able to see, edit and write them. And take people
-- to them, using the same system it can to do tutorials." A task belongs to a group or a post.
alter table task_cards_tasks alter column group_id drop not null;
alter table task_cards_tasks add column if not exists post_id text;
alter table task_cards_tasks drop constraint if exists task_cards_tasks_home;
alter table task_cards_tasks add constraint task_cards_tasks_home
  check (group_id is not null or post_id is not null);
create index if not exists task_cards_tasks_post_idx on task_cards_tasks (post_id, created_at desc);
