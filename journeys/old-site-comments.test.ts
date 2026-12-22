// Comments cross both ways between the old site and NP Light (LNP53): comments made here on
// the posts the old site keeps go there through the second program (GET /bridge/own-comments),
// old-site comments on this copy's posts come here through the bridge, and nothing loops.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { startRig } from "../tools/rig.ts";
import { openDatabase } from "../src/core/db/offers.ts";
import { oldSiteId } from "../src/core/ids/offers.ts";

type Person = { jar: Map<string, string> };
const cookie = (p: Person) => [...p.jar].map(([k, v]) => `${k}=${v}`).join("; ");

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

async function join(base: string, name: string): Promise<Person> {
  const p: Person = { jar: new Map() };
  await send(base, p, "/accounts/sign-up", {
    name,
    email: `${name}@example.org`,
    password: `Aa1!${randomBytes(18).toString("base64url")}`,
  });
  return p;
}

const at = "2026-11-04T03:45:16Z";
const olga = { id: 7001, uuid: "old-uuid-7001", name: "Old Olga" };
const subject = {
  id: 9001,
  post_type: "subject",
  title: "Clean water",
  html: "<div>Water for everyone</div>",
  created_at: at,
  updated_at: at,
  deleted_at: null,
  private: false,
  user: olga,
};

type Out = {
  id: string;
  postNumber: string;
  postHome: string;
  parentId: string | null;
  text: string;
  shown: boolean;
  updatedAt: string;
  person: { name: string };
};

