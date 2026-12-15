-- LNP35: which part of a long file or page the BCB is reading in its chat (0 is the first). It
-- asks for another part with a read-on mark and stays on it until it asks again.
alter table assistants_docs add column if not exists part integer not null default 0;
