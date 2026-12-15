// Uses the Have and Want pages the way a person would and checks they work like the old site's:
// the new-post form without the type picker or Resources, the older post page with Back to the
// search and only the writer's Edit, the list page with Add New Post, comments and delete that
// come back to the list, another person's list by ?uuid=, and "Not posted yet".
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { startRig } from "../tools/rig.ts";
import { openDatabase } from "../src/core/db/offers.ts";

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

test("Have and Want pages work like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const ben = await join(base, "ben");
    // Both have passed the one-time check for Have, Want and Time Bank posts (its own journey).
    await db.sql`insert into accounts_checks (person_id, checked_at) select person_id, now() from accounts_people`;

    let page = await open(base, ada, "/posts/have");
    assert.match(page, /href="\/posts\/new\?type=have"[^>]*>\s*Add New Post/);
    assert.match(page, /Not posted yet/);

    page = await open(base, ada, "/posts/new?type=have");
    assert.match(page, /Create Wiki Post/);
    assert.doesNotMatch(page, /This post is about:/);
    assert.doesNotMatch(page, /Resources:/);
    assert.doesNotMatch(page, /Make this subject private/);

    const to = await send(base, ada, "/posts/new", {
      type: "have",
      title: "garden tools to lend",
      body: "Two shovels and a rake",
      tags: "garden",
    });
    const number = to.split("/").pop() ?? "";
    assert.ok(number !== "");

    page = await open(base, ada, `/posts/${number}`);
    assert.match(page, /class="older-title kind-have"/);
    assert.match(page, /href="\/posts\?type=have"[^>]*>\s*Back/);
    assert.match(page, new RegExp(`href="/posts/${number}/edit"[^>]*>\\s*Edit`));
    assert.doesNotMatch(page, /title="Ideas"/);
    assert.doesNotMatch(page, />\s*Layers\s*</);
    assert.match(page, /Two shovels and a rake/);

    // Only the writer gets Edit, on the page and at the address.
    page = await open(base, ben, `/posts/${number}`);
    assert.doesNotMatch(page, new RegExp(`href="/posts/${number}/edit"`));
    const benEdit = await fetch(`${base}/posts/${number}/edit`, {
      redirect: "manual",
      headers: { cookie: cookie(ben) },
    });
    assert.equal(benEdit.status, 303);

    page = await open(base, ada, `/posts/${number}/edit`);
    assert.match(page, /Edit Have Post/);
    assert.doesNotMatch(page, /Resources:/);

    // The search lists Have posts.
    page = await open(base, ada, "/posts?type=have");
    assert.match(page, /<option value="have" selected/);
    assert.match(page, /garden tools to lend/);

    // ada's list, seen by ben through ?uuid=: no Add New Post, a comment comes back to the list.
    const rows = await db.sql<{ person_id: string }[]>`
      select person_id from accounts_people where name = 'ada'
    `;
    const adaId = rows[0]?.person_id ?? "";
    page = await open(base, ben, `/posts/have?uuid=${adaId}`);
    assert.doesNotMatch(page, /Add New Post/);
    assert.match(page, /Have: <\/span>/);
    assert.match(page, /Garden tools to lend|garden tools to lend/);
    assert.match(page, /Author: ada/);
    assert.match(page, /#garden/);
    assert.match(page, /title="Flag this post"/);
    assert.doesNotMatch(page, /title="Delete this post"/);
    const back = await send(base, ben, `/posts/${number}/comment`, {
      body: "Can I borrow the rake?",
      back: `/posts/have?uuid=${adaId}`,
    });
    assert.match(back, new RegExp(`^/posts/have\\?uuid=${adaId}#post-`));
    page = await open(base, ben, `/posts/have?uuid=${adaId}`);
    assert.match(page, /Can I borrow the rake\?/);
    assert.equal((await fetch(`${base}/posts/have?uuid=nobody-here`)).status, 404);

    // Want is its own list.
    page = await open(base, ada, "/posts/want");
    assert.match(page, /href="\/posts\/new\?type=want"/);
    assert.match(page, /Not posted yet/);

    // The writer deletes from the list and comes back to it.
    page = await open(base, ada, "/posts/have");
    assert.match(page, /title="Delete this post"/);
    // LNP26c: Edit is a pencil beside the trash (Tony's choice), not the word.
    assert.match(page, new RegExp(`href="/posts/${number}/edit" title="Edit this post"`));
    const gone = await send(base, ada, `/posts/${number}/delete`, { back: "/posts/have" });
    assert.equal(gone, "/posts/have");
    page = await open(base, ada, "/posts/have");
    assert.match(page, /Not posted yet/);

    // Signed out with no person named: sign in first.
    const out = await fetch(`${base}/posts/want`, { redirect: "manual" });
    assert.match(out.headers.get("location") ?? "", /^\/accounts\/sign-in(\?|$)/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