test("comments cross both ways between the old site and NP Light, within seconds", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    await fetch(`${base}/bridge/old-site`, {
      method: "POST",
      body: JSON.stringify({ key: "wrong" }),
    });
    const key =
      (await db.sql<{ value: string }[]>`select value from bridge_state where name = 'key'`)[0]
        ?.value ?? "";
    const report = (body: object) =>
      fetch(`${base}/bridge/old-site`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ key, ...body }),
      });
    const ask = async (since = "") =>
      (
        (await (
          await fetch(`${base}/bridge/own-comments?since=${since}`, {
            headers: { "x-bridge-key": key },
          })
        ).json()) as { comments: Out[] }
      ).comments;

    // An old-site post with an old-site comment: it is marked as made there.
    const first = await report({
      posts: [subject],
      comments: [{ id: 8001, post_id: 9001, body: "Count me in", created_at: at, user: olga }],
    });
    assert.equal(first.status, 200);
    const far = await db.sql<{ from_far: string | null }[]>`
      select from_far from posts_comments where id = ${oldSiteId("comment", 8001)}`;
    assert.equal(far[0]?.from_far, "https://o.needpedia.org");
    assert.equal((await fetch(`${base}/bridge/own-comments`)).status, 403);
    assert.equal((await ask()).length, 0);

    // Comments made here on the old site's post go there, the reply under the old comment.
    const ada = await join(base, "ada");
    await send(base, ada, "/posts/9001/comment", { body: "Me too" });
    await send(base, ada, "/posts/9001/comment", {
      body: "Same here",
      parent: oldSiteId("comment", 8001),
    });
    const got = await ask();
    assert.equal(got.length, 2);
    assert.deepEqual(
      got.map((k) => [k.text, k.postNumber, k.postHome, k.shown]),
      [
        ["Me too", "9001", "https://o.needpedia.org", true],
        ["Same here", "9001", "https://o.needpedia.org", true],
      ],
    );
    assert.equal(got[1]?.parentId, oldSiteId("comment", 8001));
    assert.equal(got[0]?.person.name, "ada");
    const mark = got[1]?.updatedAt ?? "";
    assert.equal((await ask(mark)).length, 0);

    // Someone on the old site answers Ada: she is told here (LNP54); an old comment tells nobody.
    const told = async () => {
      const r = await fetch(`${base}/notifications`, { headers: { cookie: cookie(ada) } });
      return r.text();
    };
    assert.doesNotMatch(await told(), /Old Olga/);
    const answered = await report({
      comments: [
        {
          id: 8050,
          post_id: 9001,
          parent_lnp: got[0]?.id ?? "",
          body: "Welcome, Ada",
          created_at: new Date().toISOString(),
          user: olga,
        },
      ],
    });
    assert.equal(answered.status, 200);
    assert.match(await told(), /Old Olga replied to a comment on post Clean water/);

    // A comment here on a wiki post made here goes too.
    const to = await send(base, ada, "/posts/new", {
      type: "subject",
      parent: "",
      layer: "",
      title: "Clean air",
      body: "Air for everyone",
    });
    const number = to.split("/").pop() ?? "";
    await send(base, ada, `/posts/${number}/comment`, { body: "Starting a list" });
    const mine = await ask(mark);
    assert.equal(mine.length, 1);
    assert.equal(mine[0]?.postNumber, number);
    assert.equal(mine[0]?.postHome, base);

    // The old site answers it on its copy of that post: shown here, and never sent back.
    const answer = await report({
      comments: [
        {
          id: 8002,
          post_id: 687,
          post_url: `${base}/posts/${number}`,
          parent_lnp: mine[0]?.id,
          body: "Good start",
          created_at: at,
          user: olga,
        },
      ],
    });
    assert.equal(((await answer.json()) as { comments: number }).comments, 1);
    const page = await (await fetch(`${base}/posts/${number}`)).text();
    assert.match(page, /Good start/);
    const placed = await db.sql<{ parent_id: string | null }[]>`
      select parent_id from posts_comments where id = ${oldSiteId("comment", 8002)}`;
    assert.equal(placed[0]?.parent_id, mine[0]?.id);
    const later = mine[0]?.updatedAt ?? "";
    assert.equal((await ask(later)).length, 0);

    // Deleting here tells the old site to hide it.
    const own = await db.sql<{ id: string }[]>`
      select id from posts_comments where body = 'Me too'`;
    await send(base, ada, `/posts/9001/comment/${own[0]?.id ?? ""}/delete`, {});
    const gone = await ask(later);
    assert.equal(gone.length, 1);
    assert.equal(gone[0]?.shown, false);
    assert.equal(gone[0]?.text, "");

    // Comments the old site sent before the mark existed are found by their IDs.
    await db.sql`update posts_comments set from_far = null where id = ${oldSiteId("comment", 8001)}`;
    // The built posts file (journeys run where the site is built).
    const built = "../dist/rooms/posts/offers.js";
    const posts = (await import(built)) as {
      markOldComments: (d: unknown, most: number) => Promise<number>;
    };
    assert.equal(await posts.markOldComments(db, 10000), 1);
    const fill = await db.sql<{ from_far: string | null }[]>`
      select from_far from posts_comments where id = ${oldSiteId("comment", 8001)}`;
    assert.equal(fill[0]?.from_far, "https://o.needpedia.org");
    const ours = await db.sql<{ n: number }[]>`
      select count(*)::int as n from posts_comments where from_far is null`;
    assert.equal(ours[0]?.n, 3);

    // The held line (LNP53b): refused without the key, answered at once with an old count,
    // and woken within moments by a new comment.
    assert.equal((await fetch(`${base}/bridge/wait`)).status, 403);
    type Wait = { changed: boolean; count: string };
    const hold = async (count: string) =>
      (await (
        await fetch(`${base}/bridge/wait?count=${count}`, { headers: { "x-bridge-key": key } })
      ).json()) as Wait;
    const now = await hold("");
    assert.equal(now.changed, true);
    const started = Date.now();
    const line = hold(now.count);
    await new Promise((r) => setTimeout(r, 300));
    await send(base, ada, "/posts/9001/comment", { body: "Quick one" });
    const woke = await line;
    assert.equal(woke.changed, true);
    assert.ok(Date.now() - started < 5000, "woken within seconds");
    assert.notEqual(woke.count, now.count);
  } finally {
    await db.close();
    await rig.stop();
  }
});
