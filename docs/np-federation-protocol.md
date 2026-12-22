# The NP federation protocol

How Needpedia copies (instances) share posts, comments and people, so Needpedia can't be shut
down by losing any one server. Anyone can run a copy; copies that are connected show each
other's content and keep their people in touch.

Tony, 21 Dec 2026: "this is a really core component of our new NPfederation protocol."

Tony (LNP51): "This will be a completely decentralized movement."

## In short

- Every post has one home: the copy it was made on. It is edited only there. Other copies keep
  a copy of it that follows every change, and show a link back to the original.
- Every comment lives on the copy it was made on, and is shown on every copy that keeps its
  post, under the comment it answers.
- Changes cross within seconds. Needpedia copies tell each other the moment something is saved;
  the original needpedia.org site (now o.needpedia.org), which can't do that itself, is
  connected by a small program on its own server that does it for it.
- Nothing bounces back and forth: each copy marks what came from elsewhere and never sends it
  back.
- People are matched across copies by a lasting ID (their uuid), so the same person shows as
  themselves everywhere they have an account.

## Who decides: the Muster Plan

Anyone building or running a copy should read the Muster Plan, Needpedia's proposed way for the
network to govern itself with nobody on top: https://needpedia.org/posts/l14

Until it is running, Tony is the temporary "benevolent dictator", and each server's captains
(its master admins, "server captains, or capts for short") decide together who is connected.
How that works, and what is built, is under Connecting and parting below.

## The two ways copies connect

### 1. Needpedia copies with each other: ActivityPub

Copies talk ActivityPub, the language of Mastodon and the rest of the fediverse, so a copy
written in any programming language can join, and Mastodon users can follow Needpedia people.

- Each person is an account, @name@copy.address, found by WebFinger.
- A public post goes out the moment it is saved: Create when new, Update when changed, Delete
  when deleted or no longer public. Wiki posts are a Page (with the title as its name); Wall,
  Have and Want posts are a Note. A post's ID is its address, /posts/NUMBER.
- One Group account named after each copy (@copy.address@copy.address) passes on every public
  post there. Following it gets a whole copy at once.
- Replies other servers send to a post become comments on it. Likes and boosts are counted.
- NodeInfo says the server is Needpedia; the shared vocabulary is at /ns.
- Details: docs/make-your-own-instance.md. Code: src/core/federation/offers.ts.

### 2. Sites that can't speak ActivityPub: a bridge

The original needpedia.org site (Ruby on Rails, now at o.needpedia.org) is connected by programs
on its own server that read and write its database, and by addresses on NP Light that only they
can use (each request carries the bridge's key). On NP Light the old site is shown by a Group
account, @o.needpedia.org@needpedia.org.

- Old site to NP Light: np-old-bridge sends the old site's new and changed public posts and
  comments (POST /bridge/old-site). NP Light shows them with "See on Needpedia Original" in
  place of Edit.
- NP Light to the old site: np-old-bridge-back asks for NP Light's wiki posts (GET
  /bridge/own-wiki) and for comments made on NP Light on posts the old site keeps (GET
  /bridge/own-comments), and keeps them on the old site, wiki posts with editing turned off.
- Within seconds (LNP53b): np-old-bridge-live, always running, holds a line open to NP Light
  (GET /bridge/wait), which answers the moment a post or comment is saved there, and checks the
  old site's database every 2 seconds. Either way it runs the right program at once. Tested:
  under a second on one machine; expect about 1 to 3 seconds between the real servers.
- Backup: both programs also run once a minute, so anything a dropped line missed still crosses
  within a minute.
- Details and the full programs: docs/old-site-bridge.md.

## The rules every copy keeps

1. One home per post. A post is changed only on its home copy; other copies follow it. (As
   Ibis, a federated wiki, does.)
2. One home per comment: the copy it was made on. Edits and deletes follow it everywhere.
3. Nothing loops. Each copy marks what came from elsewhere (for comments on NP Light,
   posts_comments.from_far; on the old site, the np_bridge_comments table) and sends only what
   was made on it.
