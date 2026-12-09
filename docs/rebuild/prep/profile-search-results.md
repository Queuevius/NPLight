# profile/search_results

## 1. What the old page shows

- A tutorial modal first, if the user has an unviewed user_tutorials row
  (app/views/shared/_tutorial.html.erb). Shows its content, closes with an X,
  and POSTs /user_tutorials/update_viewed on close.
- Heading: "Search results" (h1, centered).
- A grid of user cards, 12 per page (profile/_small_friends_list.html.erb):
  - Profile picture, or profile.png if none (160x160).
  - Name (h5), linked to /wall?uuid=<uuid>.
  - "N Connections" (h6, icon-Handshake), count of friend.links.
  - One connection button (see 2) and a "Message" button.
- No search form on the page itself; the query comes in as params[:q]
  (ransack) from elsewhere.

## 2. What each button and form does

- Name link: GET /wall?uuid=... -> profile#wall (routes.rb line 229).
- Connection button, chosen by friend.connection_status(current_user):
  - request_sent: static "Request Sent" label, no action.
  - request_received: "Accept" -> GET /connection_requests/accept/:uuid
    (connection_requests#accept, routes.rb 266). Marks the request accepted.
  - connected: "Unfriend" -> DELETE /un_friend/:uuid (profile#un_friend,
    routes.rb 253), with a confirm dialog, redirect: 'current'.
  - otherwise: "Add Friend" -> GET /connection_requests/new?uuid=...
    (new_connection_request_path), a form that creates a connection_requests
    row (status pending, to = friend uuid).
- "Message": POST /conversations?receiver_id=... (routes.rb 366) creates or
  opens a conversation with that user.
- Tutorial close: POST /user_tutorials/update_viewed (routes.rb 429) sets
  user_tutorials.viewed = true.
- After search_results itself: format.html renders the page, format.js for
  ajax (profile_controller.rb line 63).

## 3. Old tables it reads or writes (db/schema.rb)

Reads:

- users (line 827): id, uuid, first_name, last_name, name via model,
  profile_image (active storage), disabled not checked here.
- connections (line 216): user_id, friend_id (for links count and status).
- connection_requests (line 207): user_id, to, uuid, status, message.
- user_tutorials (line 817): user_id, content, viewed.
  Writes: none from this page directly; writes happen in the actions it links
  to (accept, un_friend, connection_requests#create, conversations#create,
  user_tutorials#update_viewed).

## 4. Where it fits here

- People live in accounts_people (src/rooms/accounts/migrations/0001), with
  pictures in accounts_pictures (0002). Grep "accounts_people" hits
  accounts/offers.tsx and assistants/offers.tsx.
- Reusable from src/rooms/accounts/offers.tsx: peopleMatching (line 144,
  name search, limit 200), PersonPicture (line 82), pictureAddress (77),
  nameOf, screen.
- The messages room already keeps connections: messages_requests table and
  friendIds in src/rooms/messages/offers.tsx. Connection buttons exist there
  (PostButton Accept/Reject at /messages/accept, /messages/reject).
- Missing: nothing major. No "connections count" column; count friend ids
  per person. No tutorial modal equivalent (onboarding room may cover it).

## 5. Closest page already built here

src/rooms/messages/offers.tsx GET /messages/friends (line ~757): search box
(q), peopleMatching, 12 per page paging, friend-grid of friendCard entries,
Pages links. Copy that page's shape for /search_results.

## 6. Journey outline

1. Sign in, open /search_results with no q: expect the page to render, no
   crash, and not to include the signed-in user.
2. Search q=<own name>: expect no result for self (old code excludes
   current_user).
3. Search q=<part of another person's name>: expect their card with picture,
   name, connections count.
4. Click the name: expect the person's wall page.
5. Click "Add Friend": expect a pending request; the button then reads
   "Request Sent".
6. As the other user, open requests, Accept: button becomes Unfriend.
7. Click "Message": expect a conversation opened with that person.
8. Paging: with more than 12 matches, expect page 2 links to work.

## 7. Questions or traps

- The old page has no search form of its own; q arrives from elsewhere
  (ransack params[:q]). Decide where the search box lives here.
- order("random()") is used in my_connections but not search_results;
  search_results has no set order (database default). Pick a stable order.
- friend.links.count || '&nbsp' is wrong Ruby: count is never nil, so the
  fallback never fires.
- connection_status is a model method doing several queries per card; fine
  at 12 per page but keep it to one query here.
- "Message" POSTs to conversations with receiver_id; check it does not
  create a duplicate conversation each click.
- The tutorial modal auto-POSTs update_viewed via jQuery on close; if the
  user never closes it, it shows again. Old and fragile; probably skip it.
- Unauthenticated users still see cards with an "Add Friend" button; the
  new page should decide whether to require sign-in (messages/friends does).
