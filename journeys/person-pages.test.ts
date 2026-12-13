// Uses the old profile list pages the way people would and checks they work like the old
// site's: Pictures (with Add Pictures), Impacts, Tracking, the three token pages and Tutorials,
// each at its needpedia.org address, linked from the Wall sidebar. Text is checked.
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

async function addPictures(base: string, p: Person, files: Uint8Array<ArrayBuffer>[]) {
  const form = new FormData();
  for (const bytes of files)
    form.append("pictures", new Blob([bytes], { type: "image/png" }), "a.png");
  const r = await fetch(base + "/accounts/pictures", {
    method: "POST",
    redirect: "manual",
    headers: { cookie: cookie(p) },
    body: form,
  });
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

// What the site checks a PNG picture by: its first bytes. The rest stands in for a picture.
const DOT: Uint8Array<ArrayBuffer> = new Uint8Array([
  0x89,
  0x50,
  0x4e,
  0x47,
  0x0d,
  0x0a,
  0x1a,
  0x0a,
  ...Buffer.from("a stand-in picture"),
]);

test("the old profile list pages work like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const ben = await join(base, "ben");
    const [row] = await db.sql<{ person_id: string }[]>`
      select person_id from accounts_people where name = 'ada'
    `;
    const adaId = row?.person_id ?? "";

    // The Wall sidebar links every page by its old address.
    let page = await open(base, ada, "/wall");
    for (const at of ["impacts", "pictures", "tracking", "debate_tokens", "question_tokens"]) {
      assert.match(page, new RegExp(`href="/${at}"`));
    }
    assert.match(page, /href="\/note_tokens"/);
    assert.match(page, /href="\/user_tutorials"/);

    // Pictures: empty, with Edit; the page shown is marked in the sidebar.
    page = await open(base, ada, "/pictures");
    assert.match(page, /Pictures:/);
    assert.match(page, /href="\/pictures\?edit=1"/);
    assert.match(page, /class="side-item active" href="\/pictures"/);
    page = await open(base, ada, "/add_pictures");
    assert.match(page, /Add Pictures/);
    assert.match(page, /multiple/);
    assert.match(page, /Update User/);

    // Add Pictures: a file that is not a picture is turned away; two pictures are kept.
    let to = await addPictures(base, ada, [new TextEncoder().encode("not a picture")]);
    assert.match(decodeURIComponent(to), /JPEG or PNG/);
    to = await addPictures(base, ada, [DOT, DOT]);
    page = await open(base, ada, to);
    assert.match(page, /Aad detail was successfully updated/);
    const ids = [...page.matchAll(/href="#album-([0-9a-z]+)"/g)].map((m) => m[1] ?? "");
    assert.equal(ids.length, 2);
    const pic = await fetch(`${base}/accounts/album/${ids[0]}`);
    assert.equal(pic.headers.get("content-type"), "image/png");

    // Ben sees Ada's pictures through her ID, with no Edit, and cannot add to her album.
    page = await open(base, ben, `/pictures?uuid=${adaId}`);
    assert.equal([...page.matchAll(/href="#album-/g)].length, 2);
    assert.doesNotMatch(page, /edit=1/);
    page = await open(base, ben, `/add_pictures?uuid=${adaId}`);
    assert.doesNotMatch(page, /Add Pictures/);
    await addPictures(base, ben, [DOT]);
    page = await open(base, ben, `/pictures?uuid=${adaId}`);
    assert.equal([...page.matchAll(/href="#album-/g)].length, 2);

    // Impacts: none yet, then a badge with its description and how long ago.
    page = await open(base, ada, "/impacts");
    assert.match(page, /ada(&#39;|')s Impacts/);
    assert.match(page, /Achievements &amp; Badges/);
    assert.match(page, /No impacts or achievements to display at this time./);
    await db.sql`
      insert into impacts_items (id, person_id, badge, description)
      values ('impactone', ${adaId}, 'Gardener', 'planted THE first tree')
    `;
    page = await open(base, ben, `/impacts?uuid=${adaId}`);
    assert.match(page, /Gardener/);
    assert.match(page, /Planted the first tree/);
    assert.match(page, /just now/);

    // Tracking: none yet, then a tracked post with the time and its title.
    page = await open(base, ada, "/tracking");
    assert.match(page, /Tracking:/);
    assert.match(page, /Not tracking any post yet/);
    to = await send(base, ada, "/posts/new", {
      type: "subject",
      title: "Community gardens",
      body: "Land for growing food",
      tags: "garden",
    });
    const number = to.split("/").pop() ?? "";
    await send(base, ada, `/notifications/track/${number}`, { edits: "yes" });
    page = await open(base, ada, "/tracking");
    assert.match(
      page,
      new RegExp(`href="/posts/${number}"><span class="subject">Community gardens`),
    );
    assert.match(page, /\d\d\/\d\d\/\d{4}[ \d]\d:\d\d [AP]M:/);

    // Tokens: each page lists the posts where that kind of token was dropped.
    page = await open(base, ada, "/debate_tokens");
    assert.match(page, /Debate Tokens:/);
    assert.match(page, /Not dropped any Token yet/);
    const [post] = await db.sql<
      { id: string }[]
    >`select id from posts_posts where number = ${number}`;
    await db.sql`
      insert into tokens_tokens (id, post_id, person_id, kind, body)
      values ('tokenone', ${post?.id ?? ""}, ${adaId}, 'debate', 'Is land free?')
    `;
    page = await open(base, ben, `/debate_tokens?uuid=${adaId}`);
    assert.match(page, /Community gardens/);
    page = await open(base, ada, "/question_tokens");
    assert.match(page, /Question Tokens:/);
    assert.match(page, /Not dropped any Token yet/);
    page = await open(base, ada, "/note_tokens");
    assert.match(page, /Note Tokens:/);

    // Tutorials: each tutorial's name, opening to its text.
    await db.sql`
      insert into onboarding_tutorials (id, link, content)
      values ('tutorialone', 'Wall', '<p>Your <b>Wall</b> shows your posts</p><script>bad()</script>')
    `;
    page = await open(base, ada, "/user_tutorials");
    assert.match(page, /Tutorials:/);
    assert.match(page, /<summary>/);
    assert.match(page, /Your <b>Wall<\/b> shows your posts/);
    assert.doesNotMatch(page, /bad\(\)/);

    // Signed out: sign in first.
    const r = await fetch(`${base}/tracking`, { redirect: "manual" });
    assert.match(r.headers.get("location") ?? "", /^\/accounts\/sign-in(\?|$)/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
