// Opens the old front page at / (search, NEEDPEDIA, the video, the two big buttons and the How to
// Section), the Home icon that leads to it, the old ?post_type= on the write form, and the old
// New task page at /tasks/new?group=.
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

test("the front page and the New task page work like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    // A visitor: the front page, with the old video and the built-in buttons.
    let page = await (await fetch(base + "/")).text();
    assert.match(page, /<b>NEEDPEDIA<\/b>/);
    assert.match(page, /The Wiki for all solutions, to all problems/);
    assert.match(page, /src="https:\/\/www\.youtube\.com\/embed\/ac3c5nIkrsc\?start=5"/);
    assert.match(page, /What makes Needpedia different\?/);
    assert.match(page, /href="\/posts\/new"><img src="\/site-pages\/picture\/archive-button"/);
    assert.match(page, /href="\/posts\/new\?post_type=quick_share"><img src="\/site-pages/);
    assert.match(page, /How to Section/);
    assert.match(page, /action="\/posts"/);
    assert.match(page, /href="\/" title="Home"/);

    // The newest Home Video plays, and each How To opens to its words.
    await db.sql`
      insert into site_pages_home_videos (id, title, url)
      values ('vidone', 'Intro', ${"https://www.youtube.com/watch?v=abc123&t=4"})
    `;
    await db.sql`
      insert into site_pages_how_tos (id, title, body)
      values ('howone', 'How do I post?', '<p>Press the big button</p>')
    `;
    page = await (await fetch(base + "/site-pages/home")).text();
    assert.match(page, /src="https:\/\/www\.youtube\.com\/embed\/abc123"/);
    assert.match(page, /<summary>How do I post\?<\/summary>[\s\S]*Press the big button/);

    // The old ?post_type= opens the Quick Share form.
    const ada = await join(base, "ada");
    const typed = await open(base, ada, "/posts/new?post_type=quick_share");
    const plain = await open(base, ada, "/posts/new?type=quick");
    assert.equal(typed.replace(/value="[^"]*"/g, ""), plain.replace(/value="[^"]*"/g, ""));

    // New task: a group's page of its own, posting to the same place as the pop-up.
    const made = await send(base, ada, "/groups/new", {
      name: "River crew",
      about: "Cleaning the river",
      join: "request",
    });
    const gid = (made.split("?")[0] ?? "").split("/").pop() ?? "";
    page = await open(base, ada, `/tasks/new?group=${gid}`);
    assert.match(page, />New task</);
    assert.match(page, new RegExp(`action="/task-cards/new/${gid}"`));
    assert.match(page, /What(&#39;|')s the task\?/);
    const r = await fetch(`${base}/tasks/new?group=${gid}`, { redirect: "manual" });
    assert.match(r.headers.get("location") ?? "", /^\/accounts\/sign-in(\?|$)/);
    const none = await fetch(`${base}/tasks/new?group=999`, { headers: { cookie: cookie(ada) } });
    assert.equal(none.status, 404);
    // LNP18 final check: as on needpedia.org, visitors get no search in the bar, the footer
    // has FAQs, and a page that needs an account says so on the way to Log in.
    const out = await (await fetch(`${base}/about_us`)).text();
    assert.doesNotMatch(out, /<summary title="Search">/);
    assert.match(out, /<a href="\/faq">FAQs<\/a>/);
    assert.match(await open(base, ada, "/about_us"), /<summary title="Search">/);
    const feed = await fetch(`${base}/fediverse/feed`, { redirect: "manual" });
    const to = feed.headers.get("location") ?? "";
    assert.match(to, /^\/accounts\/sign-in\?note=You%20need%20to%20sign%20in/);
    assert.match(
      await (await fetch(base + to)).text(),
      /You need to sign in or sign up before continuing/,
    );
  } finally {
    await db.close();
    await rig.stop();
  }
});
