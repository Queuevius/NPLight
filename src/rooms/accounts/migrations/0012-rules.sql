-- The one-time notice about Yvonne and the age rule: each person's answer (ok, or under-16)
-- and when they gave it. Until it is ok, the notice pops up on every page.
alter table accounts_people add column if not exists rules_answer text;
alter table accounts_people add column if not exists rules_at timestamptz;
