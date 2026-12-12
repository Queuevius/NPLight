-- Button images, as on the old site's admin Button Images list: a name, the page it belongs
-- to, and a picture. The old site kept the picture in Active Storage; here it is a file key.
create table if not exists admin_button_images (
  id text primary key,
  name text not null,
  page_name text not null,
  avatar_key text,
  avatar_type text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
