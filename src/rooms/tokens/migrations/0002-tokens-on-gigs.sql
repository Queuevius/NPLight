-- Tokens can sit on a time bank gig too, not only a post. post_id then holds the gig's ID.
alter table tokens_tokens add column if not exists item_kind text not null default 'post';
