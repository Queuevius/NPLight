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

## admin/blocked_ips/new

- Chose to keep the blocked IPs in the accounts room (table accounts_blocked_ips, with
  blockedIps, blockedIpById, addBlockedIp and dropBlockedIp in src/rooms/accounts/offers.tsx),
  because the old site tied a blocked IP to failed sign-in tries and the accounts room owns
  sign-in. The admin room calls those functions. Could have kept the table in the admin room
  instead (admin_blocked_ips), but the data is about sign-in, not about admin pages.
- The old page is Administrate's New Blocked Ip: a Back button and one Ip box. The old model
  refused a blank or repeated address; the same words are used here. The old controller's
  unblock action belongs to the index and show pages, which are still to do, so it is not here.
- The old site also cleared failed sign-in tries from a blocked address; this copy keeps no
  such list, so nothing is cleared.
- File: src/rooms/admin/offers.tsx (routes), src/rooms/accounts/offers.tsx (data),
  src/rooms/accounts/migrations/0010-blocked-ips.sql (table).
