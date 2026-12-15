-- What the fediverse was last told about each post: the edit it was sent at, and whether it
-- was shown then. A timed job sends what changed since. Posts made before this count as
-- already told, so nothing old is sent again (their outboxes still list them).
create table if not exists posts_federated (
  post_id text primary key,
  sent_updated timestamptz not null,
  shown boolean not null
);

insert into posts_federated (post_id, sent_updated, shown)
select id, updated_at, deleted_at is null and not private and purged_at is null and not switched_off
from posts_posts
on conflict (post_id) do nothing;
