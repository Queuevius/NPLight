# The new and edit post form

The form at /posts/new and /posts/ID/edit, a copy of needpedia.org's posts/_form. Any copy of
Needpedia, in any language, should accept the same fields and behave the same way.

## Fields sent

- title: the post's title.
- type: subject, problem, idea, quick, layer, have or want (only on a new post).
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
