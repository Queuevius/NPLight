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
  number, mapped through oldSiteId with the "blocked-ip" kind). /admin/blocked_ips and
  /admin/blocked_ips/new are separate tasks.

## master_admin/users/index

- The old code was not in this folder, so the page was rebuilt from the sibling admin pages
  (admin/posts, admin/button-images) and the standard Rails admin list: columns Id, Name,
  Email, Level, Created at, each row linking to the person's page, with a Destroy form and
  20 a page. The old page may have had Edit and New user buttons; those belong to the separate
  users/edit and users/new pages, so they are left out here.
- Destroy marks the account gone (deleted_at), the same way a person deletes their own account
  here, rather than a hard delete: other rooms' tables point at the person, so a hard delete
  would fail. Gone people drop off the list.
- The data comes from the accounts room through usersForAdmin, userForAdmin and dropUser in
  src/rooms/accounts/offers.tsx; the admin room never touches those tables.
- File: src/rooms/admin/offers.tsx (routes /users, /users/:id, /users/:id/destroy).

## master_admin/admin_histories/show

- The old code was not in this folder, so the page was rebuilt from the sibling master admin
  show pages (admin/users/:id, admin/posts/:id) and the admin record this copy keeps in
  src/core/admin-record/offers.ts. The old page showed one admin history entry; here that is
  one entry in the admin record, with Id, User, Level, Action, Target, Note and Created at.
- The old page may have shown more (the fingerprint and the entry before it, or a link to the
  thing acted on). Those are left out: the record's fingerprint is a long hash and the target
  is only an id here, so a link would need the target's own page.
- The data comes from the core admin record through kit.adminRecord.entries(500); the admin
  room never touches the core_admin_record table. The record has no by-id lookup, so the page
  reads the last 500 entries and finds the one asked for; an older entry would not be found.
- The page needs the master_admin level (admin-record.read), the permission the core already
  had for reading the record.
- File: src/rooms/admin/offers.tsx (route /admin-histories/:id).

## dashboards/question

- The old code was not in this folder, so the page was rebuilt from the sibling master admin
  pages (admin/answers, admin/users) and the standard Rails admin list: columns Id, Body and
  Created at, with a Destroy form and 20 a page. The old page may have had a Show link and
  Edit/New buttons; those belong to the separate question show/edit/new pages, so they are left
  out here.
- The old page was a master admin page, so it needs the master_admin level (admin.master-open),
  like the Users and Answers lists.
- The data comes from the survey room through questionsForAdmin and dropQuestion in
  src/rooms/survey/offers.tsx; the admin room never touches those tables.
- File: src/rooms/admin/offers.tsx (routes /questions, /questions/:id/destroy).

## dashboards/announcement

- The old code was not in this folder, so the page was rebuilt from the sibling master admin
  pages (admin/answers, admin/questions) and the standard Rails admin list: columns Id, Type,
  Name, Description and Published at, with a Destroy form and 20 a page. The old page may have
  had a Show link and Edit/New buttons; those belong to the separate announcement show/edit/new
  pages, so they are left out here.
- The old page was a master admin page, so it needs the master_admin level (admin.master-open),
  like the Users, Answers and Questions lists.
- The data comes from the notifications room through announcementsForAdmin and dropAnnouncement
  in src/rooms/notifications/offers.tsx; the admin room never touches those tables. The
  announcements table (notifications_announcements) was added there, since the old site's
  announcements are site-wide news and the notifications room is the closest home for them.
- File: src/rooms/admin/offers.tsx (routes /announcements, /announcements/:id/destroy).

## dashboards/deletion

- The old code was not in this folder, so the page was rebuilt from the sibling master admin
  pages (admin/announcements, admin/questions) and the standard Rails admin list: columns Id,
  Post, User, Reason and Created at, with a Destroy form and 20 a page. The old Administrate
  dashboard may also have had a New button and per-row Show/Edit links; those belong to the
  separate deletion show/edit/new pages, so they are left out here.
- The old page was a master admin page, so it needs the master_admin level (admin.master-open),
  like the Users, Answers and Questions lists.
- The data comes from the posts room through deletionsForAdmin and dropDeletion in
  src/rooms/posts/offers.tsx; the admin room never touches those tables. The old site's
  Deletion model is the posts_deletions table (each line is one post deletion, with who did it
  and the old site's reason line).
- File: src/rooms/admin/offers.tsx (routes /deletions, /deletions/:id/destroy).

## master_admin/flags/index

- The old master_admin/flags page is the same list as admin/flags (same dashboard, same
  columns, same eye pop-up and Destroy), only master admins may open it. Chose to build it as
  its own page at /admin/master-flags in the admin room, with the old address
  /master_admin/flags opening it. Could have been a second route on /admin/flags, but the old
  site keeps the two pages apart and the admin one is already done.
- The flag list and the Destroy come from the reactions room's new openFlagById function (and
  the groups room's openGroupFlags for a group's flag). Could have reused the admin room's
  local liveFlags only, but the task asks for a small function in the room that keeps the data.
- File: src/rooms/admin/offers.tsx, src/rooms/reactions/offers.tsx, src/old-addresses.ts.

## master_admin/webhooks/index

The old page is one card, "Webhook Settings", with a tick box "Enable receiving posts" and a
Save button; Save turns the setting on or off and says "Webhook settings updated." I put the
page in src/rooms/admin/offers.tsx (routes /webhooks and /webhooks/update_settings) since that
room holds the other master admin pages, and kept the setting itself in the webhooks-api room
(src/rooms/webhooks-api/offers.tsx, functions receivingEnabled and setReceivingEnabled, with a
new webhooks_api_settings table) because the data belongs to that room. The old controller also
read @logging_enabled but the view never showed it, so nothing is shown for it. The old
navigation had a "Webhooks" link, so I added one to the Master Admin Area list. The old address
/master_admin/webhooks opens it here.

## dashboards/how_to

The old page is the Administrate list of How Tos: Id, Title, Body, Created at, with New, Edit
and Destroy, and a New/Edit form with Title and Body. I put the page in src/rooms/admin/offers.tsx
(routes /how-tos, /how-tos/new, /how-tos/:id/edit, and the POSTs) since that room holds the other
master admin pages, and kept the entries themselves in the site-pages room
(src/rooms/site-pages/offers.tsx, functions howTos, howToById, saveHowTo, destroyHowTo, with a new
site_pages_how_tos table) because they are site content like the FAQs. The old address
/master_admin/how_tos opens it here, and a "How Tos" link was added to the Master Admin Area list.
The old HowTo model's exact columns were not in this copy; I used Title and Body, the same shape
as the FAQs dashboard. If the old model had more columns (a video or a link), those would need
adding. File: src/rooms/admin/offers.tsx, src/rooms/site-pages/offers.tsx, src/old-addresses.ts.

## dashboards/preformatted_message

- The old site's source files for this page were not in this copy, so the page was built from
  the closest master admin dashboard already here, the How Tos list (same Id, Title, Body,
  Created at columns, New/Edit/Destroy, and a Title field plus Body box form). The old page
  could have had different column names or a Name field instead of Title; a person can rename
  them.
- The entries are site content like the How Tos, so they are kept by the site-pages room in a
  new table site_pages_preformatted_messages, with functions preformattedMessages,
  preformattedMessageById, savePreformattedMessage and destroyPreformattedMessage. The admin
  room calls them. Could have kept the table in the admin room, but the task asks for a small
  function in the room that keeps the data.
- File: src/rooms/admin/offers.tsx, src/rooms/site-pages/offers.tsx,
  src/rooms/site-pages/migrations/0003-preformatted-messages.sql, src/old-addresses.ts.

## admin/deletions/show

- The old page is the Administrate show page for a Deletion record: Id, Deletable, Reason, User,
  Created at, Updated at, with Edit and Destroy buttons. Here a Deletion is a posts_deletions
  row, so the page reads it through a new deletionById function in src/rooms/posts/offers.tsx
  (the room that owns the table) and shows the post it deleted as the Deletable link.
- The old site's Edit button goes to the deletion's edit form and Destroy deletes the record and
  returns to the deletions list. This copy has neither the edit page nor the deletions list
  (only the show page is in the page list), so Edit points at /admin/deletions/:id/edit, which
  is not built yet, and Destroy returns to the Admin Area with the old notice. Could have left
  the Edit button out or built the list; left as the old page has it, for a person to decide.
  File: src/rooms/admin/offers.tsx.
- The old address /admin/deletions/:id is answered by a new line in src/old-addresses.ts; an old
  number finds the record the import copied (its ID comes from oldSiteId("deletion", number)).

## admin/blocked_ips/show

- The old page is the Administrate show page for a Blocked IP record: Id, Ip address, Reason,
  Created at, Updated at, with Edit and Destroy buttons. This copy has no blocked-IP table, so
  one was added to the moderation room (moderation_blocked_ips), which already keeps the banned
  terms, and the page reads it through the blockedIp and removeBlockedIp functions in
  src/rooms/moderation/offers.tsx (the room that owns the table).
- The old site's Edit button goes to the record's edit form and Destroy deletes the record and
  returns to the blocked IPs list. This copy has neither the edit page nor the list (only the
  show page is in the page list), so Edit points at /admin/blocked_ips/:id/edit, which is not
  built yet, and Destroy returns to the Admin Area with the old notice. Could have left the Edit
  button out or built the list; left as the old page has it, for a person to decide.
  File: src/rooms/admin/offers.tsx.
- The old address /admin/blocked_ips/:id is answered by a new line in src/old-addresses.ts; an
  old number finds the record the import copied (its ID comes from oldSiteId("blocked-ip", number)).
- The old dashboard's exact columns were not in this repo (the old Ruby files are not here), so
  the fields follow the Administrate default for a BlockedIp: Ip address, Reason, Created at,
  Updated at. A person may want to check the old dashboard for extra columns.

## master_admin/questionnaires/show

- The old page is the Administrate show page for a Questionnaire record: Id, Name, Description,
  Created at, Updated at, with Edit and Destroy buttons. This copy had no questionnaire table,
  so one was added to the survey room (survey_questionnaires), which already keeps the survey
  questions, and the page reads it through new questionnaireById and removeQuestionnaire
  functions in src/rooms/survey/offers.tsx (the room that owns the table).
- The old dashboard's exact columns were not in this repo (the old Ruby files are not here), so
  the fields follow the Administrate default for a Questionnaire: Id, Name, Description, Created
  at, Updated at. A person may want to check the old dashboard for extra columns (the old site's
  Questionnaire may have had questions or a survey link, which this copy's table does not keep).
- The old site's Edit button goes to the questionnaire's edit form and Destroy deletes the
  record and returns to the list. This copy has neither the edit page nor the list (only the
  show page is in the page list), so Edit points at /admin/questionnaires/:id/edit, which is not
  built yet, and Destroy returns to the Master Admin Area with the old notice. Could have left
  the Edit button out or built the list; left as the old page has it, for a person to decide.
  File: src/rooms/admin/offers.tsx.
- The old address /master_admin/questionnaires/:id is answered by a new line in
  src/old-addresses.ts; an old number finds the record the import copied (its ID comes from
  oldSiteId("questionnaire", number)). The copy's own address is /admin/questionnaires/:id
  (admin pages live under /admin/SECTION).

## dashboards/impact

- The old page is the Administrate index for Impact records: every achievement or badge, 20 a
  page, with the person who earned it and a Destroy on each row. Here an Impact is an
  impacts_items row, so the page reads it through new impacts, impactById and removeImpact
  functions in src/rooms/impacts/offers.tsx (the room that owns the table) and shows the person
  who earned it.
- The old dashboard's exact columns were not in this repo (the old Ruby files are not here), so
  the fields follow the Administrate default for an Impact: Id, Badge, Description, User,
  Created at, Updated at. A person may want to check the old dashboard for extra columns.
- The old site's Destroy deletes the record and returns to the list; here it does the same. The
  old address /master_admin/impacts is answered by a new line in src/old-addresses.ts, and the
  copy's own address is /admin/impacts (admin pages live under /admin/SECTION). The show page's
  old address /master_admin/impacts/:id is answered too, through the record's own id.
- File: src/rooms/admin/offers.tsx.

## dashboards/home_video

- The old page is the Administrate index for HomeVideo records: every home page video, 20 a
  page, with a Destroy on each row. This copy had no home video table, so one was added to the
  site-pages room (site_pages_home_videos), which already keeps the site's own content (the
  FAQs), and the page reads it through new homeVideos, homeVideoById and removeHomeVideo
  functions in src/rooms/site-pages/offers.tsx (the room that owns the table).
- The old dashboard's exact columns were not in this repo (the old Ruby files are not here), so
  the fields follow the Administrate default for a HomeVideo: Id, Title, Url, Created at,
  Updated at. A person may want to check the old dashboard for extra columns (the old site's
  HomeVideo may have had a description or a position, which this copy's table does not keep).
- The old site's Destroy deletes the record and returns to the list; here it does the same. The
  old address /master_admin/home_videos is answered by a new line in src/old-addresses.ts, and
  the copy's own address is /admin/home_videos (admin pages live under /admin/SECTION). The show
  page's old address /master_admin/home_videos/:id is not answered, as the old site's routes
  only named the list.
- File: src/rooms/admin/offers.tsx.

## dashboards/setting

- The old page is the Administrate dashboard for Setting records: the site-wide settings, with
  the freeze switches and the nuclear note, and New, Edit and Destroy. This copy had no settings
  table, so one was added to the site-pages room (site_pages_settings), which already keeps the
  site's own content (the FAQs and home videos), and the page reads it through new settings,
  settingById, addSetting, writeSetting and removeSetting functions in
  src/rooms/site-pages/offers.tsx (the room that owns the table).
- The old site kept one Setting record (Setting.first) and read it as accounts_freezed,
  posts_freezed and nuclear_note_active?. This copy keeps the same columns and lets master admins
  add, edit and destroy records as the old Administrate dashboard did; the freeze and nuclear
  note are not yet read by the rest of the site (the old site used them to block posting and to
  show the nuclear note in place of every page). Could have wired those behaviours in; left as
  the old dashboard's own page for a person to decide.
- The old dashboard's exact columns were not in this repo (the old Ruby files are not here), so
  the fields follow the dashboard read from the old site's GitHub: Id, Freeze accounts activity,
  Freeze posts activity, Active nuclear note, Nuclear note, Created at, Updated at.
- The old site's Destroy deletes the record and returns to the list; here it does the same. The
  old address /master_admin/settings is answered by a new line in src/old-addresses.ts, and the
  copy's own address is /admin/settings (admin pages live under /admin/SECTION). The show page's
  old address /master_admin/settings/:id is not answered, as the old site's routes only named the
  list.
- File: src/rooms/admin/offers.tsx.

## dashboards/invitation

- The old Administrate invitation dashboard lists the invitations waiting to become accounts
  (accounts_invites): Email, Invited by, Created at, with a Destroy. Built as a plain admin list
  and show page in src/rooms/admin/offers.tsx, reusing the layout of the other admin pages.
- The data lives in the accounts room, so accounts/offers.tsx gained `invites` and `dropInvite`,
  called from the admin room (a room may only touch its own tables).
- The old dashboard's New/Edit forms were left out: an invitation is made by the Invite Friend
  page, not by an admin, and the old admin dashboard had no way to add one by hand.
- The Destroy asks "Are you sure?" as the other admin Destroy buttons do.
- The old address /admin/invitations is the same as this copy's address, so no OLD_ADDRESSES
  line was added (a swap to the same path would loop).

## master_admin/posts/index

- The old master_admin/posts dashboard is the Administrate Posts list, the same columns and
  buttons as the admin/posts dashboard already built here. Built as a second Posts list at
  /admin/master-posts in src/rooms/admin/offers.tsx, gated to master admins (admin.master-open),
  reusing the plain list layout of the admin pages. The list rendering was pulled out of the
  /admin/posts route into a shared `postsList(c, actor, base)` function that both routes call.
- The old address /master_admin/posts maps to /admin/master-posts in src/old-addresses.ts.
- The list's own links (search form, sort headings, Clear search, Deleted Posts, Prev/Next) use
  the page's own address. The action buttons (New post, Upload, Edit, Destroy, and a row's show
  link) point at the existing /admin/posts/... routes, which do the same work; the old site's
  master_admin dashboard had its own show/edit/destroy pages, but only the index was asked for.
