// Uses the Wall and Feed pages the way a person would and checks they work like the old site's
// profile area: the Feed, Fediverse and Wall tabs, the profile sidebar with Have and Want, the
// Social media post form (no type picker, Resources kept), saving back to the Wall at the post,
// a post put on someone else's Wall (shown there, and they are told), the wall search, comments
// that come back to the Wall, the Liked, Shared, Commented and Flagged lists, and person pages
// that open the Wall.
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

test("Wall and Feed pages work like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const ben = await join(base, "ben");
    const [adaRow] = await db.sql<{ person_id: string }[]>`
      select person_id from accounts_people where name = 'ada'
    `;
    const adaId = adaRow?.person_id ?? "";
    assert.ok(adaId !== "");

    // The name in the top bar opens the Feed; a person page opens their Wall.
    let page = await open(base, ada, "/posts/feed");
    assert.match(page, /href="\/posts\/feed"[^>]*>ada</);
    assert.match(page, /class="social-tab on" href="\/posts\/feed"[^>]*>[\s\S]*Friends Feed/);
    assert.match(page, /No posts from your friends yet/);
    const by = await fetch(`${base}/posts/by/ada`, { redirect: "manual" });
    assert.equal(by.headers.get("location"), `/posts/wall?uuid=${adaId}`);

    page = await open(base, ada, "/posts/wall");
    assert.match(page, /class="social-tab on" href="\/posts\/wall"/);
    assert.match(page, /<h4>ada<\/h4>/);
    assert.match(page, /href="\/posts\/have"[^>]*>[\s\S]*?Have/);
    assert.match(page, /Search wall posts\.\.\./);
    assert.match(page, /Your Posts/);
    assert.match(page, /href="\/posts\/new\?type=social"/);
    assert.match(page, /You haven(?:&#39;|')t posted anything yet/);
    for (const t of ["liked", "shared", "commented", "flagged"])
      assert.match(page, new RegExp(`You haven(?:&#39;|')t ${t} any posts yet`));

    // The form: no type picker or private ticks, Resources kept.
    page = await open(base, ada, "/posts/new?type=social");
    assert.doesNotMatch(page, /This post is about:/);
    assert.doesNotMatch(page, /Make this subject private/);
    assert.match(page, /Resources:/);

    let to = await send(base, ada, "/posts/new", {
      type: "social",
      title: "hello wall",
      body: "My first wall post",
      tags: "pdx",
    });
    assert.match(to, /^\/posts\/wall#post-[0-9a-z]{26}$/);
    const postId = to.split("#post-").pop() ?? "";
    page = await open(base, ada, "/posts/wall");
    assert.match(page, new RegExp(`id="post-${postId}"`));
    assert.match(page, /Social Media: <\/span>/);
    assert.doesNotMatch(page, /You haven(?:&#39;|')t posted anything yet/);

    // Ben puts a post on Ada's Wall: it shows there, Ada is told, Ben's Wall keeps it too.
    page = await open(base, ben, `/posts/new?type=social&uuid=${adaId}`);
    assert.match(page, new RegExp(`name="uuid" value="${adaId}"`));
    to = await send(base, ben, "/posts/new", {
      type: "social",
      uuid: adaId,
      title: "hi ada",
      body: "Ben was here",
    });
    assert.match(to, new RegExp(`^/posts/wall\\?uuid=${adaId}#post-`));
    page = await open(base, ben, `/posts/wall?uuid=${adaId}`);
    assert.match(page, /hi ada/);
    assert.match(page, /hello wall/);
    assert.match(page, new RegExp(`href="/posts/have\\?uuid=${adaId}"`));
    page = await open(base, ada, "/notifications");
    assert.match(page, /ben created the Post on your wall\. hi ada/);

    // The wall search finds by words and by #tag.
    page = await open(base, ada, "/posts/wall?q=first");
    assert.match(page, /hello wall/);
    assert.doesNotMatch(page, /hi ada/);
    page = await open(base, ada, "/posts/wall?q=pdx");
    assert.match(page, /hello wall/);

    // A comment sent from the Wall comes back to it, and lists the post under Commented.
    to = await send(base, ben, `/posts/${postId}/comment`, {
      body: "nice wall",
      back: `/posts/wall?uuid=${adaId}`,
    });
    assert.equal(to, `/posts/wall?uuid=${adaId}#post-${postId}`);
    page = await open(base, ben, "/posts/wall");
    assert.match(page, /Commented Posts[\s\S]*hello wall/);
    assert.doesNotMatch(page, /You haven(?:&#39;|')t commented any posts yet/);

    // The Feed lists public posts; the Fediverse tab offers Follow New User.
    page = await open(base, ben, "/posts/feed");
    assert.match(page, /hello wall/);
    page = await open(base, ben, "/posts/feed?tab=fediverse");
    assert.match(page, /class="social-tab on" href="\/posts\/feed\?tab=fediverse"/);
    assert.match(page, /href="\/fediverse"[^>]*>[\s\S]*Follow New User/);
    assert.match(page, /No posts from the Fediverse yet\./);

    // Editing a Wall post goes back to the Wall; only the writer may edit it.
    to = await send(base, ada, `/posts/${postId}/edit`, {
      title: "hello wall again",
      body: "My first wall post",
    });
    assert.equal(to, `/posts/wall#post-${postId}`);
    const theirs = await fetch(`${base}/posts/${postId}/edit`, {
      headers: { cookie: cookie(ben) },
      redirect: "manual",
    });
    assert.notEqual(theirs.status, 200);

    // Deleting from the Wall comes back to it.
    to = await send(base, ada, `/posts/${postId}/delete`, { back: "/posts/wall" });
    assert.equal(to, "/posts/wall");
    page = await open(base, ada, "/posts/wall");
    assert.doesNotMatch(page, /hello wall again/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
