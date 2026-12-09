# home/chat

## 1. What the old page shows

- A tutorial modal first, if the signed-in user has an unviewed
  user_tutorials row for home/chat (app/views/shared/_tutorial.html.erb).
  Shows its content, an X to close; closing POSTs
  /user_tutorials/update_viewed.
- Heading "Find a friend" (h2, centered).
- One search form (ransack search_form_for @f, url: search_results_path):
  - text field :first_name_or_last_name_cont, placeholder "Search",
    form-control-lg.
  - "Go" submit button (btn-secondary, class search-button).
- Nothing else. No list on the page; results appear on /search_results.

## 2. What each button and form does

- Search form: GET /search_results -> profile#search_results
  (routes.rb line 246). It re-runs the ransack search on users and renders
  the results page (see docs/rebuild/prep/profile-search-results.md).
- Tutorial X: POST /user_tutorials/update_viewed sets
  user_tutorials.viewed = true for that row.

## 3. Old tables it reads or writes (db/schema.rb)

Reads:

- users (line 827): first_name, last_name (the search fields), id, uuid.
- user_tutorials (line 817): link, content, viewed, user_id.
  Writes: none from this page itself.

## 4. Where it fits here

- People live in accounts_people (src/rooms/accounts/migrations/0001).
  Grep "accounts_people" hits accounts/offers.tsx and assistants/offers.tsx.
- Reusable from src/rooms/accounts/offers.tsx: peopleMatching (line 144,
  name search), PersonPicture (82), pictureAddress (77), nameOf (118),
  screen (520).
- The tutorial modal is already covered by the onboarding room:
  onboarding_tutorials table and /onboarding/tutorials/:id/seen
  (src/rooms/onboarding/offers.tsx lines 285-330).
- Missing: nothing. This page is just a search box; the results page is
  prep'd separately (profile-search-results.md).

## 5. Closest page already built here

src/rooms/messages/offers.tsx GET /messages/friends (line ~488): a
friend-search form (method get, action /messages/friends) feeding
peopleMatching results. Copy that form's shape for the chat page's box.

## 6. Journey outline

1. Open /chat signed out: expect heading "Find a friend" and the search
   box, no tutorial modal (it needs a signed-in user).
2. Type a name and click Go: expect to land on /search_results with
   matching people.
3. Search with an empty field: expect the results page still renders.
4. Sign in as a user with an unviewed tutorial for home/chat: expect the
   modal to show; close it; expect it not to show again on reload.
5. From the results, click a person: expect their wall page.

## 7. Questions or traps

- Despite the name "chat", the page has no chat at all; it is only a
  people-search box. The real chat lives at /ai (home#chatbot,
  routes.rb line 216) and chat_threads/chat_messages (routes.rb 34, 40,
  83). Do not confuse them when rebuilding.
- The ransack field searches first_name OR last_name contains; a full
  "First Last" string will not match. peopleMatching should match the same
  way or better.
- The tutorial modal auto-POSTs update_viewed via jQuery on close; if
  never closed it shows again. Old and fragile; the onboarding room's
  explicit "seen" POST is the pattern to keep.
- The search form is a plain GET to /search_results, so the query shows in
  the URL; fine, keep it.
