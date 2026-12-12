# profile/my_connections

Old address: /connections (routes.rb line 249: get 'connections' =>
'profile#my_connections'). Area: People and profiles.

## 1. What the old page shows

- A tutorial modal first, if the user has an unviewed user_tutorials row
  (app/views/shared/_tutorial.html.erb). Shows its content, closes with an X,
  and POSTs /user_tutorials/update_viewed on close.
- Heading: "Your Connections" (h3, centered).
- A search form (search_form_for, POST to search_results_path): a text field
  named first_name with placeholder "Search", and a "GO" button.
- Then the friends grid (profile/_friends_list.html.erb), 12 per page
  (Kaminari paginate at the bottom):
  - Profile picture (250x250), or profile.png if none attached.
  - Name (h5), linked to /wall?uuid=<friend uuid>.
  - "N Connections" (h6, icon-Handshake), count of friend.links.
  - One connection button (see 2) and a "Message" button.
- The list is User.ransack(first_name: params[:first_name]).result in
  RANDOM order, paged 12 (profile_controller.rb lines 57-61).

## 2. What each button and form does

- Search form: POST /search_results (profile#search_results, routes.rb 246)
  with first_name; renders a paged list of matching users (not self).
- Name link: GET /wall?uuid=... -> profile#wall (routes.rb 229).
- Connection button, chosen by friend.connection_status(current_user):
  - request_sent: static "Request Sent" label, no action.
  - request_received: "Accept" -> GET /connection_requests/accept/:uuid
    (connection_requests#accept, routes.rb 266). Builds a connections row,
    sets the request status to 'accepted', sends a Notification, redirects
    back (fallback friends_path).
  - connected: "Unfriend" -> DELETE /un_friend/:uuid (profile#un_friend,
    routes.rb 253), with confirm dialog, redirect: 'current' goes to own
    wall. Removes the connections row.
  - otherwise: "Add Friend" -> GET /connection_requests/new?uuid=...
    (new_connection_request_path), a form that creates a connection_requests
    row (status pending, to = friend uuid), sends a Notification, redirects
    to friends_path.
- "Message": POST /conversations?receiver_id=... (routes.rb 366) creates or
  opens a conversation with that user.
- Tutorial close: POST /user_tutorials/update_viewed (routes.rb 429) sets
  user_tutorials.viewed = true.
- Signed-out users still see the grid, with only "Add Friend" buttons.

## 3. Old tables it reads or writes (db/schema.rb)

Reads:

- users (line 827): id, uuid, first_name, last_name, profile_image
  (active storage), name via model.
- connections (line 218): user_id, friend_id (unique pair) - for links count
  and connection_status.
- connection_requests (line 207): user_id, to (uuid), status (pending /
  accepted / rejected), message, uuid.
- user_tutorials (line 817): link, content, viewed, user_id.

Writes (via buttons on the cards):

- connections (accept, unfriend).
- connection_requests (add friend, accept, reject).
- user_tutorials.viewed (tutorial close).
- notifications and conversations (message button).

## 4. Where it fits here

- The data lives in the messages room: grep for connections tables shows
  src/rooms/messages/migrations/0001-messages.sql keeps the friend and
  request tables (messages_requests etc.), and src/rooms/messages/offers.tsx
  already has friendIds, tieOf, connectionButtons, friendCard.
- People data: src/rooms/accounts/offers.tsx has peopleMatching (name
  search), nameOf, PersonPicture, everyone.
- Tutorials: src/rooms/onboarding has tutorials tables (0001-tutorials.sql)
  and tutorial pop-ups.
- Missing: nothing major. The old page's random ordering and its
  first_name-only search field are quirks; peopleMatching searches the whole
  name. A "Your Connections" page that lists everyone (not just friends)
  with random order does not exist yet; /messages/friends lists a person's
  friends or search matches.

## 5. Closest page already built here

src/rooms/messages/offers.tsx, the /messages/friends page (router.get
"/friends", around line 763). It has the same search form (q field + Go),
the same friendCard grid with connection buttons and Message, and paging.
Copy that, but: default list should be everyone (random or name order)
rather than only friends, and the heading is "Your Connections".

## 6. Journey outline

1. Open /connections signed in. Check: heading "Your Connections", search
   field, grid of 12 cards, pager.
2. Check each card: picture (or placeholder), name link to the wall,
   "N Connections" count, correct button for the tie (Add Friend / Request
   Sent / Accept / Unfriend) plus Message.
3. Type a name in the search field, press GO. Check: lands on search
   results, only matching users, self excluded.
4. Click "Add Friend" on a card. Check: request form, then a pending
   messages_requests row; the card then shows "Request Sent".
5. As the other user, open the page, click "Accept". Check: connections
   row made, request accepted, card now shows "Unfriend".
6. Click "Unfriend", confirm. Check: tie removed, back to "Add Friend".
7. Click "Message". Check: a conversation opens with that person.
8. Signed out, open /connections. Check: grid shows, only "Add Friend"
   buttons, no Message.
9. With an unviewed tutorial, open the page. Check: modal shows, closing
   marks it viewed.

## 7. Questions or traps

- The list is ordered random() every load, so cards jump around between
  visits; a test cannot rely on card order.
- The search field only sends first_name, but ransack searches it as a
  term; the results page (search_results) uses params[:q] instead, so the
  two search paths differ.
- @f is a ransack object used only to build the form URL; the actual list
  ignores the search when keywords is nil (ransack with nil gives all
  users, including self).
- friend.links.count || '&nbsp' - count is never falsy, so the fallback
  never fires; harmless but odd.
- Unfriend with redirect: 'current' sends you to your own wall, not back
  to /connections.
- The tutorial modal POSTs on hide with plain jQuery ajax; if that fails
  the tutorial shows again forever.
- "Message" POSTs /conversations from a plain link_to with method: :post,
  which relies on rails-ujs; easy to break when rebuilding without it.