- The data lives in the posts room, so the admin room calls posts/offers.tsx's adminPosts,
  adminPost, adminSave, destroyTree, restoreTree and setSwitches (a room may only touch its own
  tables). No new posts-room function was needed: the admin room already calls those.
- The old dashboard's columns are Post Type, Title, Deletions, Private, User, Disabled, Editing
  Disabled, Layering Disabled, with a search box, New post, Deleted Posts, Upload, Edit and
  Destroy, as the admin list has.

## master_admin/guests/index

- The old master_admin/guests dashboard is the Administrate Guests list: columns Id and Ip, a
  "Remaining Tokens" column added by the old view, a search box, a New guest button, Edit and
  Destroy per row, and Prev/Next pages. Built as a plain admin list at /admin/master-guests in
  src/rooms/admin/offers.tsx, gated to master admins (admin.master-open), reusing the plain list
  layout of the admin pages.
- The old address /master_admin/guests maps to /admin/master-guests in src/old-addresses.ts.
- The old site kept a guests table (id, fingerprint, ip, last_ip, user_agent, uuid, created_at,
  updated_at) with its own AI tokens. This copy keeps no such table: a guest is a visitor the AI
  helper saw, named by the ID in their browser (assistants_threads.visitor_id) or the old site's
  guest token (assistants_threads.old_guest). The data lives in the assistants room, so
  assistants/offers.tsx gained a `guests` function returning each guest's ID, the internet
  address of their last message and their credits (assistants_credits holder v<id>), called from
  the admin room (a room may only touch its own tables).
- The old dashboard's New guest, Edit and Destroy buttons were left out: a guest here is a
  visitor seen in a chat, not a record an admin makes, edits or destroys, and the old form only
  held an ip. The columns, the search box and the pages were kept. The old fingerprint, last_ip,
  user_agent, created_at and updated_at columns were left out too: this copy keeps none of them.
- The old "Remaining Tokens" cell showed N/A when a guest had no tokens line; this copy shows
  N/A the same way.

## dashboards/admin_notice

- The old master_admin/admin_notices dashboard is the Administrate dashboard for the AdminNotice
  model: a list of notices with Id, Notice, Active, Created at and Updated at, a New button, and
  Edit and Destroy per row, plus Show, New and Edit forms. Built as a plain admin list and show
  page at /admin/notices in src/rooms/admin/offers.tsx, gated to master admins (admin.master-open),
  reusing the plain list, show and form layout of the admin pages already there.
- The old address /master_admin/admin_notices maps to /admin/notices in src/old-addresses.ts.
- The old code was not in this folder, so the AdminNotice fields were guessed from the old site's
  Administrate conventions and the sibling admin_notification dashboard: a notice's words (notice)
  and whether it is active (active), with created_at and updated_at. If the old dashboard had other
  columns (for example a title or a person), add them here.
- The data lives in the admin room's own table admin_notices (src/rooms/admin/migrations/
  0001-notices.sql), so no other room's offers function was needed.
- The Destroy asks "Are you sure?" as the other admin Destroy buttons do.

## dashboards/user_assistant_document

- The old master_admin/user_assistant_documents dashboard is a standard Administrate page: a
  list (Id, Title, Change log) with a search box and New, Edit and Destroy, a show page with
  Edit and Destroy, and a form (Title, Description, File, File type, Change log). Built as a
  plain admin list, show and form in src/rooms/admin/offers.tsx, reusing the layout of the
  other admin pages, at /admin/user-documents.
- The old file was an ActiveStorage PDF attachment. This copy keeps no picture or file files in
  code, so the uploaded file is kept in the copy's file store (kit.files) and served from
  /admin/user-documents/:id/file, as the groups room keeps a logo. The old model
  refused anything but a PDF; this copy accepts the file as sent and keeps its type.
- The old dashboard's search box was left out: the other admin lists here (notices, invitations)
  have no search box either, and the old search only filtered the three shown columns.
- The table is admin_user_assistant_documents (the admin room's own table).

## dashboards/user_gig

- The old admin dashboard is over the `user_gigs` join table (user_id, gig_id, created_at), not
  over the gigs themselves. This copy keeps those rows in `bartering_workers`, so the page lists
  one row per person who accepted a gig, with User, Gig and Created at, a search box, sortable
  headings, Show and Destroy. Could have listed the gigs instead (the old `gigs` table), but the
  dashboard's name and columns point at the join rows.
- The old address `/admin/user_gigs` is already this copy's address, so no line was added to
  OLD_ADDRESSES: a self-mapping there loops (the old-address answer re-fetches the same path).
  The page opens at the old address as it stands.
- The old Administrate show page's numeric id has no match here (this copy's rows are keyed by
  gig id and person id), so the show page uses that pair; the old show address is not answered.
- Files: src/rooms/admin/offers.tsx, src/rooms/bartering/offers.tsx.

## dashboards/email_template

- The old admin dashboard is over the `email_templates` table (name, subject, body). This copy
  keeps those rows in the email-wording room's `email_wording_templates` table, and the admin
  page calls that room's functions (emailTemplates, emailTemplate, addEmailTemplate,
  saveEmailTemplate, removeEmailTemplate) rather than reading the table itself.
- The old address `/admin/email_templates` is already this copy's address, so no line was added
  to OLD_ADDRESSES: a self-mapping there loops (the old-address answer re-fetches the same path).
  The page opens at the old address as it stands.
- The old Administrate show page's numeric id has no match here (this copy's rows are keyed by a
  random id), so the show page uses that id; the old show address is not answered.
- Files: src/rooms/admin/offers.tsx, src/rooms/email-wording/offers.tsx,
  src/rooms/email-wording/migrations/0001-email-templates.sql.

## master_admin/user_ai_histories/show

- The old page is a master admin page over the old `user_ai_histories` table. This copy keeps
  AI chats in the assistants room (`assistants_threads` and `assistants_messages`), so the page
  shows one person's chats and messages, newest chat first. The old address names no person, so
  the page takes `?user_id=` (a person here) or `?uuid=` (their old needpedia.org id) and shows
  that person's history. Could have listed every user's history at once, but the old page is a
  single user's history.
- The old address `/master_admin/user_ai_histories/show` maps to `/assistants/ai-histories`
  in src/old-addresses.ts.
- Files: src/rooms/assistants/offers.tsx, src/old-addresses.ts.

## dashboards/admin_notification

- The old master admin dashboard is over the `admin_notifications` table (message, user_id,
  created_at, updated_at). This copy keeps those rows in the notifications room's
  `notifications_admin_notices` table, and the admin page calls that room's functions
  (adminNotices, adminNotice, addAdminNotice, saveAdminNotice, removeAdminNotice) rather than
  reading the table itself.
- The old address `/master_admin/admin_notifications` is not this copy's address, so a line was
  added to OLD_ADDRESSES mapping it to `/admin/admin_notifications`.
- The old Administrate show page's numeric id has no match here (this copy's rows are keyed by a
  random id), so the show page uses that id; the old show address is not answered.
- The User column shows the person's name, looked up through the accounts room's nameOf, since
  the old dashboard showed the user's name rather than the raw id.
- Files: src/rooms/admin/offers.tsx, src/rooms/notifications/offers.tsx,
  src/rooms/notifications/migrations/0008-admin-notices.sql, src/old-addresses.ts.

## dashboards/webhook_configuration

- The old master admin dashboard is over the `webhook_configurations` table. This copy keeps
  those rows in the webhooks-api room's `webhooks_api_configurations` table, and the admin page
  calls that room's functions (webhookConfigurations, webhookConfiguration,
  addWebhookConfiguration, saveWebhookConfiguration, removeWebhookConfiguration) rather than
  reading the table itself.
- The old site's source files (app/dashboards/webhook_configuration_dashboard.rb and its
  controller) were not in this folder, so the columns were guessed from the standard Administrate
  dashboard shape used by the other admin pages here: Id, Url, Created at, Updated at, with Show,
  Edit and Destroy and a New webhook configuration button. The old dashboard may have had other
  columns (for example a name or a secret); a person can add them.
- The old address `/master_admin/webhook_configurations` is not this copy's address, so a line
  was added to OLD_ADDRESSES mapping it to `/admin/webhook_configurations`.
- The old Administrate show page's numeric id has no match here (this copy's rows are keyed by a
  random id), so the show page uses that id; the old show address is not answered.
- Files: src/rooms/admin/offers.tsx, src/rooms/webhooks-api/offers.tsx,
  src/rooms/webhooks-api/migrations/0001-webhook-configurations.sql, src/old-addresses.ts.

## LNP15 join (two lanes built the same thing)

- master_admin/answers and admin/answers were the same page on the old site (the views match
  line for line), as were master_admin/feedbacks and admin/feedbacks. Each pair is one page
  here: /admin/answers and /admin/feedback, and both old addresses open it. The guessed copies
  (answersForAdmin, feedbacks) were dropped.
- Two lanes made moderation_blocked_ips in two shapes; the one kept is ip, note, created_at
  (the old table had only ip). The Show page shows Ip and Note.
- Two Destroy routes for /admin/deletions/:id: one kept, and it returns to /admin/deletions.
- dashboards/token_ans_debate and dashboards/button_image came without journeys; both have one
  now. The Token Ans Debates page sent its own address to itself, which looped forever; the
  old-address code now ignores an address that leads to itself.
- 11 pages were built while the task listed the old files by paths the autobot could not
  find (their notes say "the old code was not in this folder"); their columns are guesses.
  Admin page looks do not matter (Tony, 8 Dec 2026), so they stay; tools/rebuild.ts now gives
  full paths.

## LNP16: the last 16 admin pages (built in the session, not by autobots)

- The 11 old Administrate lists (comments, gigs, groups, notifications, post versions, post
  tokens, connections, memberships, requests, questionnaires, blocked IPs) share one way of
  drawing a list (dashList) and a record's page (dashShow) in src/rooms/admin/offers.tsx: the
  old dashboard's columns, a search box, sortable headings, Show, and Destroy where Administrate
  had it. Each room hands the rows over through its offers file (adminComments, adminGigs, ...).
- Groups has no Destroy: removing a group would leave its posts and task cards behind.
- Notifications here keep only their text and link, so the old Actor column is left out and
  Notifiable shows the text.
- Questionnaires here have a name and a description, no Active switch; the list shows Id,
  Title (the name) and Created at, and has no New form (the old dashboard had one).
- The old /admin/membership and /admin/request addresses pointed at controllers the old code
  does not have (MembershipsController and RequestsController are plural), so those old pages
  most likely showed an error. The lists here work.
- Banned Terms: the old /admin/banned_terms opens this copy's own Banned Terms list
  (/moderation/words), which adds and removes terms; the words are kept by core door-in.
- New User makes an account the way signing up does (same name and password rules, the same
  welcome credit), without signing anyone in. Edit User changes the name, Disabled (the account
  is marked gone, as Destroy does), Admin and Master admin (master admins only), and Invitable,
  which is the old Invite Friend switch. Email and password are set only on New: this copy's
  sign-in code (core auth) changes them only for the person themself.
- The Users list now opens for admins too, as the old /admin/users did, with a New user button.
- A Guest's page shows the first internet address seen; this copy keeps no fingerprint. Old
  numbered guest addresses don't open, because copied chats keep the guest's token, not number.
- A bug found on the way: an admin record's action name may not hold an underscore, so the
  Destroy on lists with one in their address (post_tokens) failed. Names now use dashes.
- The three post token pages' old addresses were wrong in the list: the old site opens them as
  /post_tokens/note?id=27 (and debate, question), not /post_tokens/27/note.

## LNP17: the last regular pages, and four old addresses answered

- Note, Question and Debate tokens: the old addresses (/post_tokens/note?id=27, and debate and
  question) open this copy's token page for the copied token (its ID worked out from the old
  number; this copy's own IDs work too). A token that is gone shows the old warning, under the
  heading except on Note, as the old pages did. The old pages needed a sign-in; this copy's
  token pages never did, so the old addresses don't either.
- Find a friend (/chat), Search results (/search_results), Your Connections (/connections) and
  Connection Requests (/connection_requests) are in the messages room. Search results needs a
  sign-in (the old one broke without one) and leaves out the person searching. Your Connections
  lists everyone in a shuffled order, 12 a page, as the old one did; its search box sent its
  words in a way the old site had no address for, so it opens Not Found there and here.
- The old connection request form (/connection_requests/new) is the Add Friend page already
  built. An unknown person now goes back to Friends with the old "Something went wrong" notice
  instead of Not Found (the old page showed an error).
- Delete on a friend request now lands on Connection Requests with "Connection request has been
  rejected.", as the old site did (it went to Friend Request while that page didn't exist).
- Nuclear Note shows the first setting record's note in a yellow box, switched on or not (the old
  page didn't check the switch).
- What's New: announcements newest first, each date a link to itself, the type in its colour
  (new green, update yellow, fix red). The old page marked when a person last read it, for a
  badge nothing showed; this copy keeps no such mark.
- Fediverse Inbox: the old page crashed as soon as there were posts (it treated each post as a
  record with a person), so this copy shows them the way the page was written to: the author,
  how long ago, the words, View original post. Recent Notifications stays empty: this copy has
  no "shared a new post" notices.
- Old addresses now answered: /transactions/award?gig_id= (Award Time Gig), /feedbacks/new (the
  User Survey), /master_admin/chat_threads/NUMBER and /master_admin/ai_prompts/NUMBER.
- Not built, on purpose: comments/new (the old file is empty), share/create (the old site never
  shows it; Share sends you back to the post).
- Activities and My Gigs (accepted): both old pages show an error rather than a page (Activities
  can't draw some kinds of activity; My Gigs' code was switched off). Tony, 12 Dec 2026: "the
  way their code was meant to work". Activities, for signed-in people, has the profile sidebar
  and the 20 newest created, updated, commented on and shared posts, each with Flag, Like and
  Share. Likes are not listed (this copy keeps no time for them); there is no Delete on an
  activity (this copy keeps no activity records), and Flag sends no reason. My Gigs lists the
  gigs the person accepted, under the Time Bank buttons.
- The roadmap's post types are a table again: each kind of post with its example post on
  needpedia.org and the same post on NP Light, and the form to write one.
- Activities is headed Recent, Tony's name for it (12 Dec 2026: "Recent"); the old page had no
  heading at all.

