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

## dashboards/connection

- Chose to put the admin Connections list, Show, New, Edit and Destroy in the admin room
  (src/rooms/admin/offers.tsx), as the old Administrate dashboard did. The old site's
  connections table had no id of its own, so a connection is named by its pair of person ids
  joined with a dash; the list shows the first eight letters of each id, as the other admin
  pages do. Could have given each connection a made-up id, but the pair is what the old table
  keys on.
- The data lives in the messages room (messages_friends). Added connectionsForAdmin,
  connectionForAdmin, addConnection, setConnectionFriend and dropConnection to
  src/rooms/messages/offers.tsx and called them from the admin room.
- The old address /admin/connections is the same as this copy's address, so no swap was added
  to src/old-addresses.ts (a swap to itself loops).
- File: src/rooms/admin/offers.tsx, src/rooms/messages/offers.tsx.
