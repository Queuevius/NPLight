-- LNP36: the BCB made like the Nexus BCB. Saying "no thanks" to Task done keeps how many
-- messages the chat had then; it isn't offered again until ten more.
alter table assistants_threads add column if not exists done_no integer not null default 0;
