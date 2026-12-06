-- The post number used in every address, as on the old site (/posts/48). A number made only
-- of digits is shared by the whole network: the old needpedia.org numbers are the first of
-- them, and a post keeps its number on every copy. A copy that is not joined to the network
-- yet gives its own new posts its mark and a count (l1, l2), so they can never clash with a
-- network number. See docs/post-numbers.md.
alter table posts_posts add column if not exists number text;

update posts_posts set number = old_number::text where number is null and old_number is not null;

create unique index if not exists posts_posts_number_idx on posts_posts (number);

-- One row: the mark this copy puts on its own posts.
create table if not exists posts_numbering (
  only_row boolean primary key default true check (only_row),
  mark text not null check (mark ~ '^[a-z]{1,4}$')
);

insert into posts_numbering (mark) values ('l') on conflict do nothing;

create sequence if not exists posts_own_numbers;

-- Posts made on this copy before numbers came get theirs now, oldest first.
update posts_posts p set number = (select mark from posts_numbering) || n.k
from (
  select id, row_number() over (order by created_at, id) as k from posts_posts where number is null
) n
where p.id = n.id;

select setval('posts_own_numbers', greatest(count(*), 1), count(*) > 0)
from posts_posts where number !~ '^[0-9]+$';
