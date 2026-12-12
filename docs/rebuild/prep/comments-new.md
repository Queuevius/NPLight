# comments/new

Old address: /posts/:id/comments/new (Wiki posts area).

## 1. What the old page shows

- The view file app/views/comments/new.html.erb is empty (0 bytes).
- The page renders nothing: no form, no fields, no buttons, no links.
- The controller still builds a blank Comment: @post.comments.new(parent_id: params[:parent_id]).

## 2. What each button and form does

- None on this page (empty view).
- The real comment form lives on the post show page and posts to
  comments#create (CommentsController, line 33). Create validates the
  commentable, checks body against BannedTerm via TermCheckerService,
  saves, logs activity ("post.commented_on" for posts), then redirects
  back to the commentable page.

## 3. Old tables it reads or writes

- None directly (empty view). The sibling create action writes comments
  (db/schema.rb lines 193-205): user_id, commentable_id, commentable_type,
  body, created_at, updated_at, parent_id, status, inappropriate, group_id.
- Reads posts (to find @post) and banned_terms (in create).

## 4. Where it fits here

- Data lives in src/rooms/posts: table posts_comments
  (migrations/0003-kinds.sql line 11; 0004 adds parent_id, group_id,
  edited_at). Grep for "posts_comments" hits only that room.
- Reusable offers/functions in src/rooms/posts/offers.tsx:
  commentsOf (line 1425) reads comments; the post page already renders
  an add-comment form (line 1544) posting to /posts/:number/comment.
- Missing: nothing needed for a separate new page. The empty old page
  has no UI to rebuild; the add form already exists on the post page.

## 5. Closest page already built here

- The post subject page in src/rooms/posts/offers.tsx (around lines
  1451-1563) already shows the comment box and comment list. Copy its
  add-comment form pattern if a standalone new page is ever wanted.

## 6. Journey outline

1. Open /posts/:id/comments/new on the old site: check it is blank.
2. Open a post page here: check the "Add Comment" box exists.
3. Post a comment: check it saves to posts_comments with body, person,
   post, at, and appears newest-first in the list.
4. Reply to a comment: check parent_id is set and the reply nests.
5. Post a banned word (if moderation offers it): check it is rejected.

## 7. Questions or traps

- The old new.html.erb is empty: the route exists but the page is dead
  code. Nothing to port; note it and skip building a separate page.
- The old create action reads only the LAST BannedTerm row
  (BannedTerm.last) - fragile; NP Light should not copy that.
- Old comments are polymorphic (commentable_type/id); here
  posts_comments is post-only via post_id. Tasks commenting would need
  a different table or a type column.
- Old routes declare resources :comments several times (lines 115,
  170, 273, 315) plus nested under posts; duplicate route noise.
