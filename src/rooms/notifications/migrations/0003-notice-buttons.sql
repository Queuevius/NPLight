-- Some notices carry buttons, as the old site's did: say yes or no to someone asking to join
-- a group, or to an invitation, right in the notice. The key lets the room that sent the
-- notice take the buttons away once the question is answered.
alter table notifications_items add column if not exists buttons jsonb;
alter table notifications_items add column if not exists settle_key text;
create index if not exists notifications_items_settle_idx on notifications_items (settle_key);
