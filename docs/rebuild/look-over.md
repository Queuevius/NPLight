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
