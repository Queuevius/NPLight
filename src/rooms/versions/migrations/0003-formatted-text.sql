-- Post text is now kept as formatted text (a small, fixed part of HTML), as on the old site.
-- Text saved before this is plain words: it becomes paragraphs, with its letters made safe.
update versions_versions
set body = '<p>' || replace(regexp_replace(replace(replace(replace(replace(trim(body), '&', '&amp;'),
  '<', '&lt;'), '>', '&gt;'), '"', '&quot;'), '\n\s*\n', '</p><p>', 'g'), E'\n', '<br>') || '</p>'
where trim(body) <> '' and body !~ '^\s*<';

