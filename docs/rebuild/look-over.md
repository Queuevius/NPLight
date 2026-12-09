# Choices an AI made, for a person to look over

When an AI helper builds a page and has to choose something the old site doesn't settle, it
builds its best guess and writes it here under the page's name, then carries on. Look these
over with `node tools/rebuild.ts review`, change what you want, and delete the lines you have
dealt with.

Each line: what was chosen, what else it could have been, and the file.

## home/about_us, home/terms, home/privacy, home/careers, home/contact_us

- Chose a new room, site-pages, for the five footer pages; the old site kept them in home.
  Could have gone in an existing room, but none is about the site itself.
- The old words with outside links live in src/core/adapters/site-texts.ts (outside addresses
  are only allowed there). Curly quotes and dashes are kept as HTML character codes.
- About Us pictures are kept in the copy's files, not in this code (it keeps no picture files);
  tools/site-pictures.ts copies them from the old code. Careers has no VolunteerMatch logo.
- The footer's API Docs link is left out: this copy has no API docs page.
- FAQs: the questions and answers are imported from the old site; answers are cleaned like posts.
  The site-pages.write rule (master admins only) was added to the who-can-do-what table.

## admin/users/user_history

- The old page listed a person's public_activity rows (posts, comments, gigs, messages, tokens
  they created, updated or destroyed). This copy keeps no activities table, so the closest
  record of what a person did is the versions they saved. Chose to show each saved version the
  person wrote, newest first, as "updated a post <title>". Could instead have shown nothing, or
  built a new activities table (a bigger change). The function is historyOf in
  src/rooms/versions/offers.tsx; the page is in src/rooms/admin/offers.tsx.
- The old search form's From and To dates and Items per page (10, 20, 50, 100) are kept; the
  Clear Search button is a plain link back to the page (the old one cleared the date boxes with
  a script and submitted). The old page's per-activity profile image, "User iP:" line and the
  per-type wording (gig, message, token) are left out: this copy has no such data for them.
- The old page's pagination is kept as Prev/Next, as the other admin lists here.

## admin/answers/index

- The old page listed Answer rows (a user's answer to a question: columns Id, User, Body). This
  copy keeps no answers table of its own; the closest record is a survey answer (survey_answers
  in the survey room), so each row is one survey answer and the question's words stand in for
  the old Body. Could instead have shown nothing, or built a new answers table (a bigger
  change). The functions are adminAnswers, deleteAnswers and deleteAllAnswers in
  src/rooms/survey/offers.tsx; the page is in src/rooms/admin/offers.tsx.
- The old page's "New answer" button points at /admin/answers/new, which is a separate page not
  built here yet (admin/answers/show and the new/edit forms are their own tasks). The button is
  kept as the old site had it.
- The old page's Bulk Delete and Delete All Answers forms posted to master_admin paths; here
  they post to /admin/answers/bulk_delete and /admin/answers/all_delete and come back to
  /admin/answers with the old notices. The old select-all checkbox script is kept as a plain
  checkbox (this copy's scripts are tiny inline event attributes only).
- The old address /admin/answers is already this copy's own address, so it is not listed in
  OLD_ADDRESSES (listing it would loop). /master_admin/answers is a separate task.

## admin/answers/show

- The old page showed one Answer row (a user's answer to a question: Id, User, Body) with an
  Edit button and a Destroy button. This copy keeps no answers table of its own; the closest
  record is a survey answer (survey_answers in the survey room), so the page shows the answer's
  Id, User, Question, Body and Created at, and the question's words stand in for the old Body.
  Could instead have shown nothing, or built a new answers table (a bigger change). The
  function is adminAnswer in src/rooms/survey/offers.tsx; the page is in
  src/rooms/admin/offers.tsx.
- The old page's Edit button points at /admin/answers/:id/edit, which is a separate page not
  built here yet (the new/edit forms are their own tasks). The button is kept as the old site
  had it.
- The old page's Destroy form posted to a master_admin path; here it posts to
  /admin/answers/:id/destroy and comes back to /admin/answers with the old notice. The old
  address /admin/answers/:id is listed in OLD_ADDRESSES (the old id is a number, mapped through
  oldSiteId with the "answer" kind). /master_admin/answers/:id is a separate task.

## admin/blocked_ips/edit

- The old page was the admin form for changing one BlockedIp row (an address that is refused,
  with a note saying why): an Ip field, a Note field and an Update Blocked IP button, plus a
  Show link back to the record. The old site's own files were not in this copy, so the page is
  built from the plain admin form layout already used by the other admin pages here (the same
  Field, Button and admin-head pieces as admin/posts/edit). Could instead have been a bare
  single-field form, but the two fields match the old BlockedIp record.
- The old site kept blocked IPs in its own table. This copy keeps no blocked_ips table of its
  own; the closest home is the moderation room (it already holds the banned-word list), so the
  data lives in moderation_blocked_ips and the admin room calls that room's functions
  blockedIp and saveBlockedIp in src/rooms/moderation/offers.tsx. Could instead have put the
  table in the admin room, but blocked IPs are a moderation concern. The page is in
  src/rooms/admin/offers.tsx.
- The old page's Show link points at /admin/blocked_ips/:id, which is a separate page not built
  here yet (admin/blocked_ips/show is its own task). The button is kept as the old site had it.
- The old address /admin/blocked_ips/:id/edit is listed in OLD_ADDRESSES (the old id is a
  number, mapped through oldSiteId with the "blocked_ip" kind). /admin/blocked_ips and
  /admin/blocked_ips/new are separate tasks.
