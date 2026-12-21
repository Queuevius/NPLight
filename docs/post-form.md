# The new and edit post form

The form at /posts/new and /posts/ID/edit, a copy of needpedia.org's posts/_form. Any copy of
Needpedia, in any language, should accept the same fields and behave the same way.

## Fields sent

- title: the post's title.
- type: subject, problem, idea, quick, layer, have, want, social or geomaxing (only on a new
  post).
- lat, long: a new Geomaxing post's place, picked by pressing the map (numbers, as Leaflet
  gives them). Needed for Geomaxing; ignored for every other kind.
- subject_id, problem_id: the post a new Problem or Idea goes under.
- body: the post text as HTML, cleaned on save (see post-text.md).
- pictures: picture files, JPEG or PNG.
- tags, resource_tags: words separated by commas.
- private, curated: "yes" when ticked. Saved for Subjects, Problems and Ideas.
- see, editors: names separated by commas: who can see a private Subject, who can edit a
  curated one. A list left off the form stays as it was.

## What the page does

- "This post is about:" shows only the rows each kind needs: Problem and Subject pickers for an
  Idea, the Subject picker for a Problem, Resources for Ideas and Quick Shares.
- When editing, Resources shows for every kind but Problems.
- The Subject and Problem pickers open to a search box and wait for 2 letters.
- Add User asks GET /posts/people-names?term=LETTERS for names that start with the letters
  (2 at least, signed-in people only). It answers a list like [{"name": "ada"}], 20 at most.
- On a new post the writer starts on both people lists.
- The editor toolbar: bold, italic, underline, link, strikethrough, font size, lists,
  paragraph (align, outdent, indent), undo, redo. When editing it adds the N, ? and D token
  buttons and Picture, which sends the picture to POST /posts/ID/text-picture.

## Have and Want posts

- A new Have or Want post comes from /posts/new?type=have (or want): no "This post is about:",
  no private or curated ticks, no Resources, when new or when editing. Only the writer edits.
- The post opens on the older post page: Back goes to the search set to that kind; no Ideas,
  no Layers.
- GET /posts/have and /posts/want list one person's posts of that kind, newest first, 10 a page
  (?page=N). ?uuid=PERSON-ID shows that person's; without it, the signed-in person's own, with
  Add New Post. Each post shows as the old post list does, with a comment box.
- A comment or delete sent from those pages carries back=/posts/have (or want, with its
  ?uuid= and ?page=) and returns there; nothing else is accepted as back.

## Social media posts, the Wall and the Feed

- A new Social media post comes from Add New Post on a Wall: /posts/new?type=social, plus
  &uuid=PERSON-ID on someone else's Wall. No "This post is about:", no private or curated ticks;
  Resources stay. Only the writer edits. Saving (or editing) returns to the Wall at #post-ID.
- A post put on someone else's Wall is kept with posted_to (migration 0009) and shows on both
  Walls; that person gets "NAME created the Post on your wall. TITLE".
- GET /posts/wall (?uuid=PERSON-ID for someone else's): the Feed, Fediverse and Wall tabs, the
  profile sidebar, a search box (?q= searches title, text and #tags, and as on the old site it
  always searches the signed-in person's own Wall), Your Posts 20 a page (every kind but Ideas
  and Layers), then Liked, Shared, Commented and Flagged Posts. Flagged always stays empty, as
  on the old site (it looked for flags on flags).
- GET /posts/feed: Friends Feed lists every public post but Ideas and Layers, newest first, 10
  a page; its search box opens the Wall. ?tab=fediverse shows the first five posts from people
  followed on other servers, Follow New User and View All Fediverse Posts.
- GET /posts/by/NAME opens that person's Wall; the name in the top bar opens the Feed.
- Comments and deletes sent from the Wall or Feed carry back= and return there.

## Geomaxing posts and the maps

- "This post is about:" offers Geomaxing last, as on the old site. Picking it shows a map 400
  high (Leaflet 1.7.1, OpenStreetMap pictures) centered on Georgia, USA; pressing it puts the
  one pin there and fills lat and long. No Subject or Problem pickers, no private or curated
  ticks, no Resources, when new or when editing. The place cannot be changed by editing, as
  on the old site. With no place picked the form comes back with "Latitude cant be blank.
  Longitude cant be blank, please select a location on map for GeoMaxing post".
- The place is kept in lat and long on the post (migration 0010).
- The post opens on the older post page: Back goes to the search set to Geomaxing, Edit as for
  any public post, a Map button, Layers; no Ideas.
- GET /posts/ID/map: a map 600 high with a pin for every Geomaxing post the visitor may see,
  centered on this post (zoom 5) with its pin open. Pressing a pin shows the title (20 letters
  at most) and the words (40 at most, "Body missing" when none), linked to the post.
- GET /posts/geo_maxing_posts: the same map of the whole world (zoom 1), from the map picture
  in the top bar, signed in or not.
- Search: Geomaxing is a Post Type choice, and All Wiki Posts includes Geomaxing posts.
- Where the map library and pictures come from is in the adapters (MAPS).

## Also post to (social media)

- On a new post (not a Layer), whoever may (posts.share-out: the master admin, for now) sees
  Also post to: a tick for each place in the server's social-keys file. Field: also_to, sent
  once a tick. Unknown platforms (and X) are ignored.
- Mastodon and Bluesky are posted from the server right after the page answers. Facebook,
  Instagram and LinkedIn are kept as waiting, for a night program on the owner's computer.
- A post that fits a platform goes whole, then a blank line and the link to the post. Too long:
  on Mastodon and Bluesky a thread of up to 4, marked (1/3), the link in the first; elsewhere a
  short version the quick AI writes (or the text cut to fit when there is no AI).
- Pictures (LNP49): the post's own pictures (not the ones in its text), the first 4, go with
  the first piece. Bluesky takes pictures up to 1 MB; bigger ones are left out and the page
  says so after the link ("1 picture was too big for Bluesky"). The picture box on the form
  shrinks pictures over about 1 MB in the browser before sending (at most 2048 across, JPEG).
- Private posts never go out. The post's page shows its writer "Also posted to:" with each
  place: a link once sent, "waiting for tonight", or why it did not go.
- social-keys, one place a line: "mastodon SERVER TOKEN", "bluesky HANDLE APP-PASSWORD",
  "night facebook" (also instagram, linkedin). Lines starting with # are skipped.
- The night program (LNP48) posts the waiting ones in the owner's own browser. Its key is a
  social-keys line "nightkey KEY" (20 letters or more; no line means no night program).
  - GET /posts/night/waiting with header x-night-key: the waiting copies, oldest first (30 at
    most): id, platform, pieces, post (its number), title, made, pictures (addresses such as
    /posts/night/picture/ID, up to 4). A post made private or deleted since is marked failed
    and left out.
  - GET /posts/night/picture/ID with header x-night-key: that picture's file.
  - POST /posts/night/done with header x-night-key and JSON {id, ok, note, link}: marks it
    sent or failed; answers {ok: false, why: "not waiting"} when it was already done.
