-- The FAQs page's questions and answers (the answer is formatted text), as the old site's master
-- admins wrote them. The page lists them oldest first.
create table if not exists site_pages_faqs (
  id text primary key,
  question text not null default '',
  answer text not null default '',
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);