## LNP17c: the front page and the New task page

- The front page (home/index) opens at / for everyone, as on the old site, and the top bar's
  Home icon leads to it again (it led to the posts page before). It has the search box (it
  opens the posts page's search), NEEDPEDIA and its line, the newest Home Video (or the old
  built-in one), What makes Needpedia different?, the two big buttons (pictures from the admin
  Button Images named Archive post and Quick post for the Home page, or the old built-in ones,
  which tools/site-pictures.ts puts in place), and the How to Section, each How To opening to its
  words. The old front page also showed admin notices for guests, newcomers or everyone; this
  copy's admin notices keep no "who it is for", so none show here.
- The write form takes the old ?post_type= (quick_share, social_media and the rest) as well as
  this copy's ?type=, so the old buttons and the roadmap's links open the right form.
- New task (tasks/new) has a page of its own at /tasks/new?group= (the old number or this copy's
  ID), with the same boxes as the group page's Create New Task pop-up.

## LNP17d: Recent shows only the new part

- Tony, 12 Dec 2026, on Recent showing the same post again and again: "we could make this
  section just show what someone added, any context like them replying to something or writing
  on an objective, and link to the post. -Ideally one that takes them to that part of the page,
  the new comment or other activity. Then you don't have to see each post's entire thing, just
  the new part."
- So Recent lists the 40 newest things done on the site, one line each: who, what (wrote a new
  Subject, added a problem or an idea to, commented on, replied to a comment on, wrote or replied
  to an objective on, added related content to, is interested in, edited, shared), the post's
  title as a link (to the comment or entry itself where there is one, or to the new post), when,
  and the new words (up to 300 letters). No post words, pictures or buttons.
- LNP17e, Tony: "can you make it so a bit of text shows with each entry in /activities too? RN I
  can only see that there's logs of edits. People need to see what someone added or edited, the
  text itself. From whatever section it's inside of." So each line now shows its words with the
  part they belong to: Comment, Reply, Objective, Related Content, the new post's text (Subject
  text, Problem text...), and for an edit, Added (the new words), Took out, or New title.

## LNP18 (12 Dec 2026, Claude Opus 5.5): the final check, first round

A program on Tony's computer (lnp18-check.py) opened every finished page that is not an admin
page at its needpedia.org address on both sites, signed out, and compared the words and buttons.
Fixed:

- A page that needs an account now says "You need to sign in or sign up before continuing." on
  the Log in page, as the old site's sign-in check did (one rule in src/app.ts for every page).
- The Search icon shows only for people signed in, as on the old bar.
- The footer has FAQs again, between Contact Us and About Us.
- The Fediverse feed sends visitors to Log in, as the old site's sign-in check did first.
  Left as they are: Log in's Remember me, Google and Facebook buttons and the confirmation link,
  the footer's API Docs link (NP Light has no API docs page yet), group pages (redone on purpose,
  LNP9), /ai (LNP's own helper, NP48), Activities and the survey (the old pages show an error).

## LNP18b (12 Dec 2026, Claude Opus 5.5): Area posts, FAQ order, How to Section, saved tours

- needpedia.org still has 21 posts of the old type "area" (the old name for a Subject), and its
  post pages show them as the Subject in the "Subject > Problem" trail. The import now copies
  them as Subjects, so problems like post 51 show "The human body >" again.
- The FAQs share one created time, so their order was luck; the import now keeps the old order.
- How to Section: Tony, on the old four entries: "They weren't very good you can just make some
  example ones that are better. The first one could be 'How do I activate tutorial mode'? And the
  answer is basically that the AI on light is able to almost anything, *even translate pages for
  you, you just have to ask." "This first how to basically establishes that light is meant to be
  lightning fast by just having the AI do it, in addition to being built to run fast using
  typescript." tools/how-tos.ts adds three examples (master admins change them at /admin/how-tos).
- Saved tours, Tony: "when it makes tours for people, it should evaluate if that kind of tour
  already exists, because if it does, we can save money just using that one again, and if it
  doesn't, we can save money by saving the new AI generate tour, and having that there for later.
  If someone asks for something no one else is probably gonna use, the AI can have a note to just
  not save that one." The helper is shown the saved tours' titles and answers [[USE TOUR id]] to
  reuse one; a new tour is kept for everyone (unlisted, not on /tutorials); [[TOUR-ONLY-ME ...]]
  keeps it for the one person.

## LNP18c (12 Dec 2026): How to Section in Tony's words

Tony gave the first entry's words himself, and on the others: "The layer system doesn't even
mention that it can be used by women, POC, and others to give their input on ideas people have
for their cities and stuff yet. It was initially made for traditional forms of experts, but then
we realized if someone has an idea for a homeless shelter, women and others SHOULD be able to
make their own layers to discuss the idea." "A 4th How to should be made "How can this tech give
marginalized people a voice"." tools/how-tos.ts now holds all four and sets their words when run.

## LNP19 (13 Dec 2026, Claude Opus 5.5): the Master Admin Area of its own, with Admin History

Tony: "when I clicked on master admin, it took me to admin. Did we only build admin so far?
There's supposed to be a higher master_admin account that lets me see what admins have been
doing and other high profile stuff for the site."

- /master_admin (the old master_admin_root_path) is its own page again. The old one opened on
  the Users list under a menu; Tony, on seeing that: "https://l.needpedia.org/master_admin shows
  me users, which I can already see in https://l.needpedia.org/admin/users" "Master admin is
  supposed to have a bunch of stuff kinda like the admin section." So it is laid out like the
  Admin Area: "Only master admins" (what needpedia.org kept in its master_admin section: the AI
  helper's chats, prompts, histories, documents and guests, Admin Histories, Settings, the front
  page and FAQ words, announcements, notices, survey questions, tutorials, webhooks), then "Also
  in the Admin Area" (Users, Posts with private ones, Flags and the other shared lists).
  needpedia.org's split: admins (needpedia.org/admin) moderate: posts, flags, deletion requests,
  users, comments, banned terms, blocked addresses, email wording, groups, gigs, invitations.
  Master admins run the site: everything above, and an admin record of what admins did.
- The account menu shows Master Admin Area (to /master_admin) for master admins, and Admin Area
  (to /admin) for admins and master admins: on the old site a master admin who was also an admin
  saw both, and here a master admin can do everything an admin can.
- The Admin Area keeps the admin links only; the master admin block moved to the new page.
  Every master-only page's back-link now says Master Admin Area and goes to /master_admin.
- Admin History: a master admin opening a person's page (/admin/users/ID, or the old
  /master_admin/users/NUMBER) sees that person's Admin History under it, as the old master admin
  user page did: one card a line, the admin's name and what they did, the time, the internet
  address when known, five a page, newest first. It lists needpedia.org's own admin history and
  NP Light's admin record together (NP18: everything admins do here is recorded, so admins can't
  undo or hide it). The old sentence shapes are kept ("as Admin looked at a user profile",
  "send a message to", "Post doesn't exist anymore"). One old bug is not copied: for a message
  the old page looked up a message by the receiver's number and named whoever wrote that one;
  here it names the receiver, as the old code meant.
- Admin Histories list (/master_admin/admin_histories, the old Administrate list: Id, User,
  Action, Ip address, Message, 20 a page) and the show page now also open copied old entries
  (old fields: Id, Action, Ip address, Message, Target id, Target type, Admin, Created at,
  Updated at); old numbered addresses find them.
- The copied old entries live in admin_old_histories, add-only like the admin record (the
  database refuses changes and removals). tools/import-admin-histories.ts copies them, working
  out each entry's words from the old site when copied; safe to run again, changes no posts.
- The core admin record gained two reading-only lookups (entry by id, and entries by one admin
  or everyone), so the show page no longer misses entries older than the last 500.
- Journey: journeys/master-admin-area.test.ts.

## LNP20 (13 Dec 2026, Claude Opus 5.5): final check round 2, the signed-in pages

Tony: "Are we, are we finished with the rebuild?" "First I wanna confirm the rebuild is
complete, then start making it better."

- Every page in pages.md is done (146) or not needed (10). The check signed in as a master
  admin on a test copy with the example posts, opened every page at its old address, and
  compared the words and buttons with the old view code.
- The old code on GitHub (Queuevius/Needpedia) was checked against the live server's code
  (REVISION 26563af). Only five view files differ: GitHub has the Translate buttons and the
  AI helper's post link; live needpedia.org does not have them yet. Everything else matched.
- Nearly every word the old pages show is also on NP Light, or shows only in a case the test
  data lacked. What is still missing was already on the feature sheet; the LNP20 part sorts it
  into one list.
- Fixed: the Create New Task pop-up and the New task page had no Location part. They now have
  the old form's Map or Text choice and the City, Region, Country and Postal boxes, as the
  Edit page already did, and a new task keeps the place (journey: group-page).
- README.md added, linking the roadmap sheet, pages.md and the feature sheet.
- tools/examples.ts stops at the first Have post on the test copy, because the stand-in
  texting there turns the one-time check on. Live has no texting key, so live is not affected.

## LNP22 (14 Dec 2026, Claude Opus 5.5): the Activity page and the phone alerts

Tony: "I'd like notifications when servers are active at all, then when they start hitting
different levels. For now just setup the backend for that and let the phone notification app
thread know where to find 'em." The page lives "in master_admin".

- New page /master_admin/activity (first link in the Master Admin Area): people on the site in
  the last 5 minutes, the level, the most people at once today, robots and search engines, pages
  asked for in the last minute, and the server's load (how busy, memory, spare memory on disk,
  disk), then the old site's visitors and the latest alerts.
- Levels are Tony's Nov 2026 list: 1, 2, 5, 10, 20, 40, 80, 100, 120 people at the same moment.
  A level holds for 30 minutes after the busiest minute, then a quieter level gets its own alert.
- Server warnings: busy at 80% (calm again under 50%), memory 90% full (fine under 75%), disk
  85% full (room under 80%). Each says to pick a bigger size in Infomaniak's panel.
- The old site: a checker on the old server reports its visitors each minute with a key to
  POST /phone-alerts/old-site. Alerts when it gets visitors, when it is quiet again, and when the
  checker stops reporting for 15 minutes (the old server may be down).
- The phone app reads GET /phone-alerts/feed (public: numbers and short sentences only): now,
  oldSite, levels and alerts, each alert numbered; ?after=NUMBER gives only newer ones.
- Core change, with Tony's say (he asked for the page): the kit has kit.activity, and src/app.ts
  counts visitors as requests come in (browsers by address and browser name, kept in memory
  only, hashed). Programs and search engines count as robots, not people. The phone feed and the
  checker's reports do not count as visits.
- Room phone-alerts (until now an empty shell) owns three tables: samples (one a minute, kept two
  weeks), events (the alerts) and state. Journey: activity.

## LNP22b (14 Dec 2026): checks for trouble, and every threshold for the phone app

Tony: ""For the phone app" should also include stuff like server resource threasholds, and the
AI that monitors all new activity for illegal stuff (including copywrite infringement) and
unethical stuff. As well as sus or unusual activity."

- The AI check: each minute the AI reads posts and comments written or changed since its last
  look (posts room offer writingSince), and answers OK or FLAG with a category: illegal,
  copyright, unethical or unusual. A flag is an ai-flag alert with the reason, who wrote it and
  a link. At most 200 checks an hour; unchanged posts are not checked again. It starts with
  writing after the update, not the old posts. Private messages are not read.
- Unusual activity: 5 or more sign-ups in 10 minutes, one person writing 15 or more things in
  10 minutes, 60 or more robots in 5 minutes, 600 or more pages a minute, and every use of the
  Flag button.
- The feed now needs a key (it holds who wrote what): the Activity page shows the full address.
  It lists every threshold (thresholds) and what each kind of alert means (kinds).

## LNP23 (14 Dec 2026, Claude Opus 5.5): needpedia.org becomes NP Light

Tony: "Needpedia.org should go to the new instance." The old site becomes o.needpedia.org and
stays on AWS.

- NP Light's public address comes from the file public-url in the data folder (it wins over
  NP_A_URL), so changing it needs no new container. It is https://needpedia.org.
- Other addresses: the file forward-hosts (www.needpedia.org,l.needpedia.org). A page asked for
  there opens at the same place on needpedia.org (301). Forms and programs posting there are
  answered where they are, and /phone-alerts/ always answers on any address, so the phone app
  and the old-site checker keep working on l.needpedia.org.
- Cloudflare: needpedia.org and www go to the NPLight tunnel; o.needpedia.org to the old server.
- Fediverse accounts are now @name@needpedia.org (they were @name@l.needpedia.org).

## LNP23b (14 Dec 2026): the bridge to the old site

Tony: "They're federated, we don't need to copy stuff, we need to make it so users can see stuff
from all NP instances, remember?" and, on the choice of a bridge (as Bridgy Fed does for web
sites, with a group account as Lemmy uses) over a private shortcut: "Whatever will work best for
users in the future, sounds like the first one?"

- The old site (Rails) cannot federate by itself. A program on the old server
  (/usr/local/bin/np-old-bridge, each minute) reads its public posts and comments that are new
  or changed (it only reads) and sends them with a key to POST /bridge/old-site.
- Room bridge keeps them as posts of another instance: home https://o.needpedia.org, the same
  numbers as there (posts offers keepFarPost, keepFarComment), people by their old uuid with no
  sign-in here (accounts offer personFromAfar). The posts imported earlier now have that home
  too (markFarHome). A post page says "From o.needpedia.org, another Needpedia instance".
- The fediverse sees the old site as one group account, @o.needpedia.org@needpedia.org: a Group
  actor with keys and an outbox of its newest 50 posts, each a Page with its title. New and
  changed posts go to its followers (core federation: groups option and share()).
- Private posts send only their number; group posts, messages, emails and passwords are never
  read. Journey: old-site-bridge.

## LNP24 (14 Dec 2026): every post federates

Tony: "I want all posts to federate."

- Every public post made here goes out. Each person's account has an outbox of their newest 50
  public posts. A new post goes to their followers as a Create, a change as an Update, and a
  post that is deleted, made private or switched off as a Delete. Wiki posts (Subjects,
  Problems, Ideas, Quick shares, Geomaxing, layers) go as a Page with their title; Wall, Have
  and Want posts as a Note. #tags (typed and in the words) go with them. Private posts, and
  posts under a private, deleted or switched-off post, never go.
- How: the posts room looks every 5 seconds for posts changed since it last told the fediverse
  (table posts_federated) and calls kit.fediverse.publish or retract. This catches every way a
  post changes (editing, admin pages, deleting, restoring, privacy) without each one having to
  remember. Posts made before LNP24 count as already told, so nothing old is sent again.
- A site group account, @needpedia.org@needpedia.org (named after the copy's address), shares
  every public post here, the way Lemmy groups share threads (an Announce of the writer's
  post). Another instance, or anyone on Mastodon, can follow it to get the whole site at once,
  with each post still showing its real writer. Changes and deletes reach its followers too.
- A post's address (/posts/l12) gives the post itself to servers that ask for ActivityPub (the
  ID of every post sent is its address), so Mastodon search and other servers can look it up.
  People's browsers get the page as always. The old site's posts answer too, as the
  o.needpedia.org group's.
