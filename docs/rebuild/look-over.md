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
  terms, and the page reads it through new blockedIpById and removeBlockedIp functions in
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

## master_admin/feedbacks/index

- The old page is the Administrate index for Feedback records: every saved User Survey, 20 a
  page, with a Destroy on each row. Here a Feedback is a survey_feedbacks row, so the page
  reads it through new feedbacks, feedbackById and removeFeedback functions in
  src/rooms/survey/offers.tsx (the room that owns the table) and shows the person who saved it.
- The old dashboard's exact columns were not in this repo (the old Ruby files are not here), so
  the fields follow the Administrate default for a Feedback: Id, User, Created at, Updated at.
  A person may want to check the old dashboard for extra columns (the old site's Feedback also
  had a survey_id, which this copy's survey_feedbacks does not keep).
- The old site's Destroy deletes the record and returns to the list; here it does the same and
  the answers go with it (survey_answers cascades). The old address /master_admin/feedbacks is
  answered by a new line in src/old-addresses.ts, and the copy's own address is /admin/feedbacks
  (admin pages live under /admin/SECTION). The show page's old address
  /master_admin/feedbacks/:id is answered too, through oldSiteId("feedback", number).
- File: src/rooms/admin/offers.tsx.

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
