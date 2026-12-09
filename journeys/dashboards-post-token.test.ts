// Presses every button on the admin Post Tokens page (the search, New, Edit, Destroy, each
// record's own page) and checks each one does what the old site's admin list does.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { startRig } from "../tools/rig.ts";
import { openDatabase } from "../src/core/db/offers.ts";
import { setLevel } from "../src/core/permissions/offers.ts";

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

async function post(base: string, p: Person, type: string, title: string, parent = "") {
  const to = await send(base, p, "/posts/new", { type, parent, layer: "", title, body: title });
  return to.split("/").pop() ?? "";
}

test("the admin Post Tokens page works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const ben = await join(base, "ben");
    const adaId =
      (
        await db.sql<
          { person_id: string }[]
        >`select person_id from accounts_people where name = 'ada'`
      )[0]?.id ?? "";
    const subject = await post(base, ada, "subject", "Parks in Portland");
    const postId =
      (await db.sql<{ id: string }[]>`select id from posts_posts where number = ${subject}`)[0]
        ?.id ?? "";
    await db.sql`
      insert into tokens_tokens (id, post_id, person_id, kind, body)
      values ('tokenone', ${postId}, ${adaId}, 'debate', 'Is land free?')
    `;

    // A signed-out visitor and a plain person cannot open the page.
    for (const path of ["/admin/post-tokens", "/admin/post-tokens/tokenone"])
      assert.equal((await fetch(base + path)).status, 404, `${path} hidden`);
    assert.equal(
      (await fetch(base + "/admin/post-tokens", { headers: { cookie: cookie(ben) } })).status,
      404,
    );

    assert.ok(await setLevel(db, adaId, "admin"));

    // The list shows the columns and the record.
    let page = await open(base, ada, "/admin/post-tokens");
    assert.match(page, /<h1>Post Tokens<\/h1>/);
    assert.match(page, />Post Token Type</);
    assert.match(page, />Created at</);
    assert.match(page, /Is land free\?/);
    assert.match(page, /Parks in Portland/);
    assert.match(page, /href="\/admin\/post_tokens\/tokenone"/);

    // The search box narrows the list.
    page = await open(base, ada, "/admin/post-tokens?search=zzz");
    assert.doesNotMatch(page, /Is land free\?/);
    page = await open(base, ada, "/admin/post-tokens?search=land");
    assert.match(page, /Is land free\?/);

    // One record's own page, with Edit and Destroy.
    page = await open(base, ada, "/admin/post-tokens/tokenone");
    assert.match(page, /Show PostToken #/);
    assert.match(page, /Is land free\?/);
    assert.match(page, /href="\/admin\/post_tokens\/tokenone\/edit"/);
    assert.match(page, /Open the token/);

    // Edit changes the words and the kind.
    page = await open(base, ada, "/admin/post-tokens/tokenone/edit");
    assert.match(page, /Edit Post Token #/);
    let to = await send(base, ada, "/admin/post-tokens/tokenone", {
      body: "Is the land free for all?",
      post_token_type: "Question",
    });
    assert.match(decodeURIComponent(to), /Post token was successfully updated/);
    page = await open(base, ada, "/admin/post-tokens/tokenone");
    assert.match(page, /Is the land free for all\?/);
    assert.match(page, /Question/);

    // New makes a token.
    page = await open(base, ada, "/admin/post-tokens/new");
    assert.match(page, /New Post Token/);
    to = await send(base, ada, "/admin/post-tokens/new", {
      body: "A fresh note",
      post_token_type: "Note",
    });
    assert.match(decodeURIComponent(to), /Post token was successfully created/);
    page = await open(base, ada, "/admin/post-tokens");
    assert.match(page, /A fresh note/);

    // Destroy takes the record down.
    to = await send(base, ada, "/admin/post-tokens/tokenone/destroy", {});
    assert.match(decodeURIComponent(to), /Post token was successfully destroyed/);
    page = await open(base, ada, "/admin/post-tokens");
    assert.doesNotMatch(page, /Is the land free for all\?/);
    assert.equal((await fetch(base + "/admin/post-tokens/tokenone")).status, 404);
  } finally {
    await db.close();
    await rig.stop();
  }
});