- Fediverse account names: until now a person's account was their name, which only worked for
  names in small letters with no spaces; "Tony Brasher" had no working account and couldn't
  follow anyone. Now each person gets an account name made once from their name (tony_brasher;
  a number added if taken), kept if their name changes (accounts offers fediverseName,
  personByFediverseName; column accounts_people.fedi_name). Names that already fit keep it.
- The Fediverse page (/fediverse) now says the person's own address and the site's. Added: the
  old site's page didn't, but there is no other way to learn the address to give out.
- Coming in: posts shared by a group account (Announce) now reach the feed, and Pages and
  Articles do too (Lemmy, other Needpedia copies), with their titles. The old-site group sends
  changes as Updates (Mastodon ignored a second Create).
- Each server is sent to on its own, at most 20 seconds each, so one down server doesn't stop
  the rest. A post sent while a server was down isn't sent again (no queue yet).
- Also: this copy's own posts (numbered with its mark, l12) are set to this copy's address, in
  case any kept the address the copy had when they were made (l.needpedia.org).
- Not yet: pictures in posts; telling servers when a whole account is deleted; relays.
- Journey: every-post-federates (two copies: follow a person, follow the site group, public
  posts arrive, private ones don't, outbox, post lookup, edit, delete).
- LNP24b: following clearcrow@mastodon.social said "Could not find ActivityPub endpoint". Many
  servers (mastodon.social among them) only show their accounts to servers that sign their
  requests. Looking someone up, reading their newest posts and reading shared posts are now
  signed as the person here (or the site group), with an unsigned try after; failures are
  written to the server's log with the reason.

## LNP25 (15 Dec 2026): Yvonne

Tony (LNP22): "Yeah, in fact I want Yvonne to be able to read everything, and remind people when
it sees stuff." A first version, thrown together for Tony to adjust.

- One AI, Yvonne, answers every chat (visitors and signed-in people). Her own instructions go
  with every chat, then the part for who she is talking to: the old helpers' instructions are
  kept as her parts (Lotte: greeter for visitors, Florence: user assistant, Adele: volunteer
  assistant for the VC inbox). Until a Yvonne version is saved on the AI Prompts page she uses
  YVONNE_DEFAULT (assistants offers), which carries Tony's rules from the yvonne-safety page.
- Quick model first, deep model for hard questions: DeepSeek V4 Flash answers; when it replies
  [[deeper]], V4 Pro answers instead (core adapters: AiRequest.level and LEVEL_MODELS, on the
  OpenRouter key only; a Claude key ignores it). A deep answer takes five times the credits.
  Choice: DeepSeek reports V4.1 Flash beats V4 Pro at a Flash price; switching is one line in
  LEVEL_MODELS.
- Knowledge: master admin page /assistants/knowledge. Each piece is for everyone or one part,
  and is pasted words (a Daneelnet skill guide) or a post's number (read each time). With each
  question Yvonne gets the 4 pieces sharing the most words with it. Choice: pasted, not read
  from the Nexus by itself (that would need an outside address in the core adapters); a later
  step can add it.
- Safety in her chats: she starts an answer with [[harm]] (very unethical: refuses, admins
  told), [[serious]] (extremely illegal: asks what they meant, admins told; meant again within
  an hour: switched off for them 3 hours) or [[abuse]] (more than 3 in a day: lists them and
  switches off for 24 hours). Visitors count by their browser.
- The AI check now reads private messages too (messages offers messagesSince), every 15
  seconds, by Tony's rules: illegal (reminder only), unethical and serious (the deep model takes
  a second look first; admins told as yvonne-flag / yvonne-serious, plus a reminder),
  copyright (posts and comments only; ai-flag plus a reminder), unusual (ai-flag). Tony: "Don't
  wake me up": yvonne-serious plays once with a pop-up (the phone app's job).
- Reminders: Yvonne writes in the person's newest chat with her and leaves a notice (new kind
  "yvonne", can't be switched off). Their answer goes to her in that chat.
- Yvonne's log (/assistants/yvonne-log, master admins only): everything she noticed, what she
  did, and the words. A private message's words are only there; its alert links to the log.
- The one-time notice: on every page until answered, signed-in people are told Yvonne reads
  everything, private messages included, and asked if they are 16 or over (column
  accounts_people.rules_answer). Under 16: signed out, with a page saying why; the notice comes
  back at the next sign-in. Tutorial pop-ups wait until it is answered.
- The short rules: /rules (site-pages), most likely things first. The Terms of Service are not
  changed yet (Tony: "We also need to update the ToS and other stuff").
- Journey: yvonne.
- Two older journeys changed on purpose: ai-helper now expects Yvonne's greeting (was Lotte
  and Florence), and tutorials answers the one-time notice first (tutorials wait for it).

LNP25b (15 Dec 2026), Tony's answers:

- The one-time notice is shelved: "Remove that pop up, I don't know how I want to inform people
  yet" (RULES_POP_UP in accounts offers; the code, the answer and the column stay for later).
  The short rules page and the line in Yvonne's chat stay.
- No message box and "You have run out of AI credits": his 4000 credits were used up. Admins and
  master admins now never run out and are not charged.
- Models: "Yeah we def want that, and for it to switch to Pro (0813) when it sees a task that's
  better for that AI system." Quick: DeepSeek V4.1 Flash; deep: V4 Pro 0813.

## LNP26 (15 Dec 2026): the Vyybe Meter, tokens on every user post, feed choices

Tony (LNP25): "All posts by users on Needpedia should have a vibe meter. Facebook gives users a
range of emojis but you have to open a mini menu and they don't give you enough different
emotions. This is for the people so you should be able to Boo posts." Then (LNP26): "What if
instead of everyone getting the same vibes meter on every post, a user instead set their own
vibe meter and that's what they saw on posts. They could make it as short as 1 vibe, or as long
as they want. Then if user just wants to either "Updoot" or "Hug" every post that's the vibe
meter they'd see. There should be a little gear icon on the vibe meter. ALso let's call it the
vyybe meter so we're less likely to get sued by a patent troll."

- The Vyybe Meter (reactions room): under every post people write (Quick share, Have, Want,
  Social Media, Geomaxing), in lists and on the post's page, and under every time bank gig. A
  row of emoji, one tap gives that vyybe and a second tap takes it back; a person can give one
  post several vyybes; the number beside an emoji is how many people gave it. Hovering shows the
  vyybe's name. Wiki posts (Subjects, Problems, Ideas, Layers) keep the 0 to 5 rating and get no
  meter.
- Tony's list of 29 vyybes in six groups (VYYBE_GROUPS). Laughing crying is the face with tears
  of joy. Emoji are written as character numbers in the code (code holds English letters only).
- Each person's own meter: the gear opens /reactions/meter, every vyybe with its emoji and name,
  grouped, in a scrolling list to tick. At least one. "Back to the starting meter" undoes it.
  Starting meter, Tony's: Updoot, Haha clever, Haha stupid, Sad, Source?, Boo, I can help.
  Visitors see the starting meter; a tap sends them to sign in.
- Choice: a meter shows only the vyybes on that person's meter, so a Boo is not seen by someone
  whose meter has no Boo. The meter keeps the list's order, not the order ticked.
- Tokens on every user post and gig (tokens room): a Tokens row under them shows the tokens not
  already inside the text, with + Note, + Question and + Debate for anyone signed in (before,
  only the post's writer could add tokens, by editing). Tokens can sit on a gig (column
  tokens_tokens.item_kind). List cards now show tokens inside the text too.
- Feed choices (Tony: "users should be able to choose what kind of social media posts they're
  into. That include character length, (to get a more twitter like experience), filtering out
  all image or all text posts, filtering posts based on tags and vyybes."): /posts/feed/choices,
  from the Feed choices button on the Friends Feed. Length (any, 280 like Twitter, 500, 1,000,
  3,000 letters), pictures (all, only with, only text), only these tags, hide these tags, and
  hide posts that got N or more of chosen vyybes. The feed says how many posts the choices hide.
- Journey: vyybe-meter.

LNP26b (15 Dec 2026), Tony's answers:

- Counts stay: "Oh keep the count, for when there's more than one of a given type. People will
  wanna know if they got 100 'haha stupids' to 1 'haha clever' or something else."
- "I guess the post will need to have 2 things for vyybe meters, the thing I described where a
  user decides what they wanna use, and then the post will need to display what others have
  added to it." Under each post now: first a row of every vyybe it got, most given first, with
  counts (tap one to give it too, or take yours back); then the person's own meter, just the
  emoji and the gear.
- "several vyybes is fine."
- "users should have manual controls to choose what kinds of content they'll see in their feed,
  and Yvonne should e able to adust them for users at their request. Can we enable Yvonne to
  reload the page so changes will load up for users? They'll wanna keep looking at the same part
  of it too, so they don't have to scroll back down." Yvonne is told a signed-in person's feed
  choices and meter, and changes them when asked with [[feed-choices: ...]] or
  [[vyybe-meter: ...]] in her answer (assistants offers, settingsHow and actOnSettings). The
  page around her chat then reloads (browser reload-page), and keep-place puts the person back
  at the same spot with her chat open. On the full /assistants page nothing reloads.

LNP26c (15 Dec 2026), Tony: "That's better but the text input field should always be visible
for Yvonne. Pressing enter should work, pressing shift+enter should pagebreak or whatever it's
called, not enter but bring them down to a new line so they can do different paragraphs. The
"send" button looks lame and takes up too much space. Let's make this have a nice little arrow
button on the very botton right of the text input space like you have here on Claude.ai. It
never blocks text, if there's too much text to fit the text-input section merely grows."

- SendBox (theme offers, browser send-box): a box with a round arrow in its bottom right corner,
  room kept so it never covers words; it grows as words are added and keeps its resize corner.
  On a computer Enter sends and Shift with Enter starts a new line; on a phone Enter is a new
  line (phones have no Shift key to hold) and the arrow sends. Used for Yvonne's chat (pinned to
  the bottom of her drop-down) and the comment box on post lists, which starts one line tall.
