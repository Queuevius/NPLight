-- LNP28. A fourth choice for abusive comments, glean (Tony: "NVC Gleaning"): the mod aid hides
-- the comment and gives the group's admins the useful part of it, in Nonviolent Communication's
-- terms (what was seen, felt, needed and asked for), kept in the log's glean column.
alter table groups_aids drop constraint if exists groups_aids_abuse_check;
alter table groups_aids add constraint groups_aids_abuse_check
  check (abuse in ('hide', 'hold', 'tell', 'glean'));
alter table groups_aid_log add column if not exists glean text not null default '';

-- When an instruction was last changed (anyone can read a group's instructions, with dates).
alter table groups_aid_rules add column if not exists edited_at timestamptz;
