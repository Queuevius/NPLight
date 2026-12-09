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
