-- Words not allowed in incoming text (rule 3). Words are kept folded, so matching
-- is the same whatever the capitals, accents or hidden characters in the text.
create table if not exists core_banned_words (
  word text primary key,
  added_at timestamptz not null default now()
);
