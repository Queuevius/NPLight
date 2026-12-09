-- The Preformatted Messages master admins write: short ready-made messages, each with a title
-- and the message body, that can be dropped inside a post or a reply. Listed oldest first.
create table if not exists site_pages_preformatted_messages (
  id text primary key,
  title text not null default '',
  body text not null default '',
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);
