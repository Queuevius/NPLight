# post_tokens/question

Old address: /post_tokens/:id/question (collection GET, config/routes.rb:326-332).
Controller: app/controllers/post_tokens_controller.rb, action `question` at line 82.

## 1. What the old page shows (in order)

- shared/_tutorial.html.erb: a modal with tutorial text, shown once, marks
  viewed via POST /user_tutorials/update_viewed on close.
- H1: "Question" (centered).
- If the token exists:
  - "Back" button (btn-primary) -> post_path(post_id) if post_id set,
    else group_path(group_id); hidden if neither is set.
  - The token's content (@post_token.content), full width, bottom border.
  - H3 "Answers".
  - For each answer (TokenAnsDebate), sorted by like count desc:
    - like count, up-arrow link, down-arrow link (or grey disabled
      arrows titled "You already voted" if voted?), flag count,
      then the answer text, then an hr.
  - If none: "No answers added yet" (text-warning).
  - A collapsible form (id "intro", toggled by an "Add" button that
    switches its label to "Cancel"): hidden fields user_id,
    post_token_id, post_id; a required 3-row text area placeholder
    "Add Answer" (froala-editor id); submit button "Add".
- If the token is missing: warning "Content not available, this token
  or owner of this token was deleted".
- Inline style block and a small script for the Add/Cancel toggle.

## 2. What each button and form does

- Back: plain link to the post or group page.
- Up vote: PATCH /likes (upvote_likes_path) with likeable_id,
  likeable_type 'TokenAnsDebate', user_id, post_token_type 'question',
  post_token_id; remote (ajax). Creates a Like row.
- Down vote: PATCH /likes (downvote_likes_path) with flagable_id,
  flagable_type 'TokenAnsDebate', same extras. Despite the name it
  goes through the likes controller too.
- Add answer form: POST to token_ans_debates (form_with model
  @token_ans_debate, resources :token_ans_debates, routes.rb:334).
  Creates a TokenAnsDebate with user_id, post_token_id, post_id,
  content. Then redirects to the show page of that record
  (standard resources behavior), not back to this page.
- Tutorial modal close: POST /user_tutorials/update_viewed.

## 3. Old tables (db/schema.rb)

- post_tokens (line 478): user_id, post_id, content, post_token_type,
  group_id, topic_id. Read only here.
- token_ans_debates (line 711): user_id, post_id, post_token_id,
  content, debate_type. Read (answers list) and written (new answer).
- likes (line 403): user_id, likeable_id, likeable_type. Read via
  left_joins count; written by the vote links.

## 4. Where it fits here

- The data lives in src/rooms/tokens: tokens_tokens (the question
  token), tokens_replies (side 'answer'), tokens_votes (one vote per
  person). Migrations: src/rooms/tokens/migrations/0001-tokens.sql.
- Reusable offers in src/rooms/tokens/offers.tsx: tokensOf,
  tokenById, repliesOf (already returns ups, downs, myVote sorted by
  ups desc), newToken, and the reply insert in the room router.
- Nothing missing: all three old tables have a home. No new table or
  function needed; the question view is already partly built.

## 5. Closest page already built

src/rooms/tokens/offers.tsx token show route (GET /tokens/:id,
around line 270): it renders the token body, an "Answers" section
with "No answers added yet" empty state, an add-answer form, and a
Back link to the post. Copy that; the old page is the same idea.

## 6. Journey outline

1. Open /tokens/:id for a question token: check the body, the
   "Answers" heading, and the empty message when none.
2. Add an answer while signed out: expect redirect to sign-in, no row.
3. Add an answer signed in: expect a new tokens_replies row with side
   'answer', a notification to the token owner, redirect back.
4. Vote on the answer: check tokens_votes gets one row, ups count
   rises, a second vote does not duplicate.
5. Open a deleted or wrong id: expect not found, not a crash.
6. Back link goes to the parent post page.

## 7. Questions or traps

- The down vote uses downvote_likes_path with flagable_* param names
  but posts to the likes controller; the naming is confusing and the
  flag count shown is argument.flags.count, which may not match what
  the down vote actually writes.
- voted? is not defined in this controller's visible code; check
  application controller before trusting the "already voted" branch.
- The new-answer form redirects to the token_ans_debate show page,
  not back to the question; the new site should return to the token.
- The Back button is skipped when both post_id and group_id are nil,
  so a token can be a dead end.
- The old page shows answers of all debate types (no debate_type
  filter in the question action), unlike the debate action which
  splits for/against.
- The tutorial modal posts update_viewed with a plain id, easy to
  forget in a rebuild; decide whether NP Light needs it at all.
