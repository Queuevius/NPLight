-- Vyybes can go on posts kept for the Fediverse feed too (item_id is the kept post short ID).
alter table reactions_vyybes drop constraint if exists reactions_vyybes_item_kind_check;
alter table reactions_vyybes add constraint reactions_vyybes_item_kind_check
  check (item_kind in ('post', 'gig', 'far'));
