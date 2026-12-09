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

## master_admin/answers/index

- The old code was not in this folder, so the page was rebuilt from the sibling admin pages
  (admin/users, admin/feedback) and the standard Rails admin list: columns Id, User, Question,
  Answer, Comment, Created at, with a Destroy form and 20 a page. The old page may have had a
  Show link and Edit/New buttons; those belong to the separate answers/show page, so they are
  left out here.
- The old page was a master admin page, so it needs the master_admin level (admin.master-open),
  like the Users list; the sibling admin/feedback list only needs admin.
- The data comes from the survey room through answersForAdmin and dropAnswer in
  src/rooms/survey/offers.tsx; the admin room never touches those tables.
- File: src/rooms/admin/offers.tsx (routes /answers, /answers/:id/destroy).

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