4. Post numbers. Digits only (48) is a network number: the same post has it on every copy. A
   letter and digits (l12) is a post a copy made on its own; each copy needs its own letter.
   Details: docs/post-numbers.md.
5. People. A writer shows on another copy under their own account there when both know their
   uuid, otherwise under a stand-in account that can't sign in.
6. Private and group content stays home. Private posts, group spaces, messages, emails and
   passwords never cross.

## Connecting and parting (LNP54)

The Servers page (/network) lists the servers a copy is connected with. Everyone can read the
list; the controls are for captains. Two Needpedia copies share posts only when their captains
connected them: a follow, post, like or reply from a copy that isn't connected is not taken,
and none is sent to it.

Tony's words (21 Dec 2026), and what each became:

- Joining. "it only takes 1 master_admin in it to link someone else in but a notification goes
  out to all the other master_admins"; "if more than half veto in the first week, the new one
  can't join." One captain asks, one captain of the other server says yes, and then every other
  captain on every server has 7 days. A veto needs a reason, and all the captains see it. The new
  server is connected when the week ends, or at once when every captain has said it's fine.
- Parting. "a message goes out to to all the other master_admins asking them which way they want
  to part. They should get time to decide, and if they do nothing they just stay connected to
  the larger network." They get 7 days. Each server goes the way more than half of its captains
  chose. The parting server's own other captains can call it off the same way. With only two
  servers there is nothing to choose, so it happens at once unless the parting server has other
  captains to ask.
- "when servers part they should get copies of everything they currently have": nothing is
  deleted on either side. Deletes sent by a server after it parted are not followed, so no
  server can empty another one by leaving first.
- Removing a server ("a similar system should exist"): one captain asks and says why. It happens
  only when more than half of the captains outside that server agree; doing nothing keeps it.
- Cutting off at once: any captain can, for their own copy only. That server's posts are hidden
  in the feeds there too. Reconnect undoes it.
- Social media (Mastodon and the rest): "Each master_admin can shut off fediverse access or
  whatever, that's just social media stuff to me." One switch for all of it, and a cut-off for
  a single server.
- The old site has its own switch. While it is off its programs are told so and keep their
  place, so everything missed crosses when it is on again.

How the copies agree: one copy keeps each count (the one already in a network when a server
joins, otherwise the one that asked). Captains' answers go to it, and it sends every server the
whole ask each time something changes. Notes are ActivityPub Offers holding a Note of JSON,
signed by each site's own Group account; the kinds are link?, link-yes, link-no, ask, capts and
answer. One that can't be delivered is tried again for 14 days. Code: src/rooms/network (count.ts
has the counting rules); the check on every message is ServerRules in
src/core/federation/offers.ts.

What connected copies share today: every public post, both ways, kept in the site's own feed
and shown under Newest from connected servers, from the newest 20 on. They don't show among the
other copy's own wiki pages yet: that needs the network numbering below.

Known limits: each copy trusts how many captains another says it has, and trusts the copy that
keeps a count (it never lets anyone else answer for its own captains). Two networks can't join
as a whole: servers join one at a time. A copy that hides that it is Needpedia is treated as
social media. A public post's page can still be read by anyone, as any web page can.

## Not built yet

- Network numbering. Tony, 5 Dec 2026: "I want the post number to reflect the actual number of
  posts in the network. If an NP instance creates its own posts and joins a network, their posts
  can have a letter in it or something so the post numbers don't conflict. All connected servers
  know how many posts there are, when new one gets created the others get an update." Plan:
  docs/post-numbers.md.
- Random people balloted to decide, in place of captains only: the Muster Plan (above).
- Notices on the old site for comments made on NP Light (the other way works since LNP54).
- A comment hidden by the old site's admins stays on NP Light (each comment is changed only
  where it was made).
