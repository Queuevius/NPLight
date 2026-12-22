# Private posts and groups, and who reads what (LNP54b, LNP54c)

Tony, on private wiki posts and groups: "admins and master_admin can see them, as well as AI set
to monitor the site for illegal or highly unethical stuff too."

## Who sees a private post

A Subject can be private. It, everything under it (Problems, Ideas, layers), and their comments,
tasks, tokens, versions and pictures are seen by:

- its writer and the people the writer chose,
- admins and master admins.

Tony, LNP54c: "Yvonne shouldn't even be able to see private stuff unless it's working with a user
who has access." So Yvonne sees a private post or group only through the eyes of the person she
is helping, and the AI check (below) skips them.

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

## Private groups (LNP54c)

Tony: "that way housemates and orgs can use our features without havin to run their own instance
or expose their data to strangers."

Whoever runs a group ticks Private group on the New group or Edit form. Then its page, posts,
Talk, tasks, members, layers and even its name are seen only by its members, admins and master
admins. Everyone else gets "not found", and never meets it in lists, search, notices, other
servers or the old site.

- People come in only by invitation. An invited person sees its name and a yes or no.
- Someone who leaves stops seeing it at once, and hears nothing more about its posts.
- Speaking as the group works inside it. Outside, comments show the person instead, so its name
  isn't given away.
- Its posts are never sent to social media.
- Made private later: other servers and the old site are told its posts are gone. Made public:
  they are sent. Anything written in it becomes readable by everyone then.
- Removed: its posts become private posts of their writers. Its Talk goes.
- Its mod aid (the group's own AI helper, which reads comments) starts off, also when a public
  group is made private. The people who run the group can turn it on.

The rule: closedGroups and maySeeGroup in src/rooms/groups/offers.tsx, asked for each time, so
nothing can be out of date. Lists of posts get it through seeable (above). Test:
journeys/private-groups.test.ts.

## The AI check

Yvonne (src/rooms/phone-alerts) reads new writing within a minute or so: posts, comments, groups'
Talk, objectives and related content, tokens and their answers, tasks and comments on them, Time
Bank gigs, and private messages between people. Nothing in a private post or a private group is
read (LNP54c). Members can still flag it, and admins see flags. What she does about what she
finds is on the yvonne-safety page; the log is at /assistants/yvonne-log (master admins).
Cost: one quick AI reading for each new thing written, within the hourly limit already there.
