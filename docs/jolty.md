# Jolty, the mascot account

Jolty is Needpedia's mascot: a lightning bolt that shows off what people get done. On the
original site (o.needpedia.org) Jolty was an account that showcased people's accomplishments.
Here (from LNP50) Jolty also posts on its own, once a day.

Tony (LNP50): "It should also be making automated posts about the stuff I did or have done. 1
post every day, something that hasn't been covered yet." and "Jolty should be able to post to
all the places I can now with these new tools."

Jolty is Needpedia's only bot. Tony (LNP50b): "Jolty is an account on Needpedia that is
automated. Needpedia's only bot."

## What it does

- Once a day, at the first look after 10 in the morning Portland time, Jolty takes the next
  thing it has not covered yet.
- The quick AI writes a short post about it in Jolty's voice: a title and at most about 400
  letters, using only the facts given, plain words, no hashtags or emojis. Tony (LNP50c):
  "Jolty's job is to be a cheerleader, showcasing and hyping up the accomplishments of people
  in our community."
- The post leads with what is new and what it lets the people reading do (LNP51). Tony, on a
  post that fawned over him: "This looks sycophantic too, we need to tune it so when I do stuff
  it just focusses on the new feature and what it can do for the people reading the post."
- Who gets named (LNP51): other people are credited by name once, briefly ("Made by NAME" with
  a link when the words leave them out). Master admins are not named for now: Tony, "To be
  clear I want it naming other other people, we're just at a stage where I'm doing everything
  and it's probably best it not do that with me." To name them again, set NAME_MASTER_ADMINS
  in src/rooms/posts/jolty.tsx to true.
- The person it credits is named with a link to their Wall (Tony: "people won't know who
  "Tony" is, so Jolty needs to link to accounts"); a post about someone's post links to it. On
  other platforms the name shows without the link; the link back to Jolty's post is there.
- The post goes on Jolty's Wall as a Social media post (no picture of its own: Jolty's picture
  already shows beside it; Tony: "Each post doesn't need to have a copy of its profile pic
  too"), and then to every
  place Also post to has (docs/post-form.md): Mastodon and Bluesky right away, Facebook (the
  Page and the group) and LinkedIn when the night program runs (docs/night-program.md).
- The day Jolty first arrives it posts nothing by itself (the first post is the one pressed
  with Post one now); the daily posts start the next day.
- Every post ends with "-Jolty". Tony: "Like it's signed by Jolty but just says "-Jolty"."
- Each thing is covered once. A post Jolty is about to cover that was deleted or made private
  since is skipped.

## What Jolty covers, in this order

1. Things typed on the Jolty page (Add something to cover), oldest first.
2. Then, at random:
   - each build session of this site: LNP1 to LNP50 in src/rooms/posts/jolty-built.ts, and every
     newer one from the NP Light commits on GitHub (read every 6 hours; a commit "LNP51: ..."
     is one item, cheering on the master admin with the most posts here). Tony: "Might be handy
     if Jolty could see our github too so it can see when there's new updates." and
   - the master admins' own public posts here (not layers, not ones with "test" in the title,
     not very short ones). A post on the old site is not covered unless someone adds it.

3. When nothing new is left: a Nexus article. Tony (LNP50b): "If Jolty doesn't have anything new
   to cover it should draw from an article in the nexus and write a post about something
   Needpedia could be used to do. Then as I add articles the range of what Jolty writes about
   will grow." Jolty reads the list at nexus.needpedia.org/articles/jolty-list.txt, takes an
   article it has not used yet (else the one used longest ago), and writes about one thing
   Needpedia could be used to do, said as a possibility.

The article list is made every hour on the computer the Nexus runs on, by a line in that
computer's scheduled jobs (crontab), so new articles join by themselves:

    17 * * * * cd ~/Needpedia_Nexus && find articles -type f -name '*.htm*' -not -path '*/could-be/*' | sort > articles/jolty-list.txt

The could-be folder (stories of what could happen) is left out. When the Nexus moves to a
server, this line moves with it.

## Messages to Jolty,

Tony (LNP50b): "Can we make it so when users send Jolty a message it responds?" Anyone can press
Message on Jolty's Wall. Jolty answers each message with the quick AI, in its own voice, reading
the last 12 messages of the conversation. It also knows its own last 10 posts and the names of
the Nexus articles on its list, and a short set of facts about Needpedia (JOLTY_FACTS: what it
is, Info@Needpedia.org for anyone, including reaching Tony, VC@Needpedia.org for volunteers,
support, the old site, the code). Tony (LNP51), when Jolty said it had no contact for him: "It
could have mentioned info@needpedia.org". The facts come from Yvonne's core facts
(src/rooms/assistants/migrations/0025-fact-sheet.sql): change both together. Comment replies
get the same facts. It sends people to Yvonne (the AI helper button at the top of the page,
drawn as a waiter holding a covered tray) for help
using the site and changes nothing itself. At most 20 answers a person a day; the 21st message
gets "I've talked a lot today! Let's pick this up tomorrow.", once a day (LNP51; it had come
after every message). Jolty's answers go through the site's word filter, as its comment replies
do (LNP51).

