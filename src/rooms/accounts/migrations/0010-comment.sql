-- The admin's note about one person, as the old site's user comment: shown on the admin Users
-- show page and changed by its Comment form.
alter table accounts_people add column if not exists comment text not null default '';
