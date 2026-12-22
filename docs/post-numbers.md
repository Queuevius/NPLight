# Post numbers

Every post is opened by its number, as on needpedia.org: /posts/48.

Tony, 5 Dec 2026: "To be clear, I want the post number to be identical for all instances, for
any given wiki post, even if it's a subject or problem post."

Tony, 5 Dec 2026: "I want the post number to reflect the actual number of posts in the network.
If an NP instance creates its own posts and joins a network, their posts can have a letter in it
or something so the post numbers don't conflict. All connected servers know how many posts there
are, when new one gets created the others get an update. If 2 get made at the same time,
something should notice that and quickly update the number on one of them. Or we make a system
where someone makes a post, and before the number is assigned the system checks with other
connected instances before deciding the post gets to have this number."

## What is built (NP45)

- Two kinds of number. Digits only (48) is a network number: the same post has it on every
  copy. A mark and digits (l12) is a post a copy made while it was not joined to a network.
- The numbers from needpedia.org are the first network numbers. tools/import-old.ts keeps them.
- A copy on its own gives its new posts its mark and a count: l1, l2, l3... The mark is the one
  row in the posts_numbering table (LNP: l). The count never repeats, even after a post is
  deleted.
- Every link and every redirect uses the number. The long ID (26 letters and digits) still
  opens the post, and sends the reader on to the number's address.
- Inside the database, posts still point at each other by long ID. Only addresses use numbers,
  so a post can get a new number later without breaking anything that points at it.
- Anything that takes a post in its address (the post pages, ratings, Track Post, the Search
  page's Data Tree box) takes the number or the long ID.

## Not built yet: joining a network

Planned, from Tony's words above. Copies don't send posts to each other yet.

1. Copies in a network keep one shared count of posts.
2. Before a new post gets a network number, its copy asks the copies it is connected to for the
   next number, and they agree before the number is given. Two posts made at the same moment
   can't get the same number.
3. If a copy can't reach the network, its post gets the copy's mark (l12) and a network number
   when it is back in touch. The marked address keeps working and sends readers on to the new
   number.
4. A copy that joins a network with posts of its own: its marked posts get network numbers the
   same way.
5. Each copy's mark must be unique in a network. The network gives it one when the copy joins.

## What to expect when instances connect and part (LNP52)

Tony (LNP51): "I thought we were done federating but it's super important that we get it
working right, now while there's no one else to make it more confusing or difficult. We have to
anticipate problems that will come up and the existing fediverse can only tell us so much."

Tony (LNP51): "Part of quality inspection will be making sure users and content stay connected
accross federated NP instances. At some point I'll clone LNP and test if federating only happens
with NP instances that are connected via master_admin controls. Once one server disconnects from
another it's gonna create the question of who the other master_admins want to part with, each
one will need a notice and a choice. This will be a completely decentralized movement."

What we expect, and what is done about each (the old site and NP Light: old-site-bridge.md):

1. Two copies drifting apart: a wiki post has one home instance and is edited only there (as
   Ibis, a federated wiki, does). Done for NP Light and the old site in LNP52.
2. Copies instead of federation: a post copied by an import, not sent by its home, gets the
   wrong owner or home. Imports keep the old numbers and uuids; posts come only from their home.
3. People on one instance only: a writer shows on the other instance under their own account
   when both know their uuid, otherwise a stand-in with no sign-in.
4. Numbers: plain numbers are the network's; a letter and digits (l2) belong to one copy until
   the network numbering above is built. Each copy needs its own letter.
5. Parting: when a master admin disconnects a server, every master admin on the other side gets
   a notice and a choice for that server's posts kept with them (keep a copy that no longer
   changes, take it over, or take it down), and people get a notice like Mastodon's when an
   admin cuts off a server (who they lose contact with). LNP54 built the asking and the choice
   (np-federation-protocol.md, Connecting and parting): every copy keeps what it has. Taking
   posts over and telling everyone else aren't built.

Questions still open: whether marked posts keep their mark forever or always get a network
number, and how needpedia.org itself joins (it gives its own numbers today).
