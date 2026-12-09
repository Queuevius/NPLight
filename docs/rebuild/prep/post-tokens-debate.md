# post_tokens/debate

Old address: /post_tokens/:id/debate (also matched as a collection route
`get 'debate'` inside `resources :post_tokens`, routes.rb line 330).

## 1. What the old page shows

From app/views/post_tokens/debate.html.erb, top to bottom:

- A tutorial pop-up modal (shared/_tutorial.html.erb) if the user has an
  unviewed user_tutorials row for link "post_tokens/debate".
- H1 "Debate".
- "Back" button (btn-primary) only if the token has post_id or group_id;
  goes to the post or the group.
- The token's content, full width, with a bottom border.
- Three equal columns, each with an H3 and an arguments list
  (post_tokens/_arguments.html.erb):
  - "For" (debate_type 'for', placeholder "Argument For")
  - "Other" (debate_type 'neutral', placeholder "Argument Neutral")
  - "Against" (debate_type 'against', placeholder "Argument Against")
- Each argument row: like count, up-arrow link, down-arrow link, flag
  count, then the argument text, then an hr.
- At the bottom of each column: a collapsible form (id intro-<type>)
  with hidden fields user_id, post_token_id, post_id, debate_type, a
  3-row text area (froala-editor class), and an "Add" submit button;
  below it an "Add" button that toggles the form and switches its own
  label to "Cancel".
- If the token is missing: a warning "Content not available, this token
  or owner of this token was deleted".
- _tokens.html.erb is commented out in the view (line 1), so the token
  type heading it would show never appears.

## 2. What each button and form does

- Back: link only, no controller change; goes to post_path(post_id) or
  group_path(group_id).
- Up arrow: PATCH /likes/upvote (likes_controller.rb line 45). Creates a
  Like row (likeable_type TokenAnsDebate). If already up-voted it
  redirects with alert "You have already up-voted."; if down-voted first
  it deletes the user's Flag then saves the Like. Redirects to
  /post_tokens/debate?id=<token id> (a broken address, see section 7).
- Down arrow: PATCH /likes/downvote (line 71). Creates a Flag row
  (flagable_type TokenAnsDebate); mirror logic, deletes the Like if the
  user had up-voted. Same broken redirect.
- Add (form): POST to token_ans_debates create (resources
  :token_ans_debates, routes.rb line 335). Inserts a token_ans_debates
  row with user_id, post_token_id, post_id, debate_type, content, then
  redirects back to the debate page.
- Add/Cancel toggle button: JavaScript only, shows or hides the form.
- Tutorial modal close: POST /user_tutorials/update_viewed marks the
  user_tutorials row viewed = true.

## 3. Old tables it reads or writes (db/schema.rb)

- post_tokens (line 478): reads id, content, post_id, group_id.
- token_ans_debates (line 711): reads user_id, post_id, post_token_id,
  content, debate_type ('for' | 'neutral' | 'against', model constants
  at app/models/token_ans_debate.rb lines 14-16); writes the same on
  create.
- likes (line 403): user_id, likeable_id, likeable_type; count per
  argument.
- flags (line 306): user_id, flagable_id, flagable_type, reason; count
  per argument.
- user_tutorials (line 817): link, content, viewed, user_id; read for
  the pop-up, written by update_viewed.

## 4. Where it fits here

- The tokens room already keeps all of it. src/rooms/tokens/migrations/
  0001-tokens.sql has tokens_tokens (kind 'debate'), tokens_replies
  (side 'for' | 'neutral' | 'against'), tokens_votes (one up/down per
  person). Grep for token_ans_debates finds nothing else; the mapping is
  post_token -> tokens_tokens, token_ans_debate -> tokens_replies,
  likes/flags -> tokens_votes.
- Reusable functions in src/rooms/tokens/offers.tsx: tokenById,
  repliesOf (line 85, sorts by up votes like the old page), newToken.
- Nothing is missing in tables or functions; the debate page is already
  rebuilt inside the token page (see section 5). Only the separate
  /post_tokens/:id/debate address is gone, folded into /tokens/:id.

## 5. Closest page already built here

src/rooms/tokens/offers.tsx, GET /tokens/:id (router.get("/:id")). It
renders the same page: H1 with the kind name, Back link, token words,
three side sections (For / Other / Against via SIDES), vote counts with
up and down arrows, Add/Cancel details form per side, and a
"Content not available" path via notFound. Copy this page; the old
debate route is just a second address for it.

## 6. Journey outline

1. Open /tokens/:id for a debate token with no sign-in: check the three
   columns show, counts show, no vote arrows, no Add form.
2. Sign in, open the same page: check arrows and Add buttons appear.
3. Press Add in the For column: check the form opens and the button
   says Cancel; press again to close.
4. Add an argument for: check it lands in the For column with 0/0
   counts, and the token owner gets a notification.
5. Up-vote it: check count becomes 1 and the arrows disappear (one vote
   per person, tokens_votes primary key).
6. Down-vote from another account, then up-vote from the same account:
   check the vote flips rather than doubling.
7. Open a deleted or unknown token id: check the not-found path.
8. Try adding an argument with side "answer" on a debate: check it is
   rejected (redirect back, no row).

## 7. Questions or traps

- The old vote redirect builds "/post_tokens/debate?id=..." from
  post_token_type, which is 'debate' - that address never matches the
  show route, so after voting users hit a bad page. The new page
  redirects to /tokens/:id instead; keep that.
- The old page counts flags as "down votes" and likes as "up votes";
  they are separate tables, so a user could have both. tokens_votes
  allows only one row per person; that is the intended fix.
- The vote links pass current_user.id in the URL and trust it; the new
  code takes the actor from the session.
- The old upvote/downvote "already voted" checks redirect with an alert
  but the arrows are still shown (the voted? guard is commented out),
  so double voting was possible until the server caught it.
- The tutorial modal posts to /user_tutorials/update_viewed with no
  authenticity token; the onboarding room here handles tutorials
  differently, so do not copy that ajax call.
- _tokens.html.erb is dead code (commented out at debate.html.erb
  line 1); do not rebuild it.
- The old form posts user_id as a hidden field; the new code must take
  the signed-in person, never a form field.
