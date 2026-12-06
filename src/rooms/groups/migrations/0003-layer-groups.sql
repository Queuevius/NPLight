-- On the old site some groups only exist to hold a post's layer. They are kept, but left out
-- of the Group List, as the old site does.
alter table groups_groups add column if not exists layer_only boolean not null default false;