- The Tokens row is gone (Tony: "this should be removed. The token system is visible once you
  edit a post, (ideally it's there when you make a post too)"). The N, ? and D buttons are now
  on the new-post form too; token spots made there become tokens and the first one opens next.
  Tokens can still sit on gigs (no button for it now).
- Post lists: Edit is a pencil next to the trash, top right; the flag sits right of the gear;
  tags come under the Vyybe Meter; Social Media posts show no "Author:" and date there.
- Yvonne fix (Tony: "worked great at first but once I asked it to unfilter it said it could but
  didn't seem to"): her answers were saved without the marks, so in later turns her own history
  showed her only saying she had made changes, and she copied that. Marks are now kept in the
  saved answer (people see "(Your feed choices were changed.)" in their place), her instructions
  say that saying it is done changes nothing, show how to show everything again
  ([[feed-choices: clear=yes]]) or undo one choice, and the marks are read more loosely
  (spaces, underscores, capitals, quotes, a bare "clear").
- One older journey changed on purpose: have-want looks for the Edit pencil, not the word.

LNP26d (15 Dec 2026), the look-over before moving on. Tony: a post of about 215 letters still
showed with a 200 limit ("Looks like it's mostly working and I'm good with "close enough"").

- Found: a value like "longest=200 letters" read as no number, which saved "any length". Feed
  choices now read the first whole number in a value (commas allowed).
- A post's length is its text, as on Twitter (it was title plus text); a post with no text
  counts its title.
- Firefox brings a frame back at its last address on reload, which would have reloaded the page
  over and over after Yvonne changed something; reload-page now takes the sign off the chat's
  address first.
- A vyybe tap's return address can't start with "/\" either (browsers read that as another site).
- Deleting an account now deletes its feed choices too.

## LNP27 (14 Dec 2026): mod aids, every group's own AI helper

Tony: "People who run group accounts on social media always get abusive language from people, I
want to make group accounts have their own AI assistant with a KB from Needpedia that
superceeds everything else, and a KB from people running groups that lets them add their own
instructions. These are moderator aids, or mod aids for short. When someone creates a group for
the first time a generic robot picture pops up with a description that anyone running a group
gets their own assistant with it's own instructions on how you like to do things and what you
want help with. This includes: -filtering out abusive comments -giving you updates on key
activities -automatic replies using your own (potentially complex) instructions -guarding your
space in various ways."

Asked what happens to abusive comments, how replies go out, and who pays, Tony: "The admin
chooses", "The mod decides everything about their aid, I want to give them options", and "I do.
When we make limits for user access to AI tokens, we'll need to add an option that lets people
plug in their own API keys to continue."

- The mod aid lives in the groups room (src/rooms/groups/mod-aid.tsx, tables groups_aid*), so no
  new room (a new room needs a core change). Page /groups/ID/mod-aid, for the group's owner and
  admins (and site admins); a layer's mod aid is its group's. A Mod aid button sits by Edit.
- What it reads: comments on posts the group wrote (posts made while speaking for the group,
  layers included) and replies to the group's own comments. Not read: the group's own comments,
  comments from people who run the group, and Talk (members only). Every 15 seconds, with the
  quick model; Needpedia pays, up to 500 readings per group per day (then comments go in unread).
- Needpedia's rules come first and win: ModAid on the AI Prompts page (MODAID_DEFAULT until the
  master admin saves one) and Knowledge pieces for "Mod aids". A first version to adjust, which
  says criticism of a group is not abuse on its own unless the group's instructions keep it out,
  and a group can't have comments hidden for who someone is. Groups see these rules on the page.
- The group's own instructions: titled pieces (up to 40, the AI gets the first 12,000 letters).
- Abusive comments, admin's choice: hide at once (default; the writer and the group's admins
  still see it, greyed, with Put it back), hold every new comment until it has been read (held
  ones go in after an hour if the AI is down), or leave it up and tell the admins at once with a
  Hide button. Put back by an admin, the mod aid leaves that comment alone; hidden stays hidden
  when edited.
- Automatic replies, admin's choice: off (default), drafts the admins send (and can edit), or
  straight out as the group, marked "written by the group's mod aid". Replies pass the banned
  words check and go under the top comment, as only top comments take replies.
- Updates: once a day (default; one notice per admin), right away, or off; all of it is listed
  on the page either way. A new notice kind, mod-aid, in notice settings.
- Guarding: blocked people (by name, or the Block link in the log), web links from people not in
  the group, floods (more than 8 comments in an hour); these go the same way as abusive comments
  and cost no AI. Anything else goes in the instructions.
- The pop-up (Tony's words): the first time a person who runs a group opens it, the page opens
  the pop-up with a robot (an original drawing, RobotPicture in the theme) and Set up your mod
  aid. Once per person, so people already running groups see it once too.
- Choice: every group's mod aid starts on (hiding abuse); an admin can turn it off.
- Journey: mod-aids.

## LNP28 (14 Dec 2026): mod aid follow-ups

Tony: "Let's make it so anyone can see the mod aid's instructions. I don't want mods doin shady
stuff, this will keep them accountable. Only mods can edit it." and "Users can see KBs but not
which comments it's letting through, or else assholes will game the system to see how they can
still abuse mods."

- /groups/ID/mod-aid/instructions, for anyone (signed in or not): the group's instructions, each
  with when it was added and last changed, and Needpedia's rules for mod aids. A grey "Mod aid's
  instructions" button sits where the Mod aid button is for people who don't run the group. The
  settings, the log, waiting replies and blocked people stay on the mods' page only, which now
  says the instructions are public, with a link to see what others see.
- Instructions can be changed (a Change fold under each), not only added and deleted.

Tony: "I want an option for the filtering to be NVC Gleaning. Using NVC to glean messages for
anything useful, so that even if someone's having a bad day, as long as they said something
potentially useful for the mod, it'll extract that info and leave the abusive stuff behind. And
link to the comment if the mod has any questions."

- A fourth choice for abusive comments, NVC Gleaning: the comment is hidden as with Hide (Put it
  back works), and the AI also writes what in it may be useful for the mods, in Nonviolent
  Communication's terms (what the writer saw, feels, needs and asks for), leaving the abuse
  behind. The log shows that part first with a link to the comment; the comment as written is
  folded away under "The whole comment, as written". The notice says the mod aid "hid a comment
  and kept what was useful in it". Blocked people, links and floods are kept out without the AI,
  so they get no gleaning. Table change: groups/0008-mod-aid-gleaning.

Tony: "We'll need to improve the pictures too, I want a picture of a robot defending a mod,
swatting down an abusive comment (represented as "!@&*!") before it can hit the mod."

- RobotPicture (an original drawing in the theme) is now that scene: the robot, frowning, swats
  a red speech bubble of "!@&*!" away with a fly swatter, its other arm out in front of a person
  marked MOD, who smiles. Used big in the pop-up and small on both mod aid pages.

Tony asked: "This pop up only happens for a person's first time creating a group right?"

- Now it is: the pop-up opens once, right after a person creates their first group (not a
  layer). Opening a group never opens it. People who already saw it in LNP27 don't see it again.
- Journey: mod-aids (extended).

## LNP28b (14 Dec 2026): pictures for Yvonne

Tony: "Oh, we're using the new DSV4.1 flash for most tasks now, right? I heard it can handle
images! I'd love to be able to help users with visual stuff."

- A picture button sits in the left corner of Yvonne's box (the full page and the small helper):
  JPEG or PNG, up to 4 a message, up to 5 MB each; the box says "1 picture ready". A picture can
  go with no words. Wrong files or too many come back with a note.
- Pictures are kept (table assistants_pictures, files under assistants/pictures/), shown in the
  chat to its owner (and to admins on Chat Thread pages), at /assistants/pictures/ID, and go
  with a deleted chat or account.
- The AI connection carries pictures (core adapters, Tony's say: AiMessage has pictures): sent to
  OpenRouter as image parts and to Claude as image blocks. The AI sees the pictures of the last
  six messages. DeepSeek's Pro (the deep model) reads words only: Yvonne is told never to hand a
  picture message on ([[deeper]]); if she does anyway, the deep model gets the words with a note
  that a picture was there.
- Credits: each picture takes 300 credits on top of the answer's (admins still free).
- Safety: Yvonne is told to read pictures with the same care as words, and the same marks
  (harm, serious, abuse) apply, so the same log and admin alerts follow.
- On the test copies the stand-in AI says "(and 1 picture)" when it got one.
- Journey: yvonne-pictures.

## LNP28c (14 Dec 2026): Yvonne's page at /AI

Tony: "Needpedia didn't have a /assistants section, what's this for? /AI is where you should see
your convos with the AI / Yvonne." and "I want it to be like here where the left side has past
convos and to the right is the last one you had, or an empty chat window if you haven't talked
with the AI in more than 2 hours."

- /AI (and /ai) opens the full page in place; See All, New Chat, the chat list and sending from
  the full page all use /AI. The room's own addresses still work.
- With no chat asked for, the page (and the small helper) opens the last chat only if it changed
  in the last two hours; otherwise an empty chat, with past chats on the left.

## LNP29 (15 Dec 2026): Fediverse likes and replies

Tony approved the core change ("1 okay"). On /AI: "It's good but it's displaying the previous
convos at the top, and I want those on the left. Like it is on most AI chat windows."

- /AI keeps past chats on the left down to phone size (480 pixels wide); it used to put them on
  top below 700, which a half-screen browser window is.
- Core (src/core/federation): likes, emoji reactions and boosts of posts here are counted
  (core_federation_reactions), and taken back when undone; an unfollow is heard too. Replies to
  posts here, and to replies kept here, are told to the rooms (fediverse.replied, reply-gone,
  account-gone). A deleted account on another server takes its likes, replies and posts here.
- Replies show as comments by a stand-in person named @user@server (no sign-in), counted new
  when they arrive so mod aids read them, held like any comment when a mod aid holds. The post
  writer (and the writer of the comment answered) is told. Banned words keep a reply out.
- A post page shows "From the Fediverse:" with likes, each emoji and boosts, under the vyybes.
- Fediverse feed posts (the feed page and the Wall's Fediverse tab) get the Vyybe Meter and a
  reply box. Each person sends one like per post: the emoji of the first vyybe they still give
  it; taking that one back sends the next one's emoji instead; none left takes the like back.
  Could instead send one emoji reaction per vyybe, but Mastodon and Misskey keep one per person.
- Pictures (up to four, not the ones inside the text) go out with posts as attachments, and
  pictures in posts and replies from other servers come in (a reply's as "Picture: address").
- Deleting an account here says goodbye to its followers and the servers of people it
  follows before the account goes (they check the goodbye with its key); the delete waits a
  few seconds at most.
- Not built yet: relays; boosting from here; a reply here showing in the person's own feed.
- Journey: fediverse-likes-and-replies.

## LNP30 (15 Dec 2026): Project Leapfrog teacher spaces

Tony: "just throw something together and we adjust it from there". Built inside the AI
assistants room (src/rooms/assistants/leapfrog.tsx), so no new room and no core change; it can
move to a room of its own with Tony's say.

- /leapfrog: what Project Leapfrog is, the agreement (kid codes; "Our tools cannot be used to
  persecute anyone on the basis of their race, gender, religion, or orientation"; chats are
  public; data line), and the join form: name and email (only when not signed in), school, town
  and country, what they teach, phone or WhatsApp (optional), a note, a screencast tick, and the
  tick that signs. A signed-in person joins with their own account.
- Joining makes an account with a password nobody knows, signs them in, emails their return
  link (/leapfrog/ and a 22-letter code that signs them in, no password), starts four chats
  (Start here, Kid codes, Stories in English and your own language, Your own AI setup later)
  and alerts Tony (alert kind leapfrog).
- On /AI a teacher sees a box above their chats: AI credit left in dollars, their return link,
  the reminders and five one-click examples. Yvonne gets the Teacher part of her instructions
  (editable on AI Prompts; default TEACHER_DEFAULT) and what they teach.
- The meter counts each answer's real cost in dollars (what the AI service reports), not
  credits. $10 to start; at $8, $9 and $9.50 a warning in the chat and an alert; at $10, Tony's
  words "This space has used its $10 of AI credit. Please ask Anthony to add more." and no box.
  Could instead have used the credits every person has; dollars match what Tony decided.
- /leapfrog/chats: anyone can read teachers' chats started since they joined; pictures are left
  out (children could be in them). /leapfrog/admin (master admin): every teacher, details,
  meter, return link, and Add $10 (kept in the admin record; warnings start again).
- Leapfrog's idea post and group are linked on the old site (o.needpedia.org/posts/686 and
  /groups/18).
- The Fediverse likes journey failed now and then in the gate: it liked the first post on Anna's
  feed, which was sometimes Bob's newer photo post, then looked for the like on the garden post.
  It now waits for both posts and likes the garden post by its title (and waits up to 90 seconds
  for things to arrive).

## LNP31 (15 Dec 2026): everyone's BCB, and teachers start in theirs

Tony: "Let's build the BCBs into user accounts, then make it so once a teacher accepts, the
system creates them an account on LNP. All BCBs should have a thread for what Needpedia and
related tech are, (including the BCB), and one for runnin their own systems if they want, both
preloaded on the side. The thread they start off on is all about them and their interests,
(called "Your Interests")". Built inside the AI assistants room (src/rooms/assistants/bcb.tsx),
no new room.

- /BCB: every signed-in person's own personal AI. Its chats are rows of assistants_threads with
  assistant BCB; three are pinned (column pin): Your Interests (where it opens when nothing
  recent was going on), What Needpedia and its tech are, Running your own systems. They're made
  the first time someone opens /BCB (or joins Leapfrog), each opening with the BCB speaking.
  Signed out, /BCB says what a BCB is, with Sign in and Join.
- Siloed: the BCB is told only this person's own BCB chats. What they said in Your Interests
  (its last 16 messages) goes with every other BCB chat. /AI (Yvonne) lists only Yvonne's chats
  and links to the BCB ("Your BCB"); the BCB links back ("Ask Yvonne"). Yvonne's safety rules
  (the same words, now in SAFETY) and switching off apply to the BCB too; nothing disabled.
- Instructions: helper BCB on AI Prompts (default BCB_DEFAULT), with Tony's words on why it's
  not Yvonne and on not sharing sensitive information. Three knowledge entries (0005 table
  file, editable on the AI knowledge page): Project Leapfrog (part all, so Yvonne knows it too),
  What Needpedia and its tech are and Running your own systems (part bcb, always with their
  pinned thread).
- Posting for them: the BCB writes a post between [[post: TITLE]] and [[/post]]; the chat shows
  it with a "Post it on my Wall" button (the normal post form, so every check applies). Nothing
  is posted until they press it.
- Teachers: joining Leapfrog makes their account (as in LNP30) and their BCB, then opens Your
  Interests with the Leapfrog welcome. The teacher box (meter, return link, examples) is on
  /BCB; the examples start BCB chats; the return link opens /BCB. A teacher's BCB gets the
  Teacher part of the instructions, what they teach, and the Leapfrog knowledge. The LNP30
  starting Yvonne chats are gone (replaced by the BCB's threads). /AI tells a teacher their
  space is their BCB. The meter covers both their BCB and Yvonne.

## LNP32 (15 Dec 2026): the BCB's own moves, Stop, Give Feedback

Toward the Nexus BCB (Tony's BC28-BC35 and NPA4 decisions). Inside the AI assistants room, no
core change. The moves are told to the BCB in code after its instructions (bcbMoves in
src/rooms/assistants/bcb.tsx), so a saved version on AI Prompts can't lose them.

- Switching threads by itself: the BCB is shown their other BCB threads that have their
  messages (pinned first, then the 12 newest), numbered. If the new message clearly belongs in
  one, it replies only [[switch: N]]; the message (and its pictures) moves there and that thread
  answers with its own history. A new chat left empty is removed. The page shows "Auto-Switched
  to [thread]" with Undo (moves both messages back, making a new chat again if needed) and an X.
  Tony (BC33): don't switch just because a thread is mentioned. Never twice for one message.
- Grey-text junk marking (BC33-35): each message goes to the BCB as "(message N) ..."; it adds
  [[grey: 3, 5-7]] for ones not needed anymore (never the one just sent). Greyed messages
  (assistants_messages.junk) aren't sent to it again, nor carried from Your Interests; on the
  page they fold into "N messages greyed out (not needed anymore)", which opens to the faded
  messages, each with Un-grey. A note under the chat links to them when it happens. Copied
  "(message N)" bits are taken out of answers.
- Task done (BC31, BC51): [[task-done]] at the end, when the task looks finished without the
  person saying so; the newest answer then shows "Task done - Start New Session?" (/BCB?new=yes).
- Stop, for every AI chat, phones included (NPA4: "Give it fucking 3 stop functions in one if
  that's what it takes"): after Send the arrow's circle becomes a red Stop. Pressing it says
  "Stopping" and stops three ways: a beacon and a keepalive request to /assistants/stop (naming
  the message by the ask field the browser fills in), stopping the page's wait, and reopening
  the chat. The site then makes no further AI call for it (no deep model), saves no answer and
  charges nothing (credits or a teacher's meter). Limit: an AI call already running isn't cut
  off midway, since that needs a cancel option in the core AI piece (src/core/adapters).
- Give Feedback (BC31, BC35): tiny grey "Give Feedback ^" just above the box, opening to "How is
  this chat going?" (Great, Good, Okay, Not good, Bad) and a box for words. Kept in
  assistants_feedback; the master admin reads them at /assistants/feedback, linked from the
  Conversations page, each with Read the chat.
- Also: the chat page now shows its note (for example "The AI helper did not answer"), which it
  was sent but never displayed. Journey: journeys/bcb-moves.test.ts.

## LNP32b (15 Dec 2026): Stop really cuts the AI off; auto-switch off by default

Tony (15 Dec 2026): "autoswitching for BCBs needs to be switched off by default, it's buggy and
I don't have time to fix it rn." Tony (NPA4) on Stop: "Not being able to stop AI on mobile gets
expensive... it would completely fuck over an ultra poor person."

- Stop now cuts off the AI call that's running. AiRequest has an optional stop signal (core
  change in src/core/adapters/offers.ts, OK'd by Tony). With it the request to OpenRouter (or
  Claude) streams, because only a streamed answer actually stops, and stops being billed, when
  the line is cut; an ordinary request keeps running on the AI company's side. /send keeps a
  cut-off switch per message in memory (same server); /assistants/stop flips it, so the call
  ends at once and nothing is saved or charged, as before. Chats without a Stop name don't
  stream and work as before.
- The BCB switching threads by itself is off unless the person turns it on: "Auto-switch
  threads: Off / Turn on (still buggy)" under the pinned chats on /BCB (table
  assistants_auto_switch, a row means on). Off, it isn't told about other threads at all, and a
  switch mark is ignored. Greying out and Task done still work.
- A down button inside every AI chat (toward the Nexus BCB, from the LNP32 list). After an
  answer comes, a new answer taller than the chat now opens at its start instead of its end,
  and the down button glows until they've scrolled to the bottom. Scrolled up any other time,
  it shows without the glow. It takes them to the newest message. In src/browser/send-box.ts.
- The stand-in AI waits 20 seconds when a message holds [[stand-in-wait]], unless stopped, so
  journeys/bcb-moves.test.ts checks the cut-off; it also checks auto-switch starts Off.

**Can't see / not the same yet:** OpenRouter says stopping a stream ends billing only for some
AI companies; for others the part written before Stop may still be billed to us (the person is
never charged). Auto-switch still has its bugs when turned on.

## LNP33 (15 Dec 2026): What the BCB read, notes on greyed parts, peeking back

Toward the Nexus BCB. Tony (BC33): "an expandable section for users to read what the AI read.
And use CTRL F." (BC33 close): collapsible sections showing what the AI read "should also go
grey if irrelevant". (BC35): "Can we enable the AI to ungrey stuff automatically. Theoretically
it could peek at something and re-grey it for the next AI reading/response. Bonus points if the
AI could add or edit notes on greyed out text" and "short notes on grey text can be super short,
just keywords and a word or token count in some cases".

- What I read: under every BCB answer, a folded "What I read (N)" lists the notes it was given
  for that answer (knowledge entries: its pinned thread's, Project Leapfrog's for teachers, and
  the ones matching the message; plus what they said in Your Interests, shown as a link). Each
  read's words show the first time it appears in a chat (later answers say "shown above"), so a
  browser's find-in-page finds them even folded. Kept in assistants_reads (answer, key, title):
  the words come from the knowledge entry as it is now, not a copy (keeps the table small).
  Could instead have saved a copy per answer.
- Reads can go grey: each read is lettered for the BCB, (read B), and the same grey line takes
  letters: [[grey: 3, B]]. A greyed read stops being sent in that chat (assistants_read_greys)
  and shows faded under the answers, with Un-grey. The person can Grey out or Un-grey any read
  themselves. Your Interests is never greyed.
- Notes: the grey line can end with a short note after a bar, like
  `[[grey: 3, 5-7 | France quiz done]]`. Greyed messages now say "3 messages greyed out (not
  needed anymore): France quiz done, 240 words" (the page shows a dash before the count). The
  BCB is told each greyed run in one line (numbers, note, word count), and greyed reads by
  letter and note, not their words.
- Peeking back: a reply of [[ungrey: 4]] or [[ungrey: B]] brings those back and it answers
  again at once (once per message, no switching), and it may grey them again in that answer.
- Thread picker wording (Tony BC30 on teachers: "make sure their BCBs aren't always reverting
  to past convos unless there's an ideal past convo"): when auto-switch is on, the BCB is told to
  switch only when an old thread is an ideal fit (the same piece of work); a new lesson plan,
  story or quiz like an old one stays as its own chat. Auto-switch's bugs aren't touched (Tony:
  "I don't have time to fix it rn").
- journeys/bcb-reads.test.ts checks all of it with the stand-in AI.

**Can't see / not the same yet:** grey notes can't be edited later by the BCB (only set when it
greys); a read's words are today's, so an edited knowledge entry shows its new words under old
answers. Reads are only knowledge and Your Interests: the BCB can't read web pages or uploads yet.

## LNP34 (15 Dec 2026): Files the BCB reads, fixing grey notes, task done without being told

Toward the Nexus BCB. Tony (BC35): uploads for "all common text doc formats including docx and
opt (the linux one). -And PDFs. And web links."; "Bonus points if the AI could add or edit notes
on greyed out text". (BC51): "the user isn't typically gonna tell the AI that a task is done...".
"just throw something together and we adjust it from there".

- Files: the BCB's message box takes files as well as pictures (same button, up to four a
  message, 10 MB each): plain text (also markdown and CSV), web pages saved as files, Word
  (.docx), LibreOffice Writer (.odt) and PDF. Only the words are kept (assistants_docs), not the
  file. src/rooms/assistants/docs.ts reads them with no packages: Word and LibreOffice files
  are zip files of XML, unzipped with the built-in unpacker; PDF pages are read through each
  font's table of letters, and words are put in lines by where they sit on the page, so
  letters drawn with a second font (Yoruba's dotted letters, Arabic) land in place. Locked
  PDF files and scanned pages (pictures of text) say so. Tests: src/rooms/assistants/docs.test.ts.
- Each file is one of the BCB's reads in that chat (the newest eight files, the first 12,000
  letters of each, with how many words were left out): lettered, listed under What I read with
  its words (the first 30,000 letters shown), greyed like the rest, by the BCB or the person.
  The message bubble names each file with its kind and word count, and the BCB is told which
  read each attached file is. Moved with its message when the BCB switches threads, and back
  on Undo. Yvonne's chats still take pictures only.
- Web links (core change, Tony's yes in LNP34: "That's a good idea, please do."): links in a
  BCB message (up to three) are read by a new page reader, src/core/adapters/pages.ts, handed
  to rooms as kit.pages. Public pages only: never this machine, a private network or a cloud
  provider's settings address (checked for every address the name points to, at every
  redirect), usual ports only, at most five redirects, 10 MB and 20 seconds. A page (web page,
  PDF or text) is kept like a file, kind "Link, ..." named by its title, its words starting
  "From" and the address; the bubble says "Read the link". A link it can't read isn't kept and
  the BCB is told why. The test rig's stand-in serves two made-up pages and never uses the
  network.
- Credits: a file costs one credit for every 20 letters the BCB is sent of it, at least 50 (a
  12,000-letter file is 600). Teachers pay their meter as before (the AI's real cost).
- Fixing notes: a last line `[[grey-note: 3-5, B | new keywords]]` gives greyed messages or
  reads a new note; they stay greyed.
- Task done: the BCB is told how to judge it itself (it gave the finished thing and nothing is
  open; they thank it or sign off; their newest message starts something unrelated). And a
  short closing message (thanks, perfect, got it, up to 60 letters, no question, no "now",
  "add", "but" and the like) shows the Task done button even when the BCB missed it, except in
  the three threads on the side.
- journeys/bcb-files.test.ts checks it with the stand-in AI.

**Can't see / not the same yet:** pages that need a sign-in or are built by scripts after
loading show little or nothing. Not read yet: older Word (.doc), RTF, slides and
spreadsheets; scanned PDF pages; the rest of a file past 12,000 letters (it's told how much it
missed). A file's letter can change as more files come (greys follow the file, not the letter).

## LNP35 (15 Dec 2026): The BCB reads long files part by part, older Word files, rich text and slides

Toward the Nexus BCB. Tony (LNP handoff, from BC34): "I'm gonna be enabling people to upload
articles and enable the AI to take notes on things it's read, and cite sources"; next items were
reading the rest of a long file past its first 12,000 letters, older Word (.doc), RTF and slides.

- Long files: a file or linked page longer than 12,000 letters comes in parts of 12,000. The
  BCB gets one part at a time and is told which part it has ("part 2 of 8") and how many words
  come before and after it. To read on it answers with only `[[read-on: B]]` (the next part of
  read B) or `[[read-on: B, 5]]` (part 5): it gets that part and answers then, up to three times
  for one message. It stays on that part in that chat until it asks for another. What I read
  names the part it read. People never see the mark.
- Credits: each part it moves to costs like a file, one credit for every 20 letters of that
  part, at least 50. Teachers pay their meter as before.
- New kinds of files: older Word files (.doc, Word 97 to 2003), rich text (.rtf), PowerPoint
  (.pptx) and LibreOffice slides (.odp), each slide headed "Slide 1", "Slide 2" in the order the
  deck shows them (speaker notes left out). Still no packages: the older Word reader opens the
  old Office container itself. Older PowerPoint and Excel files (.ppt, .xls) say to save as a
  newer file.

- Code: src/rooms/assistants/docs.ts (readers), bcb.tsx (parts, the mark, its instructions),
  offers.tsx (reading on with peeking back), migration 0010-bcb-doc-parts.sql. Tests:
  src/rooms/assistants/docs.test.ts; journeys/bcb-files.test.ts reads on through a long file.

**Can't see / not the same yet:** spreadsheets (.xlsx, .ods), older PowerPoint (.ppt), scanned
PDF pages; speaker notes on slides; the BCB can't yet keep its own notes on what it read or cite
sources by page.

## LNP35b (15 Dec 2026): Looks per person: Tony's 13 looks, your own look, and Yvonne changing it

Tony (LNP20): each user should choose their own look from his 13 style variants, in settings or by
asking Yvonne. (LNP35): "I'd like a spot in user settings that lets them change them manually
too. Props if users are allowed to enter in their own custom look for the site too."

- Settings has a new card, Your Look (/users/edit#look): the usual Needpedia look, Tony's 13
  looks from "13 New Looks for Needpedia.txt" (Blueprint, Museum Placard, Neo-Brutalist, Art
  Deco, HUD Telemetry, Minimal Future, Data Art, Stained Glass, Constellation, Thermal, Film
  Noir, Comic Book, Kaleidoscope), each with a sample of three colors and a few words, and Your
  own: four colors (page, boxes, words, buttons and links), letters (clean, book, typewriter,
  bold poster, playful) and corners (square, a little round, round). Save Look.
- The 13 were made for one post; each is now a whole-site look: its colors, letters and
  signature touches (grids, star field, stained-glass light, corner brackets, thick ink lines,
  centered gold titles) on every page. Dark looks bring dark boxes and menus too.
- The look follows the person: every device they sign in on, every page. Visitors see the
  usual look.
- Yvonne (and the BCB) change it when asked: a named look, the usual one, or a look made from a
  few words ("make it forest green with round corners"); the chat says "(Your look was
  changed.)" and the page reloads.
- Only checked colors, letter kinds and corner kinds are kept for a person's own look, so
  nothing else can get into a page.
- Code: src/theme/skin-NAME.css (the 13) and skin-dark.css, SKINS and lookSheet in
  src/theme/offers.tsx, the Your Look card and /notifications/look.css in the notifications
  room (table notifications_looks), the look mark in the assistants room. Journey:
  journeys/looks.test.ts.

**Can't see / not the same yet:** the looks don't change the moving background view (Screen readouts). A person can't yet paste in
their own style sheet (only the checked settings), and visitors can't pick a look.

## LNP35c (15 Dec 2026): Look examples, your own style sheet, stronger lines

Tony (LNP35): "Instead of showing squares with colors in them, we need to have an example post for
each one. As a thumbnail users can click on to see a full picture." "I'd like an upload page for
people who wanna upload their own style sheet. It can have a link to an explainer page about what
our systems accepts. Most users will simply pass that to an AI and have it make a style sheet."
""Custom" is a drag and drop section with a button for uploads so people can also use it on
mobile." "Might also be good to have an option to make lines more prominent too".

- Your Look shows a live, shrunk example post for each look (the usual one and the 13). Click
  one to see it full size, with Use this look and Back to Settings.
- Custom: drop a style sheet (.css) on the box, or press Upload a style sheet (phones). It
  becomes your look straight away. Up to 100 KB. Taken out, and named in the note: imports of
  other sheets, pictures or fonts from other sites, style and script tags, old script tricks.
- needpedia.org/look-guide: a public page to hand an AI, with every setting and page part it
  can style, a sheet to start from, and the 13 looks' own sheets to learn from.
- Stronger lines: a checkbox in Your Look; lines between things show more (helps dark looks).
- needpedia.org/look-reset: a plain page that puts the usual look back if a sheet breaks things.
- Yvonne can turn stronger lines on or off and switch to the uploaded sheet; her color looks
  show in Your Look as Made with Yvonne. The four-color picker in Settings is gone (Yvonne still
  makes color looks from a few words).

**Can't see / not the same yet:** examples show one made-up post, not the person's own pages.

## LNP36 (15 Dec 2026): The BCB copied from the Nexus BCB

Tony (LNP35): "This is my BCB? It doesn't look anything like BCBs are supposed to. Please inport
the code for the BCBs... Wait, that's in a different language isn't it? If so I wanna clone it as
best as possible." "Also I'm seeing a button saying "Task done - Start New Session?" It presented
that to me with no clear reason for it, let's just clone the BCBs. I think you can even drag and
drop files into them."

Read from the Nexus BCB page (~/Needpedia_Nexus/bcb.html) and copied into /BCB, keeping what NP
Light's BCB already did (greying, what it read, files, links, reading on, look marks, posts):

- Its own dark look, whatever look the person picked, filling the screen under the site bar.
- Left: New Chat, Keyword Search (lists every chat with the words, bits of text with the words
  in bold, Clear), Ask Assistant (a question about past chats starts a new chat; the BCB gets
  what their other chats say about it, shown as Searched your past chats), a back link to
  Needpedia, then the chats, each with a menu to rename or delete it.
- Right: Your Threads (Your Interests, What Needpedia and its tech are, Running your own
  systems).
- Middle: the settings gear (auto-switch, credits left, Ask Yvonne instead) and the black tabs
  that fold each side away (remembered on that device). On a phone each side covers the screen
  and the big <<Back to Chat button closes it.
- Messages: round pictures, boxes (theirs on the right), the BCB's name on its answers, code in a
  box with Copy, a file it writes (=== FILE: name === to === END ===) in a card with Download,
  lines starting # as headings, **bold** and `code`.
- The typing box: tall, its buttons in a column on the right as black squares (thumbs for Give
  Feedback, the clip for files, send), a line under it to drag it taller or shorter, and files
  dropped on it go with the message.
- Once sent, the message shows at once with a Thinking bubble; its round picture is a red stop
  sign that stops the AI.
- Task done, as strict as the Nexus one (BC32c): never before ten messages; no thanks holds it
  back ten more; pressing it has the BCB write what to carry over, and a new chat named After:
  (the old name) opens with it.

**Can't see / not the same yet:** the Nexus BCB's thread sessions (Thread chats, Normal chats,
Symposium), effort levels, the model and web switches, the key money chip, jumping between
handoffs, thumbs on each answer, and the boxes where threads talk to each other.

## LNP36b (15 Dec 2026): Chat types, Symposium and effort in the BCB

Tony (LNP36): "We still need to add the 'chat type', let's not forget symposium mode either."
"I see the attach button and the one for sending/entering/submitting text, but I don't see the
ratings button or the one for changing the effort level, in the new BCB yet. The resize button
also needs to be right above those, right above the text input section. The enter button should
be at the bottom and the menu it brings up needs to be visible on mobile and desktop, which can be
a little challenging." "we don't need that because the AIs circle thing changes to say stop when
it's writing. I just need that stop button to work."

- Chat type (left): Thread, Normal, Symposium, plus the Symposium Mode button. Thread: the
  left lists the picked thread's sessions; Your Threads on the right with New Thread (a name and
  what it's about); New Chat starts the thread's next session, which gets what its earlier
  sessions said; Task done in a session opens the thread's next session. Normal: chats tied to
  no thread; the threads side folds away.
- Symposium: the message goes to Composer, which asks copies of the person's threads (ASK
  blocks); each copy answers in the group chat and may hold one side talk with another copy, then
  reports back; at most four rounds, or Stop. The right side lists Composer and the copies that
  talked (each opens its own part). Wrap up: each copy writes a note for its real thread; Save
  puts the notes in each thread's newest session. Paid like any BCB answer.
- Effort (the gauge button): Fast, Med, High (the deep AI answers), Max (deep AI, more reading
  on and peeking back); kept on the device; its menu opens above the button on a computer and in
  the middle of a phone's screen.
- The typing box's buttons, top to bottom: effort, thumbs (Give Feedback, always there), clip,
  send. The resize line sits above the box. The send arrow stays an arrow while the AI works;
  Stop is the red stop sign on the round picture.

**Can't see / not the same yet:** Tony's own Nexus BCB isn't in his NP Light account; symposiums
take only one person's threads (no everyone-together symposium yet); a symposium answers in one
go, without the live view of who is talking.

## LNP36c (15 Dec 2026): BCB tidy-up

Tony (LNP36): "Let's remove the "Give Feedback ^" tho since we have a button for feedback now."
"When someone chooses chat type: thread the spot below that should let you choose which thread."
"Let's make it say that again instead of trying to explain that Max is higher than normal like
we're doing now. Everyone already knows that, the number of calls tells you how much so, which is
more useful."

- Give Feedback opens only from the thumbs button (its folded words are hidden in the BCB).
- The back link to Needpedia and the Symposium Mode button are gone (the site bar and New Chat
  do those jobs).
- Chat type Thread shows a Thread picker under it.
- The effort menu says each level's rounds: Fast 2, Med 4, High 8, Max 15 (how many more answers
  one message may take when the BCB peeks back or reads on).

## LNP37 (17 Dec 2026): People's own spaces

Tony (LNP36): "Do these BCB spaces have any server access yet? I want them to be able to claim a
bit for users so they can try their own stuff like I did with 3D mode Needpedia. Naturally it can
tell users that they can contact me for more, and doesn't crash, or slow down the server much."

- A BCB writes a file between a line `[[file: NAME]]` and a line `[[/file]]` when its person asks
  for a page, game, tool or file. It's saved at once in their space; the chat shows a card with the
  link (or why it wasn't saved, and to contact Tony for more room). The saved answer keeps only
  `[[saved: NAME | ADDRESS]]`, which the BCB reads later as what it saved.
- The space address is u. in front of the copy's own (u.needpedia.org), made by spaceAddress in
  the core adapters (a core change). A person's files are at /THEIR_NAME/NAME there (their
  fediverse name); index.html opens at /THEIR_NAME/.
- That address answers only these files, never a Needpedia page, and sends each file with a
  sandbox rule (scripts run, but with no address of their own: no cookies, no sign-in, no saved
  browser storage, nothing of another person's). Only GET and HEAD.
- Room: 100 MB each, 5 MB a file, 500 files, 5 GB for everyone together (so the disk never fills).
  Files only, nothing runs on the server. Kinds: html, css, js, json, txt, md, csv, svg.
- Your space (/BCB/space, linked on the BCB's left side) lists the files with their size, a link
  each and Delete, and how much room is used. Deleting an account takes its space away.
- Code: src/rooms/assistants/space.tsx, its table assistants_space_files (migration 0013), the
  app's first step in src/app.ts. Journey: journeys/bcb-space.test.ts.
- Needs, on Tony's side: the address u.needpedia.org in Cloudflare, sent to the same place as
  needpedia.org by the server's tunnel.

## LNP37c (17 Dec 2026): Your BCB posts, renaming

Tony (LNP37): "Can the BCB edit names of docs it posts? And give users a list of all their links if
they ask for it? There should be a place they can go to see all their BCB online posts. Let's make
it /bcb/posts."

- /BCB/posts (Your BCB posts, linked as "Your posts" on the BCB's left side) lists each file with
  its full link, size, a Rename box and Delete. /BCB/space goes there.
- The BCB renames a file with a line `[[rename-file: OLD | NEW]]`; the chat shows a card with the
  new link. The old link stops working.
- The BCB is told every post's full link and the /BCB/posts page, so it can list them when asked.
- A full space (or all spaces together) sends the master admin a phone alert, kind space-full, at
  most once an hour per person.

## LNP37d (17 Dec 2026): The BCB changes and deletes its posts; "BCB harness"

Tony (LNP37): "do you wanna enable the BCB to edit and delete posts real quick". "no one is gonna
understand anything better hearing "bot council brain", most don't even know what an AI harness
is. So it needs to be referred to as the BCB harness, if anyone asks then we can explain how this
all evolved from the thread system."

- Changing part of a post: `[[edit-file: NAME]]`, then for each change `[[old]]` with exact text
  found once in the file, `[[new]]` with what goes there, then `[[/edit-file]]`. A part not found,
  or found twice, changes nothing and says which.
- Deleting: `[[delete-file: NAME]]`. Each shows a card (Changed, Deleted, or why not).
- Marks are done in order: renames, changes, new files, deletes.
- The BCB calls itself the BCB harness; asked, it explains an AI harness and that it grew out of
  Tony's thread system. Migration 0014 changes the old words in saved notes and saved prompts.

## LNP38 (17 Dec 2026): Sent words leave the box; BCB edits that work; long pages not lost

Tony (LNP38): "Hmm, odd, when I enter text and hit enter, the text stays in the input text field
while the AI is trying to think. Looks like it's also crashing too". His test: the BCB made a page,
was asked to change "Bot Council Brain" everywhere, said "Done", and the card said this part wasn't
found; reading the page's link then gave "The AI helper did not answer."

- Sent: the words leave the box at once (a hidden copy is what's sent). The BCB page already
  showed the message and a Thinking bubble; Yvonne's chat now does too, with moving dots.
- Edits: `[[old]]` text written on one line with spaces round it is found (the likely miss), then
  any spacing and small or capital letters; the new text goes in without the extra spaces.
  `[[old: every]]` changes every place. Found twice without it: the card says how many times.
- `[[read-file: NAME]]` gets a space file's exact text (once per message) and the BCB answers
  again; a link to the person's own space gives the file's exact text, not the page's words.
- The BCB is told not to say "Done" (the card says), to read before changing, and to change parts
  of big pages rather than write them out again.
- An answer cut off partway through a file saves nothing, hides the half-written rest and shows
  why on the card. The AI may write 16000 tokens (was 4000 through OpenRouter, 8000 Claude): a
  whole page fits, and a thinking model has room to think. A deeper answer that comes back empty
  keeps the first one. A failed answer is written to the server's log
  (`AI helper answer failed: ...`), so the next crash shows why.
- "Need more room? Contact Tony" shows only when the reason is about room.
- Core change (Tony's yes by running the update): the two max_tokens lines in
  src/core/adapters/offers.ts.

## LNP38b (17 Dec 2026): Receptionists

Tony (LNP38): "I wanna make this the BCB I use in the future so when people have questions for
me my AI on Needpedia (light) will be able to answer them, (nomatter which NP instance they're
on). I'm gonna make an outward facing part of BCBs that lets other people ask user's personal
receptionist. This AI will be designed to be very careful to not share anything sensitive from
people's BCBs. People will need a whole page (including a text input section /
user-generated-receptionist-instruction-sheet) for setting up what they want theirs to be able
to share, if at all." His choices: reads "Your whole BCB, told to hold back anything sensitive"
("I know, we're already telling users to avoid adding sensitive info until we've had time or get
volunteers willing to help us develop more secure systems."); "Off until they set it up";
"Everyone gets a decent amount per day, a warning when it starts getting low, and an offer to
either contact me or add their own API key. Which should have cost limits on it incase someone
manages to get their key with a prompt injection attack."; the owner sees every conversation and
gets messages: "That's a great idea and /AI should have a link to that in addition to their BCB".

- Owner's page: needpedia.org/BCB/receptionist. On or off (off at first), the instruction sheet,
  messages taken, suspicious questions, every conversation (each opens read-only).
- People ask at needpedia.org/ask/NAME (NAME is their Fediverse name), signed in or not, from any
  instance. Not signed in: an optional "your name, and how to reach you" box the first time.
- It's sent the sheet and the owner's BCB chats (Your Interests first, then newest, 30 messages a
  chat, greyed ones left out, 40,000 letters at most). Lines about passwords, keys or PINs and
  key-like or long codes are taken out before anything is sent. Safety rules outrank the sheet.
- `[[message-for-owner: ...]]` and `[[suspicious: ...]]` become notes on the owner's page plus a
  bell alert (kind receptionist). It can't act for the owner.
- Each asker: 4000 AI words-pieces a day (warning at 1000 left; then "contact Tony at
  Info@Needpedia.org"); all receptionists together: $5 a day. Admins aren't counted. Costs go on
  the copy's own AI key, not the asker's credits.
- Links: "Your receptionist" beside "Your posts" in the BCB, and on /AI. The BCB is told it exists.
- Not yet: people adding their own AI key (with a spending cap); asking from inside another
  instance's BCB (today they open the ask page); Yvonne's knowledge about it (after the rebuild).

## LNP38c (17 Dec 2026): Receptionist page changes

Tony (LNP38): "In /ai I'm seeing " Your receptionist (who asked it, and messages for you)", let's
remove the stuff in paranthesis." "In /receptionist it says "Turn my receptionist on", that
sounds like an HR violation. Let's change that to "Acivate My Receptionist". And give it a nice
big toggle switch." "we need a chat window for the receptionist so people can test how it's
performing. And so it can answer questions about itself." "The instruction sheet section should
be collapsable, as should the receptionist chat window and "conversations" and "Messages for
you"." "I def want it to be a feature that requires the one asking is logged in, not just
anyone online."

- needpedia.org/receptionist (and /BCB/receptionist): opens with Tony's words about Needpedia,
  /impact and /receptionist, then "the part of your BCB harness other people can talk to".
- A big sliding switch, Activate My Receptionist. Instruction sheet, Try it, Messages for you
  and Conversations each fold (all open at first).
- Try it: the owner's own chat with it (works while off). Nothing is passed on; a message or
  suspicious question shows as "(Test: this would reach you as ...)". It can explain itself.
  The owner's tries aren't listed under Conversations.
- Asking needs a sign-in; signed out, the ask page says to sign in. The asker's Needpedia name is
  used (the name box is gone).
- A Receptionist item in the profile sidebar (Impacts, Pictures and the rest): your own setup
  page, or the other person's ask page when theirs is on.

## LNP39 (18 Dec 2026): Receptionist alerts, shut-off, and what it reads

Tony (LNP38): "People may want to setup alerts and even shut down scenarios for their
receptionist, possibly setting it to get an alart and stay shutoff until they can get a minute to
figure out what happened, make sure it's all good and put it back online. The phone notification
app should be one option, as well as emails and regular notifications, for any given situation."
"Looks like it's not reading from my thread's PAs or anything yet." "Should be able to see social
media posts on Needpedia and a users wiki posts as well."

- /receptionist has Alerts and shut-off: four situations (it takes a message, it turns down a
  suspicious question, someone new starts asking, 30 or more questions in an hour). Each: Off,
  Notification only, Notification + email right away, Notification + daily email (the same
  choice shows in Settings under Your receptionist), Phone app (master admins only for now), and
  Turn it off until I check.
- Turned off by a situation: a red notice on /receptionist says when and why; askers see "taking a
  break right now". Switching it back on and saving clears it.
- Reading: it gets a short list of the person's public posts (wiki, wall and the rest, never
  private ones), About, Impacts and the links in their instruction sheet, with their real page
  addresses, and reads a whole one with [[read: P2]] / [[read: L1]] (links found in a page it read
  too), at most four at once, two rounds. It's told never to make up an address (Tony's test got
  a made-up u.needpedia.org address).
- Phone alerts: alerts can belong to one person; a master admin's go on the site feed their phone
  reads. /phone-alerts/my-key gives a signed-in person their own feed address. The phone app
  doesn't read personal addresses yet (passed to the phone app thread).

## LNP39b (18 Dec 2026): Receptionist chats, delete, copy box, its instructions

Tony (LNP39): "the test convos people have should be kept separately from the real ones and
after a few hours if someone comes back it starts with a fresh one. Then if they want to go back
to one they can click on a past one." "There should also be a delete button for test and normal
receptionist chats." "At the bottom right above "back to your BCB button" let's add a copy box
with the URL someone else would need to talk with their receptionist." "can we make the
receptionist toggle black and white?" "Where is the KB for them all at? I'd like to be able to
see it in master_admin section, alongside the other KBs."

- A chat quiet for 3 hours isn't reopened: the next question starts a new one. Under the send
  box: Start a new chat, and the past chats (how each began) to open again. Test chats on
  /receptionist work the same and stay out of Conversations.
- Delete: on each test chat, each conversation, and a conversation's own page. Messages for you
  that came from a deleted chat stay, without the link. Askers can't delete.
- A Copy box with the ask page address above Back to your BCB. The switch is black and white.
- Its standing instructions are AI type Receptionist on /assistants/prompts (master admin): New
  Receptionists version shows the built-in one to read or change; {owner} is its person's name.
  New in them: never pass on an abusive, threatening, harassing, hateful or sexual message (it
  flags it as suspicious instead); pages written for AIs are explained for people; [[deeper]]
  hands a hard question to DeepSeek's Pro.

## LNP39c (18 Dec 2026): Receptionist chat layout, and what it may share

Tony (LNP39): "This layout is too different than normal chat windows for AIs. Google Claude and
everyone else has a similar UI." "I can't delete the past test convos and it's getting large."
His test: "What is DN? I don't know which "DN" you mean — it isn't something I have anything
public on, and I can't guess or read it out of Tony's private chats." :(

- Try it and the ask page: the chats down the left side (how each began, and when), + New chat
  on top, a bin on each (Try it only; askers can't delete), the open chat beside them. On a
  phone the list sits above the chat. Deleting keeps you where you were.
- Its instructions: where the sheet says nothing, it may share what's about its person's public
  work (projects, tools, ideas, and the names and short forms they use) if it's fine for a
  stranger; when unsure what's meant, it says what it most likely is and asks. It also gets
  Needpedia's own notes (Yvonne's knowledge for everyone) that fit the question.
- No pictures for receptionists for now (Tony: "no pics necessary for now").

## LNP39d (18 Dec 2026): Receptionists share openly, search all chats, Nexus chats copied in

Tony (LNP39): "Oh I didn't realize it's set to only share what's in the instruction sheet. That's
not as useful as having their receptionist be able to access their threads. The goal is to have
people store no sensitive info and their receptionist being a double checker and a reminder for
them about that." "Security walls slowing us down is a bigger threat, we need to show people
it's possible to do things no one's ever seen before." "Think about an entire community of
collaborators who know what the users like and are currently workin on. The coordination of
tools, requests, time banking, and so much more could be coordinated."

- Its built-in instructions (AI type Receptionist) now: share freely what's about its person's
  work, projects, tools, ideas, interests and plans; the instruction sheet comes first. Kept back
  always: passwords, keys, codes, account or ID numbers, where they live or will be, phone or
  private email, health, money troubles, legal trouble, things said in confidence, other people's
  private details. Found one: [[sensitive-found: what kind and the chat's title]] makes a note
  ("Sensitive in your BCB (please take it out)") and the alert the person chose for "It finds
  something sensitive in your BCB", once per thing a month.
- It gets the titles of its person's newest 150 BCB chats (T numbers) and the newest chats'
  words (20,000 letters, was 40,000); [[search: words]] searches every BCB chat (messages holding
  all the words, 8 newest), [[read: T3]] reads a chat's last 40 messages, [[read: an address]]
  reads any public web page. No web search.
- Copying chats in: POST /assistants/bcb/import with header x-import-key (assistants_import_keys,
  migration 0017) and one chat as data (source like nexus:ID, title, created_at, updated_at,
  messages with role and content). A chat sent again replaces its copy. Tony's computer runs
  nexus-to-bcb.py every 15 minutes, sending new or changed chats from ~/admin-convs.

## LNP39e (18 Dec 2026): Receptionist always answers, rounder dropdowns

Tony (LNP39): ""The receptionist didn't answer. Please try again." this happened after the second
question and it happened way above for some reason." "the drop down boxes for stuff like
'notification only' is grey and boxy and looks lame. We should make those look nicer too.
Rounder, or boarderless"

- Answering: up to three rounds of reading and searching; if the answer is still only reading
  lines or empty, it's asked once more to answer with what it has. The deeper model failing
  keeps the first answer instead of failing the whole question.
- Notes like "didn't answer" show just above the send box, in the chat, on Try it and the ask page.
- Every dropdown on the site (not lists that show several rows): rounded, a soft line, a drawn
  arrow, the card color behind it; the line turns the accent color on hover.

## LNP40 (18 Dec 2026): BCB files in one zip

Tony (LNP39): "It would be more efficient if terinal skills had me using zip feature from AI like
you, and my own BCB so users only have to download 1 thing, and all the different files are in
it."

- When one BCB answer has two or more files (each still its own card with Download), a card
  under the last one says "All 2 files in one zip: NAME.zip" with Download all. The zip is made
  in the person's own browser (nothing sent anywhere), files kept as they are, names in any
  language; Python's unzipper and the usual unzip open it.
- The BCB names the zip with a line `=== ZIP: name.zip ===`, which doesn't show in the answer;
  without one it's bcb-files.zip.
- Found: the BCB was never told how to write files, though its page could draw them. Its
  always-told moves (in code, so a saved version on the AI Prompts page can't lose them) now
  say how (a line `=== FILE: name.txt ===`, the file, a line `=== END ===`), that two or more
  come as one zip, and that commands unpack it with `python3 -m zipfile -e`.

## LNP40b (18 Dec 2026): Zips both ways, and file by file still works

Tony (LNP40): "Lol I meant to implement the zip file stuff with the BCBs in general" "Sometimes a
person won't download a zip so if they download file by file it'll need to work for them too.
The fastest is zips for inputs and outputs but sometimes users of BCBs will just hit download on
individual files. Can the terminal work with zip files? I don't wanna force people to drag and
drop things from now on, that's way slower..." (His LNP40 test went to the receptionist: the test
step said "+ New chat", the receptionist's button; the BCB's is New Chat.)

- A zip sent to the BCB is read file by file, like attaching each one: text, Word, LibreOffice,
  PowerPoint, PDF and web pages inside it; up to 50 files; zips inside it aren't opened; files
  it can't read are listed. Names in any language read right (they used to come out garbled).
- Commands the BCB gives work whether the person pressed Download all or Download on each file:
  one command makes the folder, unpacks the zip if it's there, and moves each named file if it's
  there. No dragging. It also tells people how to make a zip to send it, in a terminal:
  `python3 -m zipfile -c ~/Downloads/out.zip file1 file2`.

## LNP40c (19 Dec 2026): The Thread picker reads as text

Tony: "'Chat type' has a drop down that looks fine but the section below that, 'Thread: Your
Interests" has a similar looking white thing, (around "Your Interests") that is stretching off the
page because some thread names are long. So let's make it where you just see text. The drop down
menu for 'normal/thread/symposium' will still need its arrow to let people know it's a drop down
menu. Please don't alter other pages"

- The Thread picker on the BCB page has no box or arrow now: the thread's name in bold, cut with
  an ellipsis when long, the whole name on hover, underlined on hover. Clicking it still opens
  the list of threads. Styled by its own id only (`#bcb-thread-pick`), so no other page or
  dropdown changes; Chat type keeps its box and arrow.

## LNP40d (19 Dec 2026): BCB page names, session numbers, Chat type with no box

Tony: ""Your posts" should be changed to "Your BCB Posts" "Receptionist" should be in /AI not /BCB
and let's change "Sessions of [thread name]" to instead say "Sessions:". Remember thread sessions
should get numbered, and have a code. The drop down for Chat type should lose the white
background. So it's just white text and the drop down symbol."

- Your posts is now Your BCB Posts. The BCB page no longer links the receptionist; /AI already
  does (beside Your BCB).
- The list heading says Sessions:, and each session of a thread starts with the thread's code
  and its number, oldest first (GARDENCLUB1, GARDENCLUB2). Counted apart from the chat list,
  which holds only the newest 300 chats. Deleting a session moves the later ones down by one.
- Chat type has no box now: its text and the arrow, styled by its own id only
  (`#bcb-chat-type`).

## LNP41 (19 Dec 2026): People's own AI key

Tony (LNP40): "an offer to either contact me or add their own API key. Which should have cost
limits on it incase someone manages to get their key with a prompt injection attack." (LNP41):
"People's own AI key: people can contact you or add their own AI key, with suggestions for
interested users to place spending limits in case someone steals the key with a prompt injection
attack. The receptionist's "out of questions" note would offer it too."

- /AI/key (signed in): what it is, four safety steps (a limit at the company, Needpedia's own
  monthly limit, little money in the account with automatic top-up off, a key just for
  Needpedia), then Add your key (OpenRouter sk-or- or Anthropic sk-ant-, checked before it's
  saved) or, once saved, the key's start and last four letters, this month's use against
  Needpedia's limit ($5 to start, $1 to $500), its limit at OpenRouter (read from OpenRouter; a
  warning when none is set), its last problem, Check my key again, Save limit, Remove my key.
- While the key is saved and under the month's limit, Yvonne, the BCB (chats, task done,
  symposium) and receptionists the person asks run on it: no credits, no teacher meter, no daily
  receptionist limit, and its cost isn't counted toward the $5 a day for all receptionists.
  Reaching the limit stops it at once, even partway through one message; then free credits again.
- The key is only ever sent in the AI company's request headers, never to any AI or page.
- The offer: "You have run out of AI credits. For more, contact Tony at Info@Needpedia.org, or add
  your own AI key." in chats; the receptionist's low and out notes end "or add your own AI key at
  /AI/key." with an Add your own AI key link. The BCB's Settings has Your own AI key, and says
  Using your own AI key in place of credits left.
- Core change (Tony asked for the feature; it can't work without one): the kit has
  kit.ownAi(key), and the core adapters reach the AI with a person's key and check it (OpenRouter's
  key lookup, Anthropic's model list). New table assistants_own_keys (migration 0018).
- Journey: journeys/own-key.test.ts.

## LNP41b (19 Dec 2026): Many AI companies, Group Symposiums switch, no Deactivate Account

Tony: ""OpenRouter key or a Claude key" only? I want to give users lots of options."
"needpedia.org/AI/key looks good but we need to add a toggle that lets users opt out of mass
symposiums... That's probably not the best name in an age of 'mass shootings'... "Group
Symposiums", AKA: G symposium. A copy of this switch will need to be available in /settings. And
if a user changes the toggle in one, it changes in the other, so the two toggles never
conflict." ""Deactivate Account" in /wall needs to be moved into settings too. Wait, that already
has "Delete my account" so I guess we should just delete the first one."

- Own keys from 11 companies (KEY_COMPANIES in the core adapters): OpenRouter, Anthropic,
  OpenAI, Google, DeepSeek, Mistral, xAI, Groq, Together AI, Fireworks AI, Cerebras. The person
  picks the company; a key with another company's start is turned down with which to pick.
  Saving reads the key's model list (chat models only, newest first, a sensible first pick);
  the page lets them pick or type another (Use this model). OpenRouter's empty model keeps
  Needpedia's usual two. A company that doesn't say what an answer cost is counted at a high-side
  price, so Needpedia's limit may stop a little early; the page says so.
- Group Symposiums (G symposiums): on unless turned off, one saved choice
  (assistants_group_symposium_out, migration 0019) with the same switch on /AI/key and on
  Settings; either changes both. Group symposiums themselves aren't built yet.
- /settings opens Settings (short address).
- Deactivate Account (a greyed "coming soon" item) is gone from the wall's sidebar; Settings has
  Delete my account.

## LNP41c (19 Dec 2026): No Musk companies, Settings folded at /Settings, Yvonne changes Settings

Tony: "let's remove anything associated with a business Musk owns. The open source AI models
folks like openrouter provide are okay but xAI is literally a Musk business right? We need to
remove all Musk business API keys." "The "Your Updates" section in settings...
"https://needpedia.org/users/edit" needs to start off collapsed. It's huge and blocks everything
else. Also can Yvonne change all settings for users yet? That's def a high value target. Can we
make this URL more like /Settings too? It's okay if it doesn't match Needpedia's URL for these
post types." ""Your Look" and the other sections should be collapsed too." On the group
symposium words: "Let's sell it a bit more, ya know what I mean? Not too much, happy
middleground."

- xAI is gone from the own-key companies (10 left), and Grok or x-ai models can't be picked
  through OpenRouter either.
- Settings: every section (Your Updates, Your Look, Group Symposiums, Account, Signed-in
  devices) starts folded; its heading unfolds it. An address ending #updates, #look,
  #group-symposiums, #account or #devices unfolds that one (src/browser/open-section.ts); saving
  a section comes back to it. Every link and return goes to /Settings (any capitals); the old
  /users/edit still works.
- Yvonne (and the BCB) can change the rest of Settings with [[settings: ...]]: each kind of
  update (off, bell, instant, daily, or all=), the daily email's time, time zone, group
  symposiums, and with an own key its monthly limit and model. Not name, email, password, the
  key, devices or the account, so no one can trick her into those. People see "(Your settings
  were changed.)". This adds about 600 words-pieces to each message she answers.
- The group symposium words sell it a little more.

## LNP42 (19 Dec 2026): People's own servers, with a Run button

Tony (LNP40): "Bonus points if we can add an option for them to add computer and/or server
space. In case they want to do more than we can provide with our servers. There's probably an
easy way to do this, like just having the BCB SSH into the other hardware." He picked (LNP41):
"BCB runs commands on their server over SSH (a remote login), with a Run button" and "I tried
using the BCB thread to make password boxes that would pop up if certain lines were crossed,
such as deleting multiple files. It's annoying so it should only be used on stuff like that,
otherwise the protocol you mentioned should be fine, (listing stuff and presenting a 'run'
button)."

- Your servers at /AI/servers (also /bcb/servers, and a link in the BCB's Settings): a short
  name, the address, the login and port. Needpedia makes a key pair for each server and shows one
  line to paste in a terminal on it; that lets the key in for that login. No password is shared.
  Check connection runs "uptime" there and keeps the server's own key; if that key ever changes,
  nothing runs until they press Trust a new server key. Remove, up to 10 servers.
- The BCB writes [[run: NAME]], the command, [[/run]]. The chat shows it in a box with a Run
  button; it runs only when they press it (60 seconds at most, 200 KB of output kept). What came
  back shows under it, and the last 5 go to the BCB with their next message. The command always
  comes from the saved answer, never the page.
- Risky steps also ask for their Needpedia password: deleting several files, a folder or a
  pattern, find -delete, wiping disks, shutting down or restarting, stopping services or
  containers, killing programs, recursive permission changes, git reset --hard or force push,
  dropping database tables, removing programs, changing logins, crontab -r, firewall resets.
  Deleting one file doesn't (src/rooms/assistants/risk.ts, with tests).
- The remote login is written on Node's own encryption (src/core/adapters/servers.ts), so
  nothing was added to the server. It speaks the modern key exchange, both common host key kinds
  and AES; a server set to only ChaCha encryption says so. Never the server's own machine or a
  private network. Checked against a real login server (OpenSSH 9.6) in every form it offers.
- Speed: nothing changes for ordinary pages. The BCB gets about 300 more words-pieces per
  message, only for people who added a server.
- Could have been: a password login (worse: Needpedia would hold their password), a new room
  (a core change; kept in assistants), the ssh program in the container (needs the server box
  rebuilt). The private keys are kept in the database like own AI keys are.

## LNP42b (19 Dec 2026): Servers set up from one line, with Yvonne's help

Tony, on the line to paste: "I don't understand how this works, the user does what?" Then:
"Please do, and they have AIs on Needpedia who can help them. Yvonne's KB should link to a
troubleshooting doc for this process in case it comes up too. We can also leave notes for users
to ask our AI for assistance if necessary. In fact if Yvonne can automate any of this process
that'd be even better."

- Your servers now shows one line to paste in a terminal on your OWN computer (on Windows,
  PowerShell): it signs in to the server once, the way they usually do, and adds Needpedia's key
  there. The old line (for someone already signed in to the server) is folded under it.
- Help at /AI/servers/help, open to everyone: what each message means and how to fix it. The
  servers page says to ask Yvonne or the BCB ("help me add my server").
- Yvonne and the BCB set servers up: [[add-server: name=; host=; login=; port=]] adds it and
  puts the one line in their answer; [[check-server: NAME]] checks it and puts the result there.
  They know the help page. Adds about 150 words-pieces to every Yvonne and BCB message for
  signed-in people.

## LNP42c (19 Dec 2026): Give Feedback beside See All

Tony: ""Give Feedback ^" can be moved from the bottom of the drop down for Yvonne, and moved to
the top left, in the same text line as the "See All" tiny text on the top right of Yvonne's drop
down."

- In the assistant button's drop-down, the chat's top line has Give Feedback on the left and See
  All on the right (See All moved into the chat's own frame; it opens the full page). The full
  page and the BCB keep Give Feedback above the box.

## LNP42d (19 Dec 2026): One tiny top line; Yvonne knows where she is

Tony: "I want 1 tiny text line with "Give Feedback ^" on the upper left, and "See All" on the
right." On Yvonne saying she can't see his account and "Lotte is the one who can actually act on
your account": "Does it not know we're on LNP either?"

- The drop-down's top is one tiny line: Give Feedback on the left; New Chat and See All on the
  right (New Chat no longer takes its own line).
- Yvonne gets a short "right now" note last, which wins over older saved instructions: she's on
  needpedia.org, the NP Light version (LNP); Lotte and Florence are her old names; who she's
  talking with and that they're signed in (she can change their settings and add their
  servers); she can't read their BCB's chats or receptionist (needpedia.org/BCB). About 80
  words-pieces per Yvonne message. The old wording itself is in her saved instructions on the
  AI Prompts page (/assistants/prompts): worth cleaning up there.

## LNP42e (19 Dec 2026): Support Needpedia; Copy boxes for Yvonne; no more jumping page

Tony: "we should also give users an option to subscribe for 1 or 5 dollars a month and I'll get
an alert so I can set that system up for them." "for now we'll have the link go to a placeholder
post thanking them for their interests, mentioning we have paypal and a 501c3 option, and to let
us know. Instead of giving them an email and hopin they use it, I wanna provide the email and a
box that let's them just notify us directly. That's something I'll wanna know about immediately
on my computer and via phone notification app. When their AI run out of credits subscribing to
Needpedia should be an option too." "Can we make Yvonne present the code in a copy-paste box. I'd
like all my AI to use the all people (and terminal skills post when necessary)." "The page
probably shouldn't move around every time I ask Yvonne something".

- /support (also /donate, /subscribe), linked in every page's footer: thanks; Subscribe ($1 or
  $5 a month, for people signed in); Donate (PayPal, or tax-deductible through the fiscal
  sponsor's 501(c)(3)), with the email Info@Needpedia.org and a box that notifies Tony directly
  (their email, PayPal / tax-deductible / help another way, a message). Each one is a phone
  alert of the new kind "support" (also on the Activity page). 3 an hour per person, 30 in all.
  Table assistants_support (migration 0021).
- Out of AI credits: the note also offers subscribing.
- Yvonne's answers are drawn like the BCB's: code in a box with Copy, headings, bold. Yvonne
  and the BCB are told the box rules (everyday words first; one item per box with a TERMINAL,
  BROWSER or REFERENCE ONLY label above; steps in order, one click each; values baked into
  boxes). About 90 words-pieces per Yvonne and BCB message. Yvonne knows about /support.
- In the drop-down, the chat scrolls only itself: its end marker has no id there (the browser
  jumped the whole page to it), and the chat script moves only the chat.
- New Chat on an empty chat hides Give Feedback and New Chat on purpose (nothing to rate yet).

**Open:** Tony wants support notes "immediately on my computer" too; today they reach the phone
app and the Activity page.

## LNP42f (19 Dec 2026): Readable code boxes for Yvonne; the donation links

Tony: "the copy paste boxes are black and the text is dark grey... Bad combo." The PayPal link
"is a link we'll be needing again, also it looks like paypal built something that accepts apple
pay, and debit or credit cards", and the fiscal sponsor's portal link.

- Yvonne's code boxes are light with dark text and a clear Copy button (the BCB's stay dark).
- /support shows both links: PayPal (cards, debit, Apple Pay) and the tax-deductible 501(c)(3)
  page. They live in DONATE_LINKS (src/core/adapters/offers.ts).
