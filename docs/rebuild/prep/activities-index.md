# activities/index

Old address: /activities. Area: People and profiles. A public activity feed.

## 1. What the old page shows

- Sidebar (shared/_sidebar.html.erb), then a centred column of activity items.
- Sidebar: menu toggle button (small screens, "Menu" with list icon);
  profile image 120px round (shared/_profile_image.html.erb, or img_avatar.png
  placeholder); camera button linking to profile_image_path (remote, only if
  the viewer owns the profile); the user's name as h4;
  connection buttons (shared/_connection_buttons.html.erb); collapsible
  "Friends" section with "All Friends" (friends_path, count badge) and
  "Requests" (friend_request_path, count badge, owner only); then
  shared/_navigation_items.html.erb: Impacts, Pictures, About, Have, Want,
  Tracking, Debate Tokens, Question Tokens, Note Tokens, Settings, 2FA
  Settings, Tutorials, plus Invite Friend (if features["invitable"]) and
  Deactivate Account (owner only, delete with confirm).
- Connection buttons, by status: "Request Sent" (disabled), "Accept Request"
  (accept_invitation_path), "Unfriend" (un_friend_path, delete, confirm),
  "Add Friend" (new_connection_request_path), "Message"
  (conversations_path, post), "Unblock"/"Block" (unblock/block_user_path).
- Main column: render_activities @activities — each activity shows the
  owner's name (link to owner) and what they did. The per-item markup in the
  view is commented out; the gem's helper renders it.

## 2. What each button and form does

- The page itself has no forms. Controller (activities_controller.rb lines
  2-4): index sets @user = current_user and @activities = the 20 newest
  PublicActivity::Activity rows by created_at. Renders index.
- Sidebar buttons act on other controllers (friends, connections,
  conversations, blocks, profile images); they do not write activities here.
- After each sidebar action the site redirects back to the profile page.

## 3. Old tables it reads or writes

- Reads activities (db/schema.rb line 50): trackable_type, trackable_id,
  owner_type, owner_id, key, parameters, recipient_type, recipient_id,
  created_at, updated_at, ip. Only reads; nothing writes on this page.
- Reads users via owner (name, profile image) and current_user.

## 4. Where it fits here

- No room keeps an activities/feed table: grep for "activities" in
  src/rooms finds nothing. Closest data: notifications_items in
  src/rooms/notifications/migrations (id, person_id, text, link, seen, at,
  buttons) — a per-person event feed, but private, not a public wall.
- Reusable: notifications/offers.tsx nameOf, actorOf, allowed, screen,
  leave (write an item); the "/" feed page pattern.
- Missing: a public activities table (who, what, on what, when) and a
  helper that turns an event kind into human words (the old site used the
  public_activity gem's render_activities).

## 5. Closest page already built here to copy

- src/rooms/notifications/offers.tsx router.get("/") (lines 736-774): a
  signed-in feed of cards, newest first, limit, each card a text link, time
  meta, screen() wrapper. Copy that shape for a public feed.

## 6. Journey outline

1. Visit /activities signed out: expect the feed (old site showed it; decide
   if sign-in is needed) and the sidebar with an Add Friend button.
2. Sign in, do an action elsewhere (comment, like): expect a new activity
   row and it to appear at the top of /activities.
3. Check ordering: newest first, only 20 shown.
4. Check each activity links to its owner's page and shows readable words.
5. Check sidebar links all resolve (friends, tokens, settings, etc.).

## 7. Questions or traps

- The view's own loop is fully commented out; only the gem helper renders
  items, so wording depends on gem defaults, not this code.
- The sidebar is built for a profile page: @user is current_user here, so
  the sidebar shows the viewer's own profile, odd for a public feed.
- @friends_count / @connection_requests_count are never set by this
  controller, so the badges likely render blank or raise.
- Activities store an ip column (privacy); decide whether to keep it.
- No pagination: hard limit of 20, older items unreachable.
