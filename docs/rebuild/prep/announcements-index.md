# announcements/index

## 1. What the old page shows

Old file: app/views/announcements/index.html.erb (all of it, 33 lines).

- H1: "What's New".
- One card with a card-body.
- For each announcement, in published_at desc order, a row with id = dom_id
  (so "announcement_5"), split in two columns:
  - col-sm-1, centered: a link to /announcements#announcement_N showing the
    published_at date as "Mon DD" (strftime "%b %d"), bold.
  - col: bold type word, colored by announcement_class(type):
    new = text-success (green), update = text-warning (yellow),
    fix = text-danger (red), anything else green. Then ": " then the bold
    name, then the description run through simple_format (paragraphs).
- Between rows (not before the first): a row with an hr.
- If there are no announcements: the text "Exciting stuff coming very soon!".
- No buttons, no forms, no create/edit on this page for visitors.

## 2. What each button and form does

- The date link just jumps to the anchor on the same page. No controller write.
- The only controller action is index (announcements_controller.rb line 4):
  loads Announcement.order(published_at: :desc).
- before_action mark_as_read (line 2, method at line 10): if a user is signed
  in, it sets current_user.announcements_last_read_at = now on every visit.
  This powers the unread badge elsewhere (see helper, section 7).
- After: renders index; no redirect.

## 3. Old tables (db/schema.rb)

- announcements (schema.rb lines 120-127): published_at (datetime),
  announcement_type (string), name (string), description (text),
  created_at, updated_at. Page reads all four data columns.
- users (line 835): announcements_last_read_at (datetime) - written on
  every page view by a signed-in user.

## 4. Where it fits here

- No announcements table or code exists in src yet (grep for "announcement"
  in src returns nothing).
- Missing: an announcements table (published_at, type, name, description)
  and a "last read" column or table for people. accounts_people
  (accounts/migrations/0001-accounts.sql) only has person_id and name, so
  the read-mark needs its own small table, e.g. announcements_reads with
  person_id and read_at, or a column added by migration.
- Reusable: the page-list pattern and unreadCount idea in
  src/rooms/notifications/offers.tsx (unreadCount at line 21 counts unseen
  rows - same shape as unread announcements). Screen/button helpers come
  from src/theme/offers.tsx (Button, Modal, etc. as imported there).

## 5. Closest page already built here

src/rooms/notifications/offers.tsx - it is a list of dated items per person
with seen/unseen state, imports the same theme and accounts helpers. Copy
its list-page shape; drop the per-person filtering since announcements are
global.

## 6. Journey outline

1. Open /announcements with no announcements in the table: check the
   "Exciting stuff coming very soon!" text shows.
2. Seed two announcements (older first): check they render newest first,
   each with date link, colored type word, name, description.
3. Check the hr appears between rows but not before the first.
4. Check each type word gets the right color class (new/update/fix/other).
5. Signed in: visit the page, then check the person's last-read time was
   updated (badge/unread count drops to zero).
6. Signed out: visit the page, check no read-mark is written.
7. Click a date link: check the URL gains #announcement_N and stays on
   the page.

## 7. Questions or traps

- mark_as_read fires on every index visit for signed-in users, even if they
  saw nothing new - a write on a GET. In NP Light, only write the read-mark
  when there is a newer announcement than the stored time.
- The unread badge logic (announcements_helper.rb unread_announcements)
  treats logged-out visitors as always unread on purpose ("tempting").
  Decide whether NP Light keeps that.
- announcement_class falls back to green for unknown types - keep the
  fallback or validate the type on write.
- routes.rb has resources :announcements twice (line 107 full CRUD for
  admins presumably, line 261 index-only). The old page shows no admin UI;
  check who may create announcements before building more than index.
- Dates use strftime "%b %d" with no year - old announcements become
  ambiguous; consider adding the year.
