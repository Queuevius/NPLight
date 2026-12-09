# federated_posts/index

Old address: /federated_inbox (route line 422 of config/routes.rb:
`get 'federated_inbox', to: 'federated_posts#index', as: :federated_inbox`).
Area: Messages, groups, notifications.

## 1. What the old page shows

app/views/federated_posts/index.html.erb. Two columns (8/4 split).

Main column, card "Fediverse Inbox", subtitle "Posts from people you follow
across the Fediverse":

- For each federated post, newest first:
  - avatar (40px round) or a grey circle with the user's initials or '?'
  - name (post.user&.name, else "Unknown User"), a bullet, then
    time_ago_in_words(post.created_at) + " ago"
  - post content via simple_format
  - if post.federated_url is present: link "View original post" to it,
    new tab, rel noopener noreferrer
- Pagination (kaminari paginate @federated_posts)
- If none: "No federated posts yet. Follow some users on the Fediverse to
  see their posts here!"

Sidebar:

- Card "Recent Notifications": for each notification, 32px avatar or grey
  circle with initials, then "**<from_user name or Someone>** shared a new
  post" and time_ago_in_words(notification.created_at) + " ago".
  Pagination with param_name :notifications_page. If none: "No new
  notifications".
- Card "Quick Actions": one button, link "Follow Someone New" to
  new_remote_follow_path. A second button "Manage Follows" to
  remote_follows_path is commented out.

## 2. What each button and form does

- "Follow Someone New": GET new_remote_follow_path, the old
  remote_follows/new form (rebuilt already at /fediverse).
- "View original post": plain external link, no action.
- No forms or POSTs on this page. Controller index (line 4 of
  federated_posts_controller.rb) only reads:
  - fetch_followed_federated_posts: RemoteFollow rows for the user with
    status ACCEPTED, and for each actor_id calls
    FederatedPostsFetcher.fetch_user_posts_from_actor_id (live fetch from
    the other server, with puts debug lines), concatenates, sorts by
    created_at descending. Not paginated in memory beyond kaminari.
  - @notifications: current_user.notifications where action =
    Notification::NOTIFICATION_TYPE_ACTIVITYPUB_POST_SHARED, includes
    notifiable and from_user, newest first, 10 per page.
- After: nothing changes, no redirect. Writes nothing.

## 3. Old tables it reads or writes

Reads only (db/schema.rb):

- remote_follows (line 606): actor_id, user_id, follower_url,
  follower_inbox, status, target_url. Uses user_id, status, actor_id.
- notifications (line 454): recipient_id, actor_id, read_at, action,
  notifiable_id, notifiable_type, post_id. Uses recipient (via current
  user), action, notifiable, from_user (actor), created_at.
- users: avatar, name (for post.user and notification.from_user).
- posts: content, created_at, federated_url (columns at schema lines
  557-559: federated, federated_url, federated_author).
  Writes: none.

## 4. Where it fits here

- Follows: src/core/federation/migrations/0002-follows.sql keeps
  core_federation_follows (name, actor_url, status pending/accepted,
  made_at). Matches remote_follows; status ACCEPTED = accepted.
- Feed posts: src/core/federation/migrations/0003-received-posts.sql
  keeps core_federation_posts; kit.fediverse.feed(name, search, page)
  in src/core/federation/offers.ts (line 404) already returns one page
  of posts from people followed, newest first, and
  kit.fediverse.following(name) (line 394) lists accepted follows.
- Notifications: src/rooms/notifications/migrations/0001-notifications.sql
  keeps notifications_items (person_id, text, link, seen, at);
  notifyPerson in src/rooms/notifications/offers.tsx (line 207) writes
  them. Missing: a way to list a person's items here (a read function
  like unreadCount exists at line 23, but a paged list of "shared a post"
  notices does not).
- Missing overall: nothing table-wise; what is missing is a page route
  that combines kit.fediverse.feed with a notifications list, and the
  old page's live-fetch behaviour (the old controller fetched posts from
  the other server on every view; here posts arrive and are stored).

## 5. Closest page already built here

src/rooms/fediverse/offers.tsx, the /fediverse/feed route (line 101):
same idea, posts from people followed on other servers, newest first,
ten to a page, with a search box. Copy its layout and paging; drop the
search box, add the notifications sidebar card and the Quick Actions
button linking to /fediverse.

## 6. Journey outline

1. Sign in, follow someone on another server at /fediverse, wait for or
   accept the follow. Check: follow shows Active in the list.
2. That person posts on their server; the post is received and stored.
   Check: core_federation_posts has a row.
3. Visit the inbox page. Check: the post shows with name, time ago,
   content, and a "View original post" link to the source URL.
4. Have the person share a post that raises a "shared a post" notice.
   Check: sidebar shows "<name> shared a new post" with time ago.
5. Add more than ten notices. Check: sidebar paginates on
   notifications_page, ten at a time.
6. Sign out and visit the page. Check: sent to sign-in (old controller
   has authenticate_user!).
7. Follow nobody. Check: empty message "No federated posts yet..." and
   "No new notifications".

## 7. Questions or traps

- The old controller fetches posts live from each followed actor on
  every page view (FederatedPostsFetcher) and has puts debug lines.
  Slow and noisy; NP Light stores received posts instead, so the page
  should only read. Do not copy the live fetch.
- Posts are sorted in Ruby by DateTime.parse(post['created_at']) with
  no guard; a bad date would crash the page. Here sorting is in SQL.
- The main post list is paginated by kaminari over an in-memory array,
  so paging refetches every followed actor each time.
- post.user may be nil (view uses post.user&. everywhere, shows
  "Unknown User"); remote posts likely have no local user at all. The
  new page should show the remote actor's name, not a local user.
- The sidebar only shows one notification type
  (ACTIVITYPUB_POST_SHARED); other notices are invisible here.
- "Manage Follows" is commented out in the old view; leave it out or
  link to /fediverse which already lists follows.
- The old route name is federated_inbox but the controller/view are
  federated_posts; pick one name in NP Light and note the old address
  /federated_inbox for redirects.
