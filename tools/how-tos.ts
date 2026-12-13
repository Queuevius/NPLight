// Puts the example How to Section entries on the front page, the ones Tony asked for in LNP18
// in place of needpedia.org's old four. Adds only the ones missing (by title), so it is safe
// to run again; master admins change them at /admin/how-tos.
// Use: NP_DATABASE_URL=... node tools/how-tos.ts
import { openDatabase } from "../src/core/db/offers.ts";
import { newId } from "../src/core/ids/offers.ts";

const EXAMPLES: [string, string][] = [
  [
    "How do I activate tutorial mode?",
    "<p>Just ask the AI helper: press the helper button at the top of any page and say what " +
      "you want to do, like <i>show me how to post an idea</i>. It makes you a guided tour that " +
      "takes you page by page and explains each step beside you.</p>" +
      "<p>The helper can do almost anything for you, even translate pages. You just have to " +
      "ask. NP Light is meant to be lightning fast: it is built to run fast, and instead of " +
      "hunting through menus you just have the AI do it.</p>" +
      "<p>Tours other people already asked for are ready at once, and every new one is saved " +
      "so the next person gets it straight away.</p>",
  ],
  [
    "How do I share an idea?",
    "<p>Needpedia links three kinds of post: a <b>Subject</b>, the <b>Problems</b> under it, " +
      "and the <b>Ideas</b> for each Problem. Search for your Subject at the top of the page, " +
      "open the Problem, and press <b>Create Post</b> to add your Idea. If the Subject or " +
      "Problem isn't there yet, you can make it first.</p>" +
      "<p>Or ask the AI helper: <i>help me post an idea about...</i></p>",
  ],
  [
    "How do I use the Layer System?",
    "<p>Any post can have layers: its own copy for a certain group, so a group can work on it " +
      "together. Open the post's <b>Layers</b> menu to switch between the Public / Main Layer " +
      "and a group's layer, or to add a layer.</p>",
  ],
];

const dbUrl = process.env["NP_DATABASE_URL"] ?? "";
if (dbUrl === "") throw new Error("Use: NP_DATABASE_URL=... node tools/how-tos.ts");
const db = openDatabase(dbUrl);
const rows = await db.sql<{ title: string }[]>`select title from site_pages_how_tos`;
const have = new Set(rows.map((h) => h.title));
let added = 0;
for (const [title, body] of EXAMPLES) {
  if (have.has(title)) continue;
  await db.sql`
    insert into site_pages_how_tos (id, title, body, created_at)
    values (${newId()}, ${title}, ${body}, clock_timestamp())
  `;
  added += 1;
}
console.log(`How to Section: ${added} added, ${EXAMPLES.length - added} already there.`);
await db.close();
