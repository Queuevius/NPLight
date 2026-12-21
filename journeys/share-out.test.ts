// Uses Also post to the way Tony would (LNP47): the master admin ticks Mastodon and Facebook on
// a new post; Mastodon goes out right away, Facebook waits for the night program, and the
// post's page says so. A long post goes to Mastodon as a short thread. Other people never see
// the ticks, and a private post never goes out.
import { test } from "node:test";
import assert from "node:assert/strict";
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

async function send(base: string, p: Person, path: string, form: [string, string][]) {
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
  await send(base, p, "/accounts/sign-up", [
    ["name", name],
    ["email", `${name}@example.org`],
    ["password", `A-long-password-for-${name}1`],
  ]);
  return p;
}

// The post's page, asked again until the platforms have answered (they run after the page).
async function settled(base: string, p: Person, path: string): Promise<string> {
  let page = "";
  for (let i = 0; i < 40; i++) {
    page = await open(base, p, path);
    if (!page.includes("Also posted to") || !/share-out-sent/.test(page)) {
      await new Promise((r) => setTimeout(r, 100));
      continue;
    }
    return page;
  }
  return page;
}

test("Also post to sends, waits for tonight, and keeps private posts home", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const ben = await join(base, "ben");
    const [row] = await db.sql<{ person_id: string }[]>`
      select person_id from accounts_people where name = 'ada'
    `;
    assert.ok(await setLevel(db, row?.person_id ?? "", "master_admin"));
    const form = await open(base, ada, "/posts/new");
    assert.match(form, /Also post to:/);
    assert.match(form, /value="mastodon"/);
    assert.match(form, /Facebook<span class="share-out-when"> \(tonight\)/);
    assert.doesNotMatch(await open(base, ben, "/posts/new"), /Also post to:/);

    const to = await send(base, ada, "/posts/new", [
      ["type", "subject"],
      ["title", "Community gardens"],
      ["body", "<p>Let us grow food together.</p>"],
      ["also_to", "mastodon"],
      ["also_to", "facebook"],
      ["also_to", "x"],
    ]);
    assert.match(to, /^\/posts\/\w+$/);
    const page = await settled(base, ada, to);
    assert.match(page, /Also posted to:/);
    assert.match(
      page,
      /share-out-sent[^>]*>\s*<a href="https:\/\/stand-in\.example\/mastodon\/\d+"/,
    );
    assert.match(page, /Facebook \(waiting for tonight\)/);
    assert.doesNotMatch(await open(base, ben, to), /Also posted to/);
    // The next new post starts with the same ticks.
    const again = await open(base, ada, "/posts/new");
    assert.match(again, /value="mastodon" checked/);
    assert.match(again, /value="facebook" checked/);
    assert.doesNotMatch(again, /value="bluesky" checked/);
    const rows = await db.sql<{ platform: string; state: string; pieces: string }[]>`
      select platform, state, pieces from posts_shared_out order by platform
    `;
    assert.deepEqual(
      rows.map((r) => `${r.platform} ${r.state}`),
      ["facebook waiting", "mastodon sent"],
    );
    const pieces = JSON.parse(rows[1]?.pieces ?? "[]") as string[];
    assert.equal(pieces.length, 1);
    assert.match(
      pieces[0] ?? "",
      /^Community gardens\n\nLet us grow food together\.\n\n\S+\/posts\/\w+$/,
    );

    // A long post: a short thread on Mastodon, each piece within 500 letters, marked 1/N.
    const long = Array.from({ length: 120 }, (_, i) => `word${i}`).join(" ");
    const longTo = await send(base, ada, "/posts/new", [
      ["type", "subject"],
      ["title", "A longer one"],
      ["body", `<p>${long}</p>`],
      ["also_to", "mastodon"],
    ]);
    await settled(base, ada, longTo);
    const [longRow] = await db.sql<{ pieces: string }[]>`
      select pieces from posts_shared_out where platform = 'mastodon' order by made_at desc limit 1
    `;
    const thread = JSON.parse(longRow?.pieces ?? "[]") as string[];
    assert.ok(thread.length >= 2, `thread of ${thread.length}`);
    assert.ok(thread.every((t) => t.length <= 500));
    assert.match(thread[0] ?? "", /\(1\/\d\)\n\n\S+\/posts\/\w+$/);

    // A private Subject never goes out, even with ticks.
    await send(base, ada, "/posts/new", [
      ["type", "subject"],
      ["title", "Housemates only"],
      ["body", "<p>Private plans.</p>"],
      ["private", "yes"],
      ["also_to", "mastodon"],
    ]);
    await new Promise((r) => setTimeout(r, 300));
    const all = await db.sql`select 1 from posts_shared_out`;
    assert.equal(all.length, 3);

    // The night program (LNP48): with the key it gets the waiting Facebook post, says it was
    // sent, and the post's page then links to it. Without the key it gets nothing.
    const nightKey = "stand-in-night-key-for-tests";
    const wrong = await fetch(`${base}/posts/night/waiting`, { headers: { "x-night-key": "no" } });
    assert.equal(wrong.status, 403);
    const asked = await fetch(`${base}/posts/night/waiting`, {
      headers: { "x-night-key": nightKey },
    });
    const list = (await asked.json()) as {
      waiting: { id: string; platform: string; pieces: string[]; post: string }[];
    };
    assert.deepEqual(
      list.waiting.map((w) => w.platform),
      ["facebook"],
    );
    const fb = list.waiting[0];
    assert.match(fb?.pieces[0] ?? "", /^Community gardens/);
    const told = await fetch(`${base}/posts/night/done`, {
      method: "POST",
      headers: { "x-night-key": nightKey, "content-type": "application/json" },
      body: JSON.stringify({ id: fb?.id, ok: true, link: "https://stand-in.example/fb/1" }),
    });
    assert.deepEqual(await told.json(), { ok: true, why: "" });
    const twice = await fetch(`${base}/posts/night/done`, {
      method: "POST",
      headers: { "x-night-key": nightKey, "content-type": "application/json" },
      body: JSON.stringify({ id: fb?.id, ok: true, link: "" }),
    });
    assert.deepEqual(await twice.json(), { ok: false, why: "not waiting" });
    const after = await open(base, ada, to);
    assert.match(after, /<a href="https:\/\/stand-in\.example\/fb\/1"[^>]*>\s*Facebook/);
    assert.doesNotMatch(after, /waiting for tonight/);

    // Pictures go too (LNP49): both to Mastodon, only the small one to Bluesky (it refuses
    // pictures over 1 MB, and the page says so), and the night program gets both with its key.
    const png = (size: number) => {
      const bytes = new Uint8Array(size);
      bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      return new Blob([bytes], { type: "image/png" });
    };
    const withPictures = new FormData();
    withPictures.append("type", "subject");
    withPictures.append("title", "Garden pictures");
    withPictures.append("body", "<p>Beds are in.</p>");
    for (const p of ["mastodon", "bluesky", "facebook"]) withPictures.append("also_to", p);
    withPictures.append("pictures", png(200), "small.png");
    withPictures.append("pictures", png(1100000), "big.png");
    const made = await fetch(`${base}/posts/new`, {
      method: "POST",
      redirect: "manual",
      headers: { cookie: cookie(ada) },
      body: withPictures,
    });
    const picTo = made.headers.get("location") ?? "";
    assert.match(picTo, /^\/posts\/\w+$/);
    let picPage = "";
    for (let i = 0; i < 40 && (picPage.match(/share-out-sent/g) ?? []).length < 2; i++) {
      await new Promise((r) => setTimeout(r, 100));
      picPage = await open(base, ada, picTo);
    }
    assert.match(picPage, /stand-in\.example\/mastodon\/\d+\/with-2-pictures/);
    assert.match(picPage, /stand-in\.example\/bluesky\/\d+\/with-1-pictures/);
    assert.match(picPage, /Bluesky<\/a>\s*\(1 picture was too big for Bluesky\)/);
    const nightList = (await (
      await fetch(`${base}/posts/night/waiting`, { headers: { "x-night-key": nightKey } })
    ).json()) as { waiting: { platform: string; pictures: string[] }[] };
    assert.deepEqual(
      nightList.waiting.map((w) => `${w.platform} ${w.pictures.length}`),
      ["facebook 2"],
    );
    const firstPic = nightList.waiting[0]?.pictures[0] ?? "";
    assert.match(firstPic, /^\/posts\/night\/picture\/\S+$/);
    const noKey = await fetch(base + firstPic);
    assert.equal(noKey.status, 403);
    const gotPic = await fetch(base + firstPic, { headers: { "x-night-key": nightKey } });
    assert.equal(gotPic.headers.get("content-type"), "image/png");
    assert.equal((await gotPic.arrayBuffer()).byteLength, 200);
  } finally {
    await db.close();
    await rig.stop();
  }
});
