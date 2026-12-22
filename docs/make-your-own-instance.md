# Make your own Needpedia copy

Needpedia is a wiki where people map Subjects, the Problems under them and the Ideas that fix
them. NP Light (this code, running at needpedia.org; the old site is o.needpedia.org) is a light copy of the old needpedia.org, being
rebuilt page by page so that anyone, and their AI, can build their own copy in any programming
language. This page is where to start.

## The rules every copy keeps

- A wiki post has the same post number on every copy, whatever its kind (Subject, Problem,
  Idea...). Post 123 on one copy is post 123 on all of them. See post-numbers.md.
- Copies look and work like needpedia.org first. Improvements come after, and each copy is free
  to make them.
- Copies don't each back up all of every other copy's data; the network shares that work out.

## Before you connect it to others

Read the Muster Plan, how the network is meant to govern itself with nobody on top:
https://needpedia.org/posts/l14 . Then np-federation-protocol.md, Connecting and parting: a new
copy shares posts with other Needpedia copies only after its captain (master admin) and one of
theirs connect them on the Servers page (/network) and the other captains had a week to veto.

## The map: what to build

- Every page of needpedia.org, how far NP Light has got with each, and an example of each page
  on needpedia.org and on NP Light:
  https://nexus.needpedia.org/public/np-rebuild/all-pages.html
- Every kind of post, with an example post of each:
  https://nexus.needpedia.org/public/np-rebuild/post-types.html
- What NP Light has and what isn't the same yet:
  https://nexus.needpedia.org/public/np-rebuild/nplight-features.html
- The Admin and Master Admin areas aren't public, so these are made-up examples built from the
  old site's code (same menus, columns and form fields, sample data):
  https://nexus.needpedia.org/public/np-rebuild/examples/admin.html
  https://nexus.needpedia.org/public/np-rebuild/examples/master-admin.html

## How each part must behave

- post-text.md: what post text may contain and how it is cleaned.
- post-form.md: the new and edit post form, its fields and the name search.
- post-numbers.md: how posts get the number in their address, and the plan for a network.

More of these are added as each page is rebuilt.

## The code to copy from

- needpedia.org's own code (Ruby on Rails): https://github.com/Queuevius/Needpedia
  Pages are in app/views, addresses in config/routes.rb, the database layout in db/schema.rb,
  the admin areas in app/dashboards.
- NP Light (TypeScript): this repository. rooms.json lists every area of the code. Each room in
  src/rooms is one area (posts, groups, messages...), and reaches the others only through their
  offers files, so a contributor can work on one room without touching the rest.
- To fill a new copy with needpedia.org's public posts, tools/import-old.ts reads the old
  database and keeps every post number.

## Automating it

docs/automate-your-rebuild.md shows how to have an AI coding helper copy the pages for you, one
at a time with a look after each or many overnight, and how to look over what it made. Its page
list, docs/rebuild/pages.md, says which needpedia.org pages are done here and which test proves
each one.

## How posts reach other copies

Copies talk ActivityPub, the language of Mastodon and the rest of the fediverse, so a copy
written in any language can join.

- Each person is an account, @name@your.address (WebFinger, then a Person with an inbox and an
  outbox). The name is small letters, digits and _, made once from their name and kept.
- Public posts go to the person's followers as they happen: Create when new, Update when
  changed, Delete when deleted or no longer public. Wiki posts are a Page with a name (the
  title); Wall, Have and Want posts are a Note. A post's ID is its address, /posts/NUMBER, and
  asking that address for application/activity+json gives the post.
- One Group account named after the copy's address (@your.address@your.address) passes every
  public post on to its followers with an Announce. Follow it to get a whole copy at once.
- A site that can't do this itself can be shown by a bridge with its own Group account, as
  needpedia.org does for the old site (@o.needpedia.org@needpedia.org).
