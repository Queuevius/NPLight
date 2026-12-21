// The old site's return trip (LNP52): a post that lives on the old site is edited only there
// (a See on Needpedia Original button takes people there), and the old server's second
// program, with the bridge's key, reads this copy's own wiki posts and one post's words.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { startRig } from "../tools/rig.ts";
import { openDatabase } from "../src/core/db/offers.ts";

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

test("old-site posts are edited there, and this copy's wiki posts go back", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    await fetch(`${base}/bridge/old-site`, {
      method: "POST",
      body: JSON.stringify({ key: "wrong" }),
    });
    const keys = await db.sql<{ value: string }[]>`
      select value from bridge_state where name = 'key'`;
    const key = keys[0]?.value ?? "";
    const r = await fetch(`${base}/bridge/old-site`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ key, posts: [subject] }),
    });
    assert.equal(r.status, 200);

    // The old site's post: its Edit button goes to the old site, and editing here is refused.
    const ada = await join(base, "ada");
    const page = await (
      await fetch(`${base}/posts/9001`, { headers: { cookie: cookie(ada) } })
    ).text();
    assert.match(page, /o\.needpedia\.org\/posts\/9001"/);
    assert.match(page, /See on Needpedia Original/);
    assert.match(await (await fetch(`${base}/posts/9001`)).text(), /See on Needpedia Original/);
    const edit = await fetch(`${base}/posts/9001/edit`, {
      redirect: "manual",
      headers: { cookie: cookie(ada) },
    });
    assert.equal(edit.status, 303);
    const saved = await send(base, ada, "/posts/9001/edit", { title: "Mine now", body: "x" });
    assert.doesNotMatch(saved, /9001$/);
    assert.doesNotMatch(await (await fetch(`${base}/posts/9001`)).text(), /Mine now/);

    // A wiki post made here goes back; without the key, nothing.
    const to = await send(base, ada, "/posts/new", {
      type: "subject",
      parent: "",
      layer: "",
      title: "Clean air",
      body: "Air for everyone",
    });
    const number = to.split("/").pop() ?? "";
    assert.match(number, /^[a-z]+\d+$/);
    assert.equal((await fetch(`${base}/bridge/own-wiki`)).status, 403);
    const ask = async (path: string) =>
      (await (await fetch(base + path, { headers: { "x-bridge-key": key } })).json()) as {
        posts: { number: string; title: string; shown: boolean; updatedAt: string }[];
        owner?: unknown;
        title?: string;
      };
    const got = await ask("/bridge/own-wiki");
    const mine = got.posts.find((p) => p.number === number);
    assert.equal(mine?.title, "Clean air");
    assert.equal(mine?.shown, true);
    assert.match(JSON.stringify(got), /"name":"ada"/);
    assert.equal(
      got.posts.some((p) => p.number === "9001"),
      false,
    );
    const after = await ask(`/bridge/own-wiki?since=${mine?.updatedAt ?? ""}`);
    assert.equal(after.posts.length, 0);

    // One post's words, to send home.
    const words = await ask("/bridge/post-words?number=9001");
    assert.equal(words.title, "Clean water");
  } finally {
    await db.close();
    await rig.stop();
  }
});
