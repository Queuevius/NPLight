-- Private groups (LNP54c). Tony: "that way housemates and orgs can use our features without havin
-- to run their own instance or expose their data to strangers." A layer is private when its
-- group is.
alter table groups_groups add column if not exists private boolean not null default false;
