// The master admin Posts list (the old master_admin/posts dashboard): a master admin opens it
// at the old address, searches, sorts, and presses New post, Deleted Posts, Upload, Edit and
// Destroy, checking the page after each step.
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

test("the master admin Posts list works like the old master_admin/posts dashboard", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");
    const subject = await post(base, ada, "subject", "Clean rivers in Portland");
    const problem = await post(base, ada, "problem", "Trash in the river", subject);

    // Only master admins see the list.
    assert.equal(
      (await fetch(`${base}/master_admin/posts`, { headers: { cookie: cookie(bea) } })).status,
      404,
    );
    const adaId = (
      await db.sql<
        { person_id: string }[]
      >`select person_id from accounts_people where name = 'ada'`
    )[0]?.person_id;
    assert.ok(await setLevel(db, adaId ?? "", "master_admin"));

    // The old address opens the list, with the old columns and buttons.
    let page = await open(base, ada, "/master_admin/posts");
    assert.match(page, /Type quick_share:, private:, public:, curated: or all:/);
    assert.match(page, />Post Type</);
    assert.match(page, />Title</);
    assert.match(page, />Deletions</);
    assert.match(page, />Private</);
    assert.match(page, />User</);
    assert.match(page, />Disabled</);
    assert.match(page, />Editing Disabled</);
    assert.match(page, />Layering Disabled</);
    assert.match(page, /Clean rivers in Portland/);
    assert.match(page, />0 deletions</);
    assert.match(page, /New post/);
    assert.match(page, /Deleted Posts/);
    assert.match(page, /Upload/);

    // The search box, and the filter words.
    page = await open(base, ada, "/master_admin/posts?search=rivers");
    assert.match(page, /Clean rivers/);
    assert.doesNotMatch(page, />Trash in the river</);
    page = await open(base, ada, "/master_admin/posts?search=private%3A");
    assert.doesNotMatch(page, /Clean rivers/);

    // Sorting by a column heading.
    page = await open(base, ada, "/master_admin/posts?order=title&direction=desc");
    assert.ok(page.indexOf("Trash in the river") < page.indexOf("Clean rivers"), "sorted");

    // One post's page, then Edit.
    page = await open(base, ada, `/admin/posts/${problem}`);
    assert.match(page, /Show Trash in the river/);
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

    // New post.
    page = await open(base, ada, "/admin/posts/new");
    assert.match(page, /New Post/);
    to = await send(base, ada, "/admin/posts/new", {
      title: "Made by a master admin",
      body: "Words",
      user: adaId ?? "",
      post_type: "subject",
    });
    assert.match(to, /successfully%20created/);
    const made = to.split("?")[0]?.split("/").pop() ?? "";

    // Deleted Posts, then Restore.
    await send(base, ada, `/posts/${subject}/delete`, {});
    page = await open(base, ada, "/master_admin/posts?deleted_at=true");
    assert.match(page, /Deleted Posts/);
    assert.match(page, /Clean rivers in Portland/);
    assert.match(page, /Trash in the Willamette/);
    await send(base, ada, `/admin/posts/${subject}/restore`, {});
    page = await open(base, ada, "/master_admin/posts?deleted_at=true");
    assert.doesNotMatch(page, /Clean rivers in Portland/);

    // Destroy: gone for good.
    to = await send(base, ada, `/admin/posts/${made}/destroy`, {});
    assert.match(to, /successfully%20destroyed/);
    page = await open(base, ada, "/master_admin/posts?search=Made%20by%20a%20master");
    assert.doesNotMatch(page, /Made by a master admin/);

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
    page = await open(base, ada, "/master_admin/posts?search=Upload");
    assert.match(page, /Upload subject/);
    assert.match(page, /Upload problem/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
