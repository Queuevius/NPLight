# nuclear_note/index

## 1. What the old page shows

Old file: app/views/nuclear_note/index.html.erb (11 lines total).

- A div with class "container".
- Inside it, one alert box: div class "alert alert-warning", role "alert".
- The only content is the single value of @nuclear_note (plain text).
- No buttons, links, forms, or other fields.

## 2. What each button and form does

None. The page has no buttons or forms. It is read-only.
Controller: app/controllers/nuclear_note_controller.rb, action index at line 4.

- Line 5: @q = Post.ransack(params[:q]) (unused by the view).
- Line 6: @u = User.ransack(params[:q]) (unused by the view).
- Line 7: if logged in, loads the user's conversations with messages and
  users, newest message first (unused by the view).
- Line 8: @nuclear_note = Setting.first&.nuclear_note.
  Route: config/routes.rb line 218, get '/nuclear_note' -> 'nuclear_note#index'.
  No other actions exist in this controller, so nothing to post to.

## 3. Old tables it reads or writes

Reads only: settings table (db/schema.rb lines 642-649).

- Column used: nuclear_note (text, line 648).
- Row used: the first row (Setting.first).
- Other columns (freeze_accounts_activity, freeze_posts_activity,
  active_nuclear_note, timestamps) are not used by this page.
  Writes: nothing.

## 4. Where it fits here

- No table in src/rooms/*/migrations holds settings or nuclear_note
  (grep found nothing). Missing: a settings table, or a single-row
  key/value table, to store the nuclear_note text.
- src/rooms/site-pages is the natural room: it already serves old
  one-off pages (see /faq) and has an admin area for editing text.
- Reusable: the screen() wrapper and PostText/PostTextBox parts in
  src/rooms/site-pages/offers.tsx; the admin edit form pattern there
  (lines 164-233) fits editing the note text.
- Missing: a migration for the note text, an admin edit form for it,
  and an entry in src/old-addresses.ts for /nuclear_note (none today).

## 5. Closest page already built here

src/rooms/site-pages/offers.tsx, the /faq route (line 60): a single
read-only screen that renders stored text inside a card, wrapped with
screen(). Copy that shape; add an admin edit form like the FAQ admin
at line 108 if editing is wanted.

## 6. Journey outline

1. Open /nuclear_note with no note stored: page shows an empty warning
   box, no error.
2. Store a note text (by hand or a new admin form): page shows that
   exact text inside the warning box.
3. Open while logged out: same content, no crash (the conversations
   line is skipped).
4. Open with a note containing HTML-looking text: check how it renders
   (old site shows it escaped by ERB).

## 7. Questions or traps

- Setting.first: if the settings table is empty the page shows nothing;
  the old site seeds that row elsewhere. NP Light needs a seed or a
  fallback.
- The controller loads ransack searches and conversations that the view
  never uses; do not copy that work.
- The view shows the raw text in an alert-warning box; the styling
  (yellow warning) should be kept or consciously dropped.
- No write path exists on the old page, so where the note is edited
  (old site: elsewhere, likely a settings/admin page) is a choice to
  make here.
