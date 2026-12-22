# Yvonne writes posts for people (LNP54)

Tony: "Yvonne needs to be able to make posts for users."

A signed-in person asks Yvonne for a post. She writes it in her answer and the chat shows it as a
card: its title, kind, what it goes under, tags and text, with two buttons.

- Post it: it goes up as that person's own post, through the same form and checks as any other
  post (banned words, the one-time check for Have and Want, a parent for Problems and Ideas).
- Change it first: the ordinary form opens filled in, and nothing is saved until they save it.

Nothing is posted until the person presses a button. If a Problem or Idea has no parent yet, the
form opens and asks them to pick one.

She can write: Subject, Problem, Idea, Social media post, Quick share, Have, Want.

In her answer a post is a line [[write-post: type=idea; under=48; tags=water,parks; title=...]],
the text, and a line [[/write-post]]. Code: src/rooms/assistants/write-post.tsx (her instructions
for it are WRITE_POST there). Test: journeys/yvonne.test.ts.

Cost: about 200 more words of instructions with each message a signed-in person sends her.
