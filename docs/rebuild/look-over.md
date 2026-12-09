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
