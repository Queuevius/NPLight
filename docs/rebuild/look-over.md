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
