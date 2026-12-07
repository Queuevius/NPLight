-- Each person's About details, as on the old site: their About text (formatted), Location,
-- and the day their account began. Older accounts get that day with the import.
alter table accounts_people add column if not exists about text not null default '';
alter table accounts_people add column if not exists location text not null default '';
alter table accounts_people add column if not exists joined_at timestamptz;
alter table accounts_people alter column joined_at set default now();
