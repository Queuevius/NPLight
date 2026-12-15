-- A group's mod aid can keep a comment out of the group's space: aid is hidden (it read the
-- comment and kept it out) or held (waiting for it to read it), and aid_group names the group.
-- Only the writer and the people who run that group still see it. Aid is reply on a reply the
-- mod aid wrote for its group.
alter table posts_comments add column if not exists aid text not null default '';
alter table posts_comments add column if not exists aid_group text;
create index if not exists posts_comments_aid_idx on posts_comments (aid) where aid <> '';
