// Opens the old Note, Question and Debate token pages at needpedia.org's addresses
// (/post_tokens/note?id= the old number, and debate and question) and checks each shows the
// token as the old pages did, with Back, the answers or the three sides, and the old warning
// when the token is gone.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { startRig } from "../tools/rig.ts";
import { openDatabase } from "../src/core/db/offers.ts";
import { newId, oldSiteId } from "../src/core/ids/offers.ts";

type Person = { jar: Map<string, string> };

function cookie(p: Person): string {
  return [...p.jar].map(([k, v]) => `${k}=${v}`).join("; ");
}

function keep(p: Person, r: Response): void {
  for (const line of r.headers.getSetCookie()) {
    const [pair] = line.split(";");
    const at = (pair ?? "").indexOf("=");
    if (at > 0) p.jar.set((pair ?? "").slice(0, at), (pair ?? "").slice(at + 1));
  }
}

async function send(base: string, p: Person, path: string, form: Record<string, string>) {
  const r = await fetch(base + path, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded", cookie: cookie(p) },
    body: new URLSearchParams(form).toString(),
  });
  keep(p, r);
  return r.headers.get("location") ?? "";
}

async function open(base: string, p: Person, path: string): Promise<string> {
  const r = await fetch(base + path, { headers: { cookie: cookie(p) } });
  return r.text();
}

async function join(base: string, name: string): Promise<Person> {
  const p: Person = { jar: new Map() };
  await send(base, p, "/accounts/sign-up", {
    name,
    email: `${name}@example.org`,
    password: `Aa1!${randomBytes(18).toString("base64url")}`,
  });
  return p;
}

test("the old token pages open at their old addresses", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const ben = await join(base, "ben");
    const [row] = await db.sql<
      { person_id: string }[]
    >`select person_id from accounts_people where name = 'ada'`;
    const adaId = row?.person_id ?? "";
    const to = await send(base, ada, "/posts/new", {
      type: "subject",
      title: "Community gardens",
      body: "Land for growing food",
      tags: "garden",
    });
    const number = to.split("/").pop() ?? "";
    const [post] = await db.sql<
      { id: string }[]
    >`select id from posts_posts where number = ${number}`;
    const postId = post?.id ?? "";
    const add = async (id: string, kind: string, body: string) => {
      await db.sql`
        insert into tokens_tokens (id, post_id, person_id, kind, body)
        values (${id}, ${postId}, ${adaId}, ${kind}, ${body})
      `;
    };
    await add(oldSiteId("token", 27), "note", "Bring seeds");
    await add(oldSiteId("token", 42), "question", "Who owns the land?");
    await add(oldSiteId("token", 33), "debate", "Is land free?");
    const mine = newId();
    await add(mine, "note", "A note made here");

    // Note: its words and Back to the post.
    let page = await open(base, ben, "/post_tokens/note?id=27");
    assert.match(page, /<b>Note<\/b>/);
    assert.match(page, /Bring seeds/);
    assert.match(page, new RegExp(`href="/posts/${number}"[^>]*>\\s*Back`));
    page = await open(base, ben, `/post_tokens/note?id=${mine}`);
    assert.match(page, /A note made here/);

    // Question: no answers yet, then an answer shows.
    page = await open(base, ben, "/post_tokens/question?id=42");
    assert.match(page, /<b>Question<\/b>/);
    assert.match(page, /Who owns the land\?/);
    assert.match(page, /No answers added yet/);
    await send(base, ben, `/tokens/${oldSiteId("token", 42)}/reply`, {
      side: "answer",
      body: "The town does",
    });
    page = await open(base, ben, "/post_tokens/question?id=42");
    assert.match(page, /The town does/);

    // Debate: For, Other and Against.
    page = await open(base, ben, "/post_tokens/debate?id=33");
    assert.match(page, /<b>Debate<\/b>/);
    assert.match(page, /Is land free\?/);
    assert.match(page, />For</);
    assert.match(page, />Other</);
    assert.match(page, />Against</);

    // A token that is gone: the old warning, under the heading except on Note.
    const gone = /Content not available, this token or owner of this token was deleted/;
    page = await open(base, ben, "/post_tokens/debate?id=999");
    assert.match(page, gone);
    assert.match(page, /<b>Debate<\/b>/);
    page = await open(base, ben, "/post_tokens/note?id=999");
    assert.match(page, gone);
    assert.doesNotMatch(page, /<b>Note<\/b>/);
    page = await open(base, ben, "/post_tokens/question");
    assert.match(page, gone);
  } finally {
    await db.close();
    await rig.stop();
  }
});
