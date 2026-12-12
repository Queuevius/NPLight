# connection_requests/new

## 1. What the old page shows

View: app/views/connection_requests/new.html.erb (whole file, 20 lines).
In order:

- Two spacer divs, then a container with one form (POST /connection_requests).
- Label: "Send a connection request to <name>" (name of the person asked).
- Text area, field :message, autofocus, required, placeholder
  "Include a personal message", 20 cols, 10 rows.
- Hidden field :to, value = the target user's uuid.
- One button, no text in the markup, class btn btn-primary btn-lg
  full-width; the browser shows it as "Send".
  No links, no other fields.

## 2. What the form does

Controller: app/controllers/connection_requests_controller.rb.

- new (line 22): finds the target by params[:uuid], builds an empty
  ConnectionRequest. Reads only.
- create (line 30): makes a ConnectionRequest from params
  (message, to), sets user = current_user. On save it posts a
  Notification of type FRIEND_REQUEST to the target, flashes
  "Connection request was successfully sent to <name>." and
  redirects to friends_path. On failure flashes an error and
  redirects back (fallback friends_path).
- check_user (line 71, before create): if no user has the sent uuid,
  flash error and redirect back. Guard against a tampered :to.
- Route: config/routes.rb line 263, resources :connection_requests
  except edit/update/show/destroy, so GET new and POST create.

## 3. Old tables (db/schema.rb)

connection_requests (lines 207-216): user_id (sender), message,
status (default "pending"), to (uuid of target), uuid (own id),
created_at, updated_at. Index on user_id.
Written here: one row, status stays "pending".
Also touched by create: notifications (Notification.post) - not read.

## 4. Where it fits here

- Table: messages_requests in src/rooms/messages/migrations/
  0001-messages.sql (id, asker_id, target_id, note, status, at).
  Nothing else in src/rooms mentions connection requests.
- Reuse: src/rooms/messages/offers.tsx has tie() (line 106, state
  of the pair), notifyPerson (imported line 15), screen() for the
  page shell, nameOf and PersonPicture from accounts.
- Missing: nothing. The table and all functions exist.

## 5. Closest page already built

src/rooms/messages/offers.tsx, the Add Friend page at /messages/add
(comment line 863: "the old connection request form"). It renders
the same label, a note text area and a Send button, inserts into
messages_requests (line 910), notifies (line 917) and redirects with
the same success wording (line 922). Copy that handler and view.

## 6. Journey outline

1. Sign in, open /connection_requests/new?uuid=<target>.
   Check: label names the target, message field required.
2. Submit empty. Check: browser blocks it (required).
3. Submit with a message. Check: row in connection_requests with
   user_id = sender, to = target uuid, status "pending"; a
   notification row for the target; flash success; land on friends.
4. Submit again to the same person. Check: old site allows a
   duplicate (no unique check) - note what the new page does.
5. Open with a bad uuid. Check: error flash, no row written.

## 7. Questions or traps

- The Send button has no text; it only works because it is a form
  button. The rebuild should label it "Send".
- create uses save! (raises) so the else branch is dead code; the
  error flash never shows from save failing, only from check_user.
- No duplicate-request or self-request check: you can send many
  pending requests to one person, or to yourself.
- reject (line 62) uses request_to, which is never set there, so
  rejecting a request raises NameError. Not this page's action, but
  the same controller.
- The old page trusts params[:uuid] with no check that the target
  exists before rendering; the blank check happens only on submit.
