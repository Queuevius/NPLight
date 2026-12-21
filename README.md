# NP Light

NP Light is a light, fast copy of Needpedia (needpedia.org), the wiki for ideas: people post
Subjects, the Problems in them and Ideas for those Problems, and work on them together.
It runs at https://needpedia.org (since 14 Dec 2026). The old Needpedia (Rails) is now at
https://o.needpedia.org. Old links keep working: www.needpedia.org and l.needpedia.org open the
same page on needpedia.org.

## Every page and every post type, at a glance

- The roadmap sheet, with an example of every page and post type on both sites:
  https://nexus.needpedia.org/public/np-rebuild/roadmap.html
- The same list in this repo, one line per page: docs/rebuild/pages.md
- What NP Light has, and what is not the same as needpedia.org yet:
  https://nexus.needpedia.org/public/np-rebuild/nplight-features.html

## Make your own copy

docs/automate-your-rebuild.md explains how this copy was built page by page, and how you or
your AI can build your own Needpedia copy in any language. docs/rebuild/look-over.md records
every choice made along the way.

## Posting on social media too

docs/post-form.md (Also post to) explains how a post also goes to Mastodon, Bluesky, Facebook
and LinkedIn. Facebook and LinkedIn are posted by a program on the owner's own computer:
docs/night-program.md has it in full, with how to set it up.

docs/jolty.md explains Jolty, the mascot account that posts once a day about something not
covered yet, to every place Also post to has.

## Code

TypeScript, Hono and PostgreSQL, organized into rooms (src/rooms): each room owns its own
tables and talks to other rooms only through their offers. License: MIT.
