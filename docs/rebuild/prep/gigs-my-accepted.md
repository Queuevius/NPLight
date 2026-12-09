# gigs/my_accepted

## 1. What the old page shows

File: app/views/gigs/my_accepted.html.erb (27 lines).

- Line 1: renders shared/_offer_buttons.html.erb. That partial shows, in order:
  three links as buttons: "Offer Time Gigs" (new_gig_path), "Search Time Gigs"
  (search_gigs_path), "My Time Gigs" (gigs_path); then a box: "You have
  <strong><current_user.credit_hours></strong> Credit Left".
- Heading: "My Gigs" (h1, bold, centered).
- If @gigs is blank: warning alert "You have not accepted any gig yet".
- Then renders gigs/_list.html.erb with gigs: @gigs, search: true.
  _list.html.erb, per gig (a card):
- If search is set and gig.user == current_user: "Edit" link (edit_gig_path),
  and if persisted, a "Delete" link (DELETE gig_path) with confirm "Are you sure?".
- Title as link to gig show page; area_tag under it (h5).
- "Author: <gig.user.name>"; created_at as dd-mm-yyyy.
- gig.body paragraph; gig.amount paragraph.
  No forms on this page itself; only the Delete link-form per owned gig.

## 2. What each button and form does

- "Offer Time Gigs" -> GET /gigs/new -> gigs#new (blocks if credit_hours <= 0).
- "Search Time Gigs" -> GET /gigs/search -> gigs#search (ransack form).
- "My Time Gigs" -> GET /gigs -> gigs#index (posted_gigs + gigs, uniq).
- Edit -> GET /gigs/:id/edit -> gigs#edit; update via gigs#update, back to /gigs.
- Delete -> DELETE /gigs/:id -> gigs#destroy, back to /gigs with notice.
- The page's own action: GET /gigs/my_accepted -> gigs#my_accepted.
  Trap: that action is COMMENTED OUT in gigs_controller.rb (lines 141-143:
  `# def my_accepted / #   @gigs = current_user.gigs / # end`). The route
  exists (config/routes.rb lines 351-358, collection get 'my_accepted'), so
  the old page likely raised an unknown-action error, or was never reachable.
  Intent: list gigs in current_user.gigs (the user_gigs join = accepted gigs).

## 3. Old tables (db/schema.rb)

- gigs (line 327): user_id, title, area_tag, body, amount (float),
  created_at, updated_at, status (default "pending"), disabled (bool).
  Read only here. Index on user_id.
- user_gigs (line 780): user_id, gig_id, created_at, updated_at. This join
  table is what "accepted" means (gigs#accept does gig.users << current_user).
  Read here via current_user.gigs.
- users.credit_hours: shown in the offer_buttons partial.

## 4. Where it fits here

- Room: src/rooms/bartering/offers.tsx keeps this data. Tables
  (bartering/migrations/0001-time-gigs.sql): bartering_gigs (same columns as
  gigs), bartering_workers (gig_id, person_id, created_at) = user_gigs,
  bartering_credits = credit_hours source.
- Reuse: the GET /bartering/gigs handler (offers.tsx line 229) already
  unions "gigs I offered" with "gigs I accepted" via bartering_workers, and
  renders the same card layout. nameFor, day, shown, GigText are reusable.
- Missing: no accepted-only page. The new /bartering/gigs mixes offered and
  accepted; the old page was accepted-only (current_user.gigs). A small
  variant query (join bartering_workers where person_id = me, exclude
  person_id = me gigs) is all that is missing. No new table needed.

## 5. Closest page already built here

src/rooms/bartering/offers.tsx, router.get("/gigs") (lines 229-289): same
heading "My Gigs", same empty-state warning, same card fields (title link,
area_tag, Author, date, body, amount, Edit/Delete for own gigs). Copy it and
filter to accepted-only, plus the offer_buttons row (three links + credit
left) which lives near line 102-108 of the same file.

## 6. Journey outline

1. Sign in; open /bartering/gigs/my-accepted (or chosen path). Check: page
   renders, shows "My Gigs" heading and credit-hours line.
2. With no accepted gigs. Check: warning "You have not accepted any gig yet".
3. Accept a gig from another person (POST accept flow, offers.tsx line 676
   inserts bartering_workers). Check: worker row exists.
4. Reopen the page. Check: that gig's card shows title, area_tag, author
   (the offerer's name), date, body, amount; no Edit/Delete buttons (not mine).
5. Offer a gig of my own, do not accept it. Check: it does NOT appear here.
6. Click the title. Check: goes to the gig show page.

## 7. Questions or traps

- The old action is commented out, so the old page was broken/unreachable;
  the route and view still exist. Build it as intended: accepted gigs only.
- Old _list shows Edit/Delete only when search is true AND gig.user is the
  viewer, so on an accepted-only list they would never show anyway.
- gigs#accept saves with validate: false and sets status to "progress";
  the new bartering accept (offers.tsx ~line 676) is the cleaner model.
- Old empty-state text says "You have not accepted any gig yet"; the new
  /gigs page says "There are no gig created yet" - keep the accepted wording.
- credit_hours on the old site is a user column; here it is computed from
  bartering_credits (offers.tsx ~line 48 coalesce sum). Use that.
