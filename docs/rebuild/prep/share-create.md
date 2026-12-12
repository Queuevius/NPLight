# share/create

## 1. What the old page shows

- app/views/share/create.html.erb is a scaffold stub, not a real page:
  - h1 "Share#create"
  - p "Find me in app/views/share/create.html.erb"
- No form, button, link or field. Shares are made by POST from post pages,
  not through this view.

## 2. What each button and form does

- Route: config/routes.rb line 337, `resources :shares` (so POST /shares).
- Controller: app/controllers/shares_controller.rb, SharesController#create.
  - Requires sign-in (before_action :authenticate_user!).
  - Makes a Share from params shareable_id, shareable_type, user_id.
  - Finds the Post by shareable_id (assumes it exists).
  - On save: if shareable_type is 'Post', logs activity 'post.share' via
    ActivityService; redirects to post_path(@post) with notice
    "You shared <title>." JSON: render show, 201.
  - On failure: flash alert with error messages; redirect back to the post;
    JSON: 422 with errors.
- Share model (app/models/share.rb): after_create send_email - emails every
  user of the post who has daily_notifications? and track_notifications?,
  via UserMailer.send_tracking_email.

## 3. Old tables (db/schema.rb)

- shares (lines 651-658): user_id (not null), shareable_id, shareable_type
  (polymorphic), created_at, updated_at; index on user_id; foreign key to users.
- Writes also touch activities (via ActivityService) and sends mail.

## 4. Where it fits here

- Data already kept: src/rooms/reactions/migrations/0002-shares-and-item-flags.sql
  has reactions_shares (post_id, person_id, at). Grep for "shares" finds it.
- Functions to reuse: src/rooms/reactions/offers.tsx - sharesOf (line 224),
  sharedBy, the share insert at line 442, and ReportShare (line 255) which
  already renders the Share button and count.
- Missing: nothing for Post shares. The old polymorphic shareable_type/id is
  narrowed here to posts only (reactions_shares has no item kind). Email on
  share is not wired here (see notifications room).

## 5. Closest page already built here

- src/rooms/posts/offers.tsx lines 3300, 3462-3466 and 3666: post view renders
  ReportShare with shares count and mine flag. Copy that pattern; the create
  action itself is the POST to /reactions/:postId/share handled in the
  reactions room.

## 6. Journey outline

1. Open a post signed out: Share shows count only, no button (checks
   signedIn branch).
2. Sign in, open the post: Share button shows (checks mine=false).
3. Click Share: POST inserts into reactions_shares; count goes up by one;
   button becomes "Already Shared by me" (checks insert and mine=true).
4. Click Share again: not possible, button is inert (checks primary key
   post_id+person_id).
5. Visit own profile wall: shared posts list includes it (checks sharedBy).

## 7. Questions or traps

- The old view is an empty scaffold; the real work is all in the controller.
- Controller trusts params user_id: a caller could create a share for someone
  else. Here we use the signed-in actor instead.
- Controller does Post.find on shareable_id even when shareable_type is not
  Post - would crash for other types; redirect target assumes a Post.
- Old model emails all post users on every share (deliver_now, in-request);
  slow and noisy. NP Light does not send these mails yet.
- Old table allows shares of any shareable_type; reactions_shares is posts
  only. If shares of other kinds are needed later, the table must change.
