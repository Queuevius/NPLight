-- Each person's account name on the fediverse (@name@needpedia.org): small letters, digits and
-- _, at most 30 long, made once out of the name and kept when the name changes, so people
-- following them elsewhere keep following. Names already fit for it stay as they are.
alter table accounts_people add column if not exists fedi_name text;
create unique index if not exists accounts_people_fedi_name_idx on accounts_people (fedi_name);
update accounts_people set fedi_name = name
where fedi_name is null and name ~ '^[a-z0-9_]{1,30}$';
