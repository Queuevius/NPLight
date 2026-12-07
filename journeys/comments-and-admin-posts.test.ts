// Presses every button for comments and sharing on a post page, and on the admin Posts pages
// (list, search words, sorting, New, Edit, Destroy, Deleted Posts, Restore, CSV upload), and
// checks each one does what the old site's does.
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

function entryIds(page: string): string[] {
  return [...page.matchAll(/id="entry-([0-9a-z]{26})"/g)].map((m) => m[1] ?? "");
}

test("comments, sharing and the admin Posts pages work like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");
    const cara = await join(base, "cara");
    const subject = await post(base, ada, "subject", "Clean rivers in Portland");
    const problem = await post(base, ada, "problem", "Trash in the river", subject);

    // Write a comment: the post's writer hears of it, the count includes replies.
    await send(base, bea, `/posts/${problem}/comment`, { body: "Bea says the drains clog." });
    let page = await open(base, ada, "/notifications");
    assert.match(page, /bea commented on your post Trash in the river/);
    page = await open(base, ada, `/posts/${problem}`);
    const [first] = entryIds(page);
    assert.ok(first !== undefined, "comment shown");
    assert.match(page, /1 Comments/);
    assert.match(page, /<h5 class="media-heading">bea<\/h5>/);
    await send(base, ada, `/posts/${problem}/comment`, { body: "Ada agrees.", parent: first });
    page = await open(base, bea, "/notifications");
    assert.match(page, /ada replied to a comment on post Trash in the river/);
    page = await open(base, ada, `/posts/${problem}`);
    assert.match(page, /2 Comments/);
    // Only the top comment takes replies, as on the old site.
    assert.equal([...page.matchAll(/<summary>Reply<\/summary>/g)].length, 1);

    // Editing a comment with replies tells the people who replied.
    await send(base, bea, `/posts/${problem}/comment/${first}/edit`, { body: "Bea edited." });
    page = await open(base, ada, "/notifications");
    assert.match(page, /bea edited his comment on which you replied Trash in the river/);
    page = await open(base, ada, `/posts/${problem}`);
    assert.match(page, /Edited: \d\d-\d\d-\d{4}/);

    // Flag and Un-Flag a comment; the count shows beside the button.
    const problemId = (
      await db.sql<{ id: string }[]>`select id from posts_posts where number = ${problem}`
    )[0]?.id;
    await send(base, cara, `/reactions/${problemId}/item/comment/${first}`, { reason: "rude" });
    page = await open(base, cara, `/posts/${problem}`);
    assert.match(page, /title="Un-Flag this comment"/);
    assert.match(page, /<span class="flag-count">1<\/span>/);
    await send(base, cara, `/reactions/${problemId}/item/comment/${first}/unflag`, {});
    page = await open(base, cara, `/posts/${problem}`);
    assert.match(page, /title="Flag this comment"/);
    assert.match(page, /<span class="flag-count">0<\/span>/);

    // Share a post: the button turns into "Already Shared by me" and the count goes up.
    page = await open(base, cara, `/posts/${problem}`);
    assert.match(page, /title="Share this post"/);
    await send(base, cara, `/reactions/${problemId}/share`, {});
    page = await open(base, cara, `/posts/${problem}`);
    assert.match(page, /title="Already Shared by me"/);

    // Admin Posts: not for everyone.
    assert.equal(
      (await fetch(`${base}/admin/posts`, { headers: { cookie: cookie(ada) } })).status,
      404,
    );
    const adaId = (
      await db.sql<
        { person_id: string }[]
      >`select person_id from accounts_people where name = 'ada'`
    )[0]?.person_id;
    assert.ok(await setLevel(db, adaId ?? "", "admin"));
    page = await open(base, ada, "/admin/posts");
    assert.match(page, /Type quick_share:, private:, public:, curated: or all:/);
    assert.match(page, />Post Type</);
    assert.match(page, />Clean rivers in Portland</);
    assert.match(page, />0 deletions</);
    page = await open(base, ada, "/admin/posts?search=rivers");
    assert.match(page, /Clean rivers/);
    assert.doesNotMatch(page, />Trash in the river</);
    page = await open(base, ada, "/admin/posts?search=private%3A");
    assert.doesNotMatch(page, /Clean rivers/);
    page = await open(base, ada, "/admin/posts?order=title&direction=desc");
    assert.ok(page.indexOf("Trash in the river") < page.indexOf("Clean rivers"), "sorted");

    // One post's page, then Edit.
    page = await open(base, ada, `/admin/posts/${problem}`);
    assert.match(page, /Show Trash in the river/);
    assert.match(page, /Parent subject/);
    assert.match(page, /Bea edited\./);
    let to = await send(base, ada, `/admin/posts/${problem}`, {
      title: "Trash in the Willamette",
      body: "Trash floats down.",
      user: adaId ?? "",
      post_type: "problem",
      editing: "yes",
    });
    assert.match(to, /successfully%20updated/);
    page = await open(base, ada, `/admin/posts/${problem}`);
    assert.match(page, /Show Trash in the Willamette/);
    assert.match(page, /Editing disabled<\/dt>\s*<dd class="attribute-data">true/);

    // New post: a Problem needs a Subject, as on the old site; a Subject is fine.
    page = await open(base, ada, "/admin/posts/new");
    assert.match(page, /New Post/);
    to = await send(base, ada, "/admin/posts/new", {
      title: "Lonely problem",
      body: "x",
      user: adaId ?? "",
      post_type: "problem",
    });
    assert.equal(to, "");
    to = await send(base, ada, "/admin/posts/new", {
      title: "Made by an admin",
      body: "Words",
      user: adaId ?? "",
      post_type: "subject",
    });
    assert.match(to, /successfully%20created/);
    const made = to.split("?")[0]?.split("/").pop() ?? "";

    // Deleting a Subject deletes the Problem under it; Deleted Posts lists both; Restore.
    await send(base, ada, `/posts/${subject}/delete`, {});
    page = await open(base, ada, "/admin/posts?deleted_at=true");
    assert.match(page, /Deleted Posts/);
    assert.match(page, /Clean rivers in Portland/);
    assert.match(page, /Trash in the Willamette/);
    assert.match(page, />1 deletion</);
    page = await open(base, ada, `/admin/posts/${subject}?deleted_at=true`);
    assert.match(page, /Complete Post deletion including child posts and layers/);
    await send(base, ada, `/admin/posts/${subject}/restore`, {});
    page = await open(base, ada, "/admin/posts?deleted_at=true");
    assert.doesNotMatch(page, /Clean rivers in Portland/);
    page = await open(base, bea, `/posts/${problem}`);
    assert.match(page, /Trash in the Willamette/);

    // Destroy: gone for good, not even in Deleted Posts.
    to = await send(base, ada, `/admin/posts/${made}/destroy`, {});
    assert.match(to, /successfully%20destroyed/);
    page = await open(base, ada, "/admin/posts?deleted_at=true");
    assert.doesNotMatch(page, /Made by an admin/);
    assert.equal(
      (await fetch(`${base}/posts/${made}`, { headers: { cookie: cookie(ada) } })).status,
      404,
    );

    // Upload: a CSV file of posts.
    const form = new FormData();
    const csv = [
      "title,post_type,body,subject,problem,tags",
      'Upload subject,subject,"Body, with a comma",,,water',
      "Upload problem,problem,Problem words,Upload subject,,",
    ].join("\n");
    form.set("csv_file", new Blob([csv], { type: "text/csv" }), "posts.csv");
    const r = await fetch(`${base}/admin/posts/upload`, {
      method: "POST",
      redirect: "manual",
      headers: { cookie: cookie(ada) },
      body: form,
    });
    assert.match(r.headers.get("location") ?? "", /CSV%20file%20uploaded%20successfully/);
    page = await open(base, ada, "/admin/posts?search=Upload");
    assert.match(page, /Upload subject/);
    assert.match(page, /Upload problem/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
