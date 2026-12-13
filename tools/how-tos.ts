// Puts the example How to Section entries on the front page, the ones Tony asked for in LNP18
// in place of needpedia.org's old four, in Tony's words. Adds the missing ones and sets the words
// of those already there (matched by title), so it is safe to run again. Running it puts back
// these words over any change made at /admin/how-tos.
// Use: NP_DATABASE_URL=... node tools/how-tos.ts
import { openDatabase } from "../src/core/db/offers.ts";
import { newId } from "../src/core/ids/offers.ts";

const EXAMPLES: [string, string][] = [
  [
    "How do I activate tutorial mode?",
    "<p>Simply ask the AI helper: press the AI button at the top of any page and say what you " +
      "want to do, like <i>'show me the time bank'</i>. It makes you a guided tour that takes you " +
      "page by page and explains each step beside you.</p>" +
      "<p>The helper can do almost anything for you, even translate pages. You just have to ask. " +
      "In addition to being built to run fast, NP Light is meant to be lightning fast for users by " +
      "integrating AI that can do most of the work for you. Instead of having to manually look up " +
      "if an idea was already shared, then create the Subject and Problem post that your idea " +
      "relates to, then learning how to make good posts on Needpedia and writing everything up " +
      "yourself, you can just share your idea with our assistant and it can handle the rest. Just " +
      "moments later and you have a handy little link you can use to share your idea, and " +
      "collaborate on it. With it you can post what you need help with, and anyone who likes what " +
      "you're trying to do can see the tasks and let you know if any might be a good fit for them.</p>" +
      "<p>Anyone who hates AI can do this all manually, using our original NP instance developed by " +
      "humans but for those of us more interested in getting as much done as we possibly can for " +
      "those in need, this server's built to speed everything up using all tools possible, " +
      "including AI.</p>",
  ],
  [
    "How do I share an idea?",
    "<p>The quick way: tell the AI helper your idea, and it checks whether it was already shared, " +
      "finds or makes the Subject and Problem it belongs under, and writes the post with you.</p>" +
      "<p>The manual way: every idea sits under a <b>Problem</b>, and every Problem under a " +
      "<b>Subject</b>. Search at the top of the page to see if your idea or its Problem is already " +
      "here. Open the Problem and press <b>Create Post</b> to add your Idea; if the Subject or " +
      "Problem isn't there yet, make it first.</p>" +
      "<p>Once it's posted, share its link. People can comment, add objectives, resources and " +
      "related posts, and your group can add task cards so anyone who likes the idea can see what " +
      "needs doing and offer to help.</p>",
  ],
  [
    "How do I use the Layer System?",
    "<p>Any post can have layers: its own copy where one group talks the idea over among " +
      "themselves. Open the post's <b>Layers</b> menu to switch between the Public / Main Layer and " +
      "a group's layer, or to add a layer.</p>" +
      "<p>Layers were first made for traditional kinds of experts, like engineers or doctors " +
      "weighing in on an idea. Then we realized anyone should be able to have one. If someone has " +
      "an idea for a homeless shelter in their city, women, people of color and others can make " +
      "their own layers to discuss the idea and give their input, in their own space, right on the " +
      "idea itself.</p>",
  ],
  [
    "How can this tech give marginalized people a voice?",
    "<p>This platform was designed primarily for efforts like that, by a mixed race person.</p>" +
      "<p>The simplest example is the Layer System: women, people of color and others can make " +
      "their own layer on any idea, like one for their city, and discuss it among themselves. " +
      "Besides that, anyone can make their own idea posts and simply work on those.</p>" +
      "<p>The token system can also be used to challenge myths and misinformation, right on what " +
      "is essentially the ballot: the thing people are reading to decide what they wanna do, the " +
      "ideas they like.</p>" +
      "<p>The list goes on and on, and if anyone wants to help expand it they're warmly invited to " +
      "let me know personally at Info@Needpedia.org</p>",
  ],
];

const dbUrl = process.env["NP_DATABASE_URL"] ?? "";
if (dbUrl === "") throw new Error("Use: NP_DATABASE_URL=... node tools/how-tos.ts");
const db = openDatabase(dbUrl);
const rows = await db.sql<
  { id: string; title: string }[]
>`select id, title from site_pages_how_tos`;
const have = new Map(rows.map((h) => [h.title, h.id]));
let added = 0;
for (const [title, body] of EXAMPLES) {
  const id = have.get(title);
  if (id !== undefined) {
    await db.sql`update site_pages_how_tos set body = ${body} where id = ${id} and body <> ${body}`;
    continue;
  }
  await db.sql`
    insert into site_pages_how_tos (id, title, body, created_at)
    values (${newId()}, ${title}, ${body}, clock_timestamp())
  `;
  added += 1;
}
console.log(`How to Section: ${added} added, ${EXAMPLES.length - added} brought up to date.`);
await db.close();
