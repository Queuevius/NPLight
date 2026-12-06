-- Post text is now kept as formatted text (a small, fixed part of HTML), as on the old site.
-- Text saved before this is plain words: it becomes paragraphs, with its letters made safe.
update posts_posts
set body = '<p>' || replace(regexp_replace(replace(replace(replace(replace(trim(body), '&', '&amp;'),
  '<', '&lt;'), '>', '&gt;'), '"', '&quot;'), '\n\s*\n', '</p><p>', 'g'), E'\n', '<br>') || '</p>'
where trim(body) <> '' and body !~ '^\s*<';

update posts_translations
set body = '<p>' || replace(regexp_replace(replace(replace(replace(replace(trim(body), '&', '&amp;'),
  '<', '&lt;'), '>', '&gt;'), '"', '&quot;'), '\n\s*\n', '</p><p>', 'g'), E'\n', '<br>') || '</p>'
where trim(body) <> '' and body !~ '^\s*<';

-- Pictures put inside the text with the editor's picture button, not shown in the picture row.
alter table posts_pictures add column if not exists in_text boolean not null default false;
