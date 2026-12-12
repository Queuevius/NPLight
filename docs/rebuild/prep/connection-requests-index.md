# connection_requests/index

## 1. What the old page shows

File: app/views/connection_requests/index.html.erb

- Heading: "Connection Requests" (h6 in a ui-block-title).
- A ul.notification-list.friend-requests with one li per pending request.
  If there are none, the list is empty and nothing else is shown (no
  "no requests" message).
- Each li, in order:
  1. Sender's picture: their attached profile image if there is one, else
     the static profile.png (40px, round).
  2. A link with the sender's name, to feed_path(uuid: sender uuid).
  3. Link "Accept" -> GET /connection_requests/accept/:uuid
     (helper accept_invitation_path), class accept-request.
  4. Link "Delete" -> DELETE /connection_requests/reject/:uuid
     (helper reject_invitation_path), classes accept-request request-del.
- No pagination, no form fields, no other buttons.

## 2. What each button and form does

Controller: app/controllers/connection_requests_controller.rb

- index (line 8): loads ConnectionRequest where to = current_user.uuid
  and status = 'pending'. Requires sign-in (before_action authenticate_user).
- accept (line 37, route line 266): builds a Connection with friend_id =
  the requester's id. If it saves: flash "You are now connected with X",
  sets the request status to 'accepted', posts a REQUEST_ACCEPTED
  Notification, redirects back (fallback friends_path). If the connection
  already exists: flash "You are already connected with X", redirect back.
  If no request found: flash "We could not process your request...".
- reject (line 60, route line 267): sets the request status to 'rejected',
  posts a REQUEST_REJECTED Notification, redirects to
  connection_requests_url with notice "Connection request has been
  rejected." Note: reject does not check that the current user is the
  receiver of the request.
- Routes (config/routes.rb lines 263-267): resources :connection_requests
  except edit/update/show/destroy, then again only :index, then the two
  scoped accept/reject routes.

## 3. Old tables it reads or writes (db/schema.rb)

- connection_requests (lines 207-216): user_id, message, status
  (default 'pending'), to (uuid), uuid, created_at, updated_at.
  index reads it (status, to); accept and reject write status.
- connections (lines 218-224): user_id, friend_id, created_at,
  updated_at, unique index on (user_id, friend_id). accept writes a row.
- users: read for name, uuid, profile image (user.profile_image).
- notifications: written by accept and reject via Notification.post.

## 4. Where it fits here

- The data lives in room src/rooms/messages: table messages_requests
  (id, asker_id, target_id, note, status, at) and messages_friends
  (person_id, friend_id, at) in migrations/0001-messages.sql.
- src/rooms/messages/offers.tsx already has everything: friendIds
  (line 57), connectionButtons (line 146), the /messages/requests page
  (line 812) with Accept and Delete PostButtons, /messages/accept
  (line 927) and /messages/reject (line 958) handlers.
- Missing: nothing for this page. The old page's sender picture maps to
  PersonPicture, already used in the new page.

## 5. Closest page already built here

src/rooms/messages/offers.tsx, GET /messages/requests (line 812). It is
the same page: pending requests for the signed-in person, each with
picture, name link to /posts/feed?uuid=..., Accept and Delete buttons,
plus pagination and a flash note, which the old page lacks.

## 6. Journey outline

1. Sign in, visit /messages/requests. Check: page shows, sign-in gate
   works (old page redirects to sign-in when logged out).
2. With no pending requests. Check: empty list, no crash.
3. Another person sends a request (POST /messages/add). Check: the
   request appears with their picture and name.
4. Click the name link. Check: it goes to that person's feed page.
5. Click Accept. Check: flash "You are now connected with X", the
   request leaves the list, a messages_friends row exists, the
   requester sees the accepted notification.
6. Accept the same person again from a second request. Check: the
   "already connected" path (old site) or its equivalent.
7. Click Delete on another request. Check: status becomes rejected,
   notice "Connection request has been rejected.", requester notified.

## 7. Questions or traps

- The image_tag uses "#{image_file_name}.jpg" directly, so a missing or
  odd file name can produce a broken image; the new PersonPicture is
  safer.
- reject never checks the current user owns the request; anyone signed
  in could reject any request by uuid. The new /messages/reject should
  (and the rebuild must) check target_id.
- accept does not check the current user is the receiver either.
- The old list has no pagination and no empty-state message.
- Routes declare the resource twice (lines 263-264); harmless but odd.
- The old "Delete" wording really means reject, kept in the new page.
