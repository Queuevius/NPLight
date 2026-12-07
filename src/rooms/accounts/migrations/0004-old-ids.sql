-- The ID each person had on needpedia.org, so its addresses with ?uuid= find them here too.
alter table accounts_people add column if not exists old_uuid text;
create unique index if not exists accounts_people_old_uuid_idx on accounts_people (old_uuid);