## Comments, friends and the message page (LNP50d)

Tony: "Jolty should respond to comments on its posts too. Even if that's only on Needpedia.
Bonus points if it can do other platforms. Jolty should also automatically be everyone's friend
by default so they'll see its posts. (with the option to unfriend Jolty if they want)."

- A comment on a Jolty post here gets a short reply from Jolty under that comment, and the
  person is told. Comments held by a group's mod aid wait. Messages and comment replies share
  the 20 answers a person a day. Replies on Mastodon, Bluesky, Facebook and LinkedIn are not
  answered: Jolty posts there through Tony's own accounts.
- Jolty befriends everyone once (each hour, and right after someone signs up), so its posts
  show in their feeds. posts_jolty_friends keeps who it befriended; someone who presses
  Unfriend is never befriended again.
- "-Jolty" at the bottom of a post links to Jolty's Wall (on other platforms it is plain text).
- The message page: Enter sends and Shift with Enter starts a new line (on a phone Enter is a
  new line), as in Yvonne's chat. An open conversation asks every 4 seconds, while the page is
  in view, how many messages there are (a tiny request), and shows new ones by itself
  (src/browser/chat-live.ts, GET /messages/c/ID/count). Tony: "I had to refresh the page to see
  Jolty's IM response in messages."
- Post one now shows "One moment: Jolty is writing (about 10 seconds)..." on its button
  (src/browser/busy-form.ts, any form with data-busy).

## The Jolty page: /posts/jolty (master admin only)

- Switch Jolty off / on (no daily posts while off).
- Post one now: posts the next thing right away and opens the new post.
- Add something to cover: it goes first in line.
- Next up: the next 15, each with Skip.
- Posted lately: the last 10 Jolty posts.
- Jolty's picture: upload a JPEG or PNG (5 MB at most; Bluesky leaves out pictures over 1 MB,
  so keep it under that).

The picture can also be sent from a terminal with the night program's key (the nightkey line in
the server's social-keys file):

    curl -s -H "x-night-key: KEY" -F "picture=@Jolty.png" SITE/posts/jolty/picture

It answers {"ok":true,"why":""} when the picture is set.

## The account

The old site's Jolty ("Jolty (Needpedia's Official Mascot Account)", brought here by the
bridge) is folded into Jolty once (LNP50e): its posts and comments become Jolty's, its old-site
ID moves to Jolty (so the bridge brings any more of its posts to Jolty), and that account is
marked deleted, so People search shows one Jolty. Tony, on finding both: "could be a lot
better".

From LNP51, for everyone: Edit and Delete on a comment shown in a list (a Wall, the feed, Have,
Want) come back to that list at the same post, as adding a comment already did; on a post's own
page they stay on it.

Also from LNP50e, for everyone: someone else's Wall says "NAME's Posts" and "Post on NAME's Wall"
(it said "Your Posts" on every Wall); a picture in a conversation opens that person's Wall;
People search shows each person's picture and leaves out deleted accounts.

On a new copy of the site, Jolty's account is made when the master admin first opens
/posts/jolty (or presses Post one now); until then it answers, replies to and befriends nobody.

Jolty is an account with no sign-in. If a person named Jolty is already here (the bridge brings
the old site's Jolty when it posted publicly there), that account is used, so Jolty's old posts
and new posts are on one Wall. The account's ID is kept in posts_jolty_state (name person).

## For whoever builds next

- New build sessions reach Jolty by themselves from GitHub (their commit's first words, after
  "LNP51: ", should say plainly what was built). jolty-built.ts stays as it is.
- Code: src/rooms/posts/jolty.tsx (the daily job, the page, the picture), the maker in
  src/rooms/posts/offers.tsx (mountJolty: a Social media post made the post form's way, then
  Also post to every place), setPersonPicture and personPictureFile in
  src/rooms/accounts/offers.tsx, the tables in src/rooms/posts/migrations/0015-jolty.sql.
- Journey: journeys/jolty.test.ts.
- Messages: src/rooms/posts/jolty.tsx (answer), lastMessages and sendAs in
  src/rooms/messages/offers.tsx. Small tests: src/rooms/posts/jolty.test.ts.
- Speed: nothing changes for people reading pages; sending a message to Jolty is not slower
  (Jolty answers after the page has answered, a few seconds later).
- Cost: one quick AI call a day for the post, and one per message to Jolty,
  each a fraction of a cent. The facts sent with each answer (LNP51) add about 200 words to it,
  well under a tenth of a cent more per answer; no page is slower.
