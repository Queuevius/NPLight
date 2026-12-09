# post_tokens/note

## 1. What the old page shows

Address: GET /post_tokens/:id/note (routes.rb line 326-333, note as a collection route).
Files: app/views/post_tokens/note.html.erb renders _tokens.html.erb then shared/_tutorial.

In order, when the token exists:

1. H1, centered: the token type titleized (e.g. "Note").
2. A "Back" button (btn btn-primary, floated left) only if post_id or group_id is set.
   It links to the post (post_path(post_id)) or the group (group_path(group_id)).
3. A shadowed content block (ui-block / ui-block-content) with the token's content text.
   Nothing else: no author, no date, no edit or delete buttons, no form fields.

When the token is missing (deleted or bad id): a warning alert,
"Content not available, this token or owner of this token was deleted".

The tutorial partial: if the signed-in user has an unviewed user_tutorial for this
address, a Bootstrap modal shows its content (html_safe) and, when closed, POSTs
/user_tutorials/update_viewed with the tutorial id.

## 2. What each button and form does

- Back link: no controller action, just a link to the post or group page.
- Tutorial close: POST /user_tutorials/update_viewed marks the tutorial viewed.
- The note action itself (post_tokens_controller.rb line 62): finds PostToken by id,
  renders HTML. It writes nothing. Login is required (authenticate_user!).

## 3. Old tables

Reads only: post_tokens (schema.rb line 478): user_id, post_id, content,
post_token_type, group_id, topic_id, created_at, updated_at.
The tutorial partial reads user_tutorials (line 817): link, content, viewed, user_id.
Writes: none on this page (update_viewed touches user_tutorials.viewed).

## 4. Where it fits here

- Table: src/rooms/tokens/migrations/0001-tokens.sql has tokens_tokens
  (id, post_id, person_id, kind, quote, body, at, deleted_at). That keeps the data.
- Reuse: src/rooms/tokens/offers.tsx has tokenById, tokensOf, the GET /tokens/:id
  page (line 198) which already shows a token with its post.
- Missing: nothing for notes. The old group_id/topic_id fields have no home here;
  tokens here belong to posts only. The tutorial modal is a separate onboarding
  concern (src/rooms/onboarding), not part of this page.

## 5. Closest page to copy

GET /tokens/:id in src/rooms/tokens/offers.tsx (line 198). It finds the token,
opens its post, and renders the body. A note-only view is that page minus replies,
votes and forms. The old "deleted token" alert maps to a not-found or a notice.

## 6. Journey outline

1. Sign in, open a post that has a note token. Check the note page shows the
   token body under a "Note" heading.
2. Click Back. Check it returns to the post the token is on.
3. Request a note id that does not exist. Check a friendly not-available message,
   not a crash.
4. Request a note whose token was deleted (deleted_at set). Check same message.
5. Signed out, request the page. Check it asks for login.

## 7. Questions or traps

- find_by_id, not find: a bad id renders the "deleted" alert instead of a 404.
  The new site should decide: 404 or notice.
- The Back link checks post_id.present? but builds group_path(group_id) when
  post_id is blank; a token with neither shows no Back button at all.
- The old page shows no author or date, which seems like an oversight; the new
  token page already shows more.
- The tutorial modal runs on every page via set_tutorial and posts with
  verify_authenticity_token skipped; treat tutorials as separate work here.
- Old routes also had /note_tokens style addresses elsewhere; this page is only
  /post_tokens/:id/note.
