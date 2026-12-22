# Private posts, and who reads what (LNP54b)

Tony, on private wiki posts and groups: "admins and master_admin can see them, as well as AI set
to monitor the site for illegal or highly unethical stuff too."

## Who sees a private post

A Subject can be private. It, everything under it (Problems, Ideas, layers), and their comments,
tasks, tokens, versions and pictures are seen by:

- its writer and the people the writer chose,
- admins and master admins,
- the AI check (below), which tells the writer and the admins only.

Everyone else gets "Sorry but this post is private" on its page and never meets it in lists,
search, tags, feeds, activity, the new-post form or notices. It never goes to other servers.
The rule is one piece of SQL, seeable in src/rooms/posts/offers.tsx. Other rooms ask openPost
(this person, now) or personMaySee (someone who will be told later). A new place that shows posts
must use one of them, and gets a line in journeys/private-posts.test.ts, which looks for a
private post everywhere as a stranger, a visitor and another server.

## Closed in LNP54b

- Tracking a private post by guessing its number gave a stranger notices with its title; so did
  tracking a post before it was made private.
- Problems under a private Subject showed by title in the new-post form's list.
- A task on a private post, and its pictures, opened for anyone with the address; and anyone
  could add a task, a rating or a vyybe to a private post by its number.

## Groups

A group's page, posts, Talk and members are public: there are no private groups, here or on the
old site. A person's private messages are read by their people and the AI check only.

## The AI check

Yvonne (src/rooms/phone-alerts) reads new writing within a minute or so, private or not: posts,
comments, private messages, and since LNP54b groups' Talk, objectives and related content,
tokens and their answers, tasks and comments on them, and Time Bank gigs. What she does about it
is on the yvonne-safety page; the log is at /assistants/yvonne-log (master admins).
Cost: one quick AI reading for each new thing written, within the hourly limit already there.
