// Fediverse likes and replies. Anna on copy A (standing in for Mastodon) follows Bob on copy B.
// Her vyybes on his post in her Fediverse feed reach copy B as likes with their emoji: Bob's
// post shows them, a second vyybe changes nothing there, taking the first back sends the next
// one's emoji instead, and taking the last back takes the like away. Her reply reaches Bob's
// post as a comment by @anna@ copy A, and Bob is told. A picture on Bob's post reaches Anna's
// feed. When Anna deletes her account, copy B hears of it and her reply goes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { connectCopies, startRig } from "../tools/rig.ts";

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
    email: `${name.replace(/\W/g, "").toLowerCase()}@example.org`,
    password: `Aa1!${randomBytes(18).toString("base64url")}`,
  });
  return p;
}

// Opens a page until WANTED is true of it (some things arrive a few seconds later).
async function until(base: string, p: Person, path: string, wanted: (page: string) => boolean) {
  let page = "";
  // Up to 90 seconds: under the gate's load a delivery can fail once and be sent again later.
  for (let i = 0; i < 180; i++) {
    page = await open(base, p, path);
    if (wanted(page)) return page;
    await new Promise((r) => setTimeout(r, 500));
  }
  return page;
}

const UPDOOT = String.fromCodePoint(128077);
const LOVE = String.fromCodePoint(10084, 65039);
const STAR = String.fromCodePoint(9733);

test("fediverse likes and replies, as Tony asked", async () => {
  const rig = await startRig();
  await connectCopies(rig);
  const a = rig.a.url;
  const b = rig.b.url;
  const aHost = new URL(a).host;
  const bHost = new URL(b).host;
  try {
    const anna = await join(a, "anna");
    const bob = await join(b, "bob");

    const to = await send(a, anna, "/fediverse", { account: `bob@${bHost}` });
    assert.match(decodeURIComponent(to), /Follow request sent/);
    const made = await send(b, bob, "/posts/new", {
      type: "subject",
      parent: "",
      layer: "",
      title: "Community garden",
      body: "Let us plant a garden on 49th",
    });
    const number = made.split("/").pop() ?? "";
    // The first bytes of a PNG picture are all the site checks.
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const fd = new FormData();
    for (const [k, v] of Object.entries({ type: "subject", parent: "", layer: "" })) fd.set(k, v);
    fd.set("title", "Garden photo");
    fd.set("body", "Here is the spot");
    fd.set("pictures", new Blob([png], { type: "image/png" }), "spot.png");
    await fetch(`${b}/posts/new`, {
      method: "POST",
      redirect: "manual",
      headers: { cookie: cookie(bob) },
      body: fd,
    });

    // Bob's post reaches Anna's feed with a Vyybe Meter and a reply box under it.
    // Both posts first: the newer one sits on top, so the buttons are picked after the title
    // of the one this test likes (picking the first on the page liked the photo now and then).
    let feed = await until(
      a,
      anna,
      "/fediverse/feed",
      (p) => p.includes("Community garden") && p.includes("Garden photo"),
    );
    const found = /\/reactions\/vyybe\/far\/([0-9a-f]{26})\/updoot/.exec(
      feed.slice(feed.indexOf("Community garden")),
    );
    assert.ok(found, "a vyybe button under the post");
    const id = found[1] ?? "";
    assert.match(feed, new RegExp(`action="/fediverse/reply/${id}"`), "a reply box");
    feed = await until(a, anna, "/fediverse/feed", (p) => p.includes("Garden photo"));
    assert.match(
      feed,
      new RegExp(`<img src="${b}/posts/picture/[0-9a-z]{26}"`),
      "the picture came",
    );

    // A vyybe goes to copy B as a like with its emoji.
    const back = { back: "/fediverse/feed" };
    await send(a, anna, `/reactions/vyybe/far/${id}/updoot`, back);
    const post = `/posts/${number}`;
    let page = await until(b, bob, post, (p) => p.includes("From the Fediverse"));
    assert.match(page, new RegExp(`${STAR} 1 like<`), "one like shows");
    assert.ok(page.includes(`${UPDOOT} 1`), "with the vyybe's emoji");
    feed = await open(a, anna, "/fediverse/feed");
    assert.match(feed, /vyybe mine/, "Anna sees her vyybe as hers");

    // A second vyybe is still one like; taking the first back sends the second's emoji.
    await send(a, anna, `/reactions/vyybe/far/${id}/love`, back);
    await send(a, anna, `/reactions/vyybe/far/${id}/updoot`, back);
    page = await until(b, bob, post, (p) => p.includes(`${LOVE} 1`));
    assert.ok(page.includes(`${LOVE} 1`), "the like now carries the next emoji");
    assert.ok(!page.includes(`${UPDOOT} 1`), "the old emoji went");
    assert.match(page, new RegExp(`${STAR} 1 like<`), "still one like");

    // Taking the last vyybe back takes the like away.
    await send(a, anna, `/reactions/vyybe/far/${id}/love`, back);
    page = await until(b, bob, post, (p) => !p.includes("From the Fediverse"));
    assert.ok(!page.includes("From the Fediverse"), "no likes left");

    // A reply reaches Bob's post as a comment, and Bob is told.
    const replied = await send(a, anna, `/fediverse/reply/${id}`, {
      back: "/fediverse/feed",
      body: "Count me in for the garden",
    });
    assert.match(replied, /reply=sent/, "the reply was sent");
    page = await until(b, bob, post, (p) => p.includes("Count me in for the garden"));
    assert.ok(page.includes("Count me in for the garden"), "the reply shows as a comment");
    assert.ok(page.includes(`@anna@${aHost}`), "by Anna's fediverse address");
    const told = await open(b, bob, "/notifications");
    assert.ok(told.includes(`@anna@${aHost} replied from the Fediverse`), "Bob is told");

    // Anna deletes her account: copy B hears of it and her reply goes.
    await send(a, anna, "/accounts/delete", {});
    page = await until(b, bob, post, (p) => !p.includes("Count me in for the garden"));
    assert.ok(!page.includes("Count me in for the garden"), "her reply went with her account");
  } finally {
    await rig.stop();
  }
});
