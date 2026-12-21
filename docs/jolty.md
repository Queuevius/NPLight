# Jolty, the mascot account

Jolty is Needpedia's mascot: a lightning bolt that shows off what people get done. On the
original site (o.needpedia.org) Jolty was an account that showcased people's accomplishments.
Here (from LNP50) Jolty also posts on its own, once a day.

Tony (LNP50): "It should also be making automated posts about the stuff I did or have done. 1
post every day, something that hasn't been covered yet." and "Jolty should be able to post to
all the places I can now with these new tools."

## What it does

- Once a day, at the first look after 10 in the morning Portland time, Jolty takes the next
  thing it has not covered yet.
- The quick AI writes a short post about it in Jolty's voice: a title and at most about 400
  letters, using only the facts given, plain words, no hashtags or emojis.
- The post goes on Jolty's Wall as a Social media post, with Jolty's picture, and then to every
  place Also post to has (docs/post-form.md): Mastodon and Bluesky right away, Facebook (the
  Page and the group) and LinkedIn when the night program runs (docs/night-program.md).
- The day Jolty first arrives it posts nothing by itself (the first post is the one pressed
  with Post one now); the daily posts start the next day.
- Each thing is covered once. A post Jolty is about to cover that was deleted or made private
  since is skipped.

## What Jolty covers, in this order

1. Things typed on the Jolty page (Add something to cover), oldest first.
2. Then, at random:
   - each build session of this site (src/rooms/posts/jolty-built.ts, one item a session, from
     the commit history), and
   - the master admins' own public posts here (not layers, not ones with "test" in the title,
     not very short ones). A post on the old site is not covered unless someone adds it.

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

Jolty is an account with no sign-in. If a person named Jolty is already here (the bridge brings
the old site's Jolty when it posted publicly there), that account is used, so Jolty's old posts
and new posts are on one Wall. The account's ID is kept in posts_jolty_state (name person).

## For whoever builds next

- Each build session adds its own item to src/rooms/posts/jolty-built.ts (key, day, words: what
  was built, in plain words), so Jolty can cover it.
- Code: src/rooms/posts/jolty.tsx (the daily job, the page, the picture), the maker in
  src/rooms/posts/offers.tsx (mountJolty: a Social media post made the post form's way, then
  Also post to every place), setPersonPicture and personPictureFile in
  src/rooms/accounts/offers.tsx, the tables in src/rooms/posts/migrations/0015-jolty.sql.
- Journey: journeys/jolty.test.ts.
- Speed: nothing changes for people reading pages. Once a day the quick AI writes one short post
  (a few seconds, a fraction of a cent).
