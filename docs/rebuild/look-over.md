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
