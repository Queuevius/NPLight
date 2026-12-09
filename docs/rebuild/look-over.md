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

## dashboards/post_version

- The old dashboard's fields map onto the versions room's data: id, content (the version's
  words), modification_date (when it was saved), post, user (who saved it), restored_by_id
  (the version it was restored from), created_at and updated_at (all the save time). The old
  "active" column is not stored here, so it shows whether the version is the newest one.
- The old Destroy removes the version and then shows the post's newest version left, or deletes
  the post when none is left; that is the same dropVersion the Flags and Deletion Requests pages
  already use. Chose to reuse it rather than write a second one.
- The old New/Edit form's "flags" field is a list of flags on the version, which this copy shows
  on the Show page instead of editing; the form keeps Active, Content, Post and User.
- The list is 20 a page, newest first, as the old admin lists are.
- File: src/rooms/admin/offers.tsx (pages), src/rooms/versions/offers.tsx (allVersions,
  editVersion).
