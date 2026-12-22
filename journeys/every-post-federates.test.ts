// Every public post federates. On copy B, Bob Smith (a name with a space and capitals, as most
// people's are) gets the fediverse address bob_smith, and the page says so. Anna on copy A
// follows him and follows all of copy B through its site group account. Bob's and Cara's
// public posts reach Anna's feed by themselves; a private post never does. Bob's outbox lists
// his public posts, a post's address gives the post itself to servers that ask, and an edit
// and a delete reach Anna's feed too.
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

// Makes a Subject and gives its number.
async function subject(base: string, p: Person, title: string, body: string, more = {}) {
  const to = await send(base, p, "/posts/new", {
    type: "subject",
    parent: "",
    layer: "",
    title,
    body,
    ...more,
  });
  return to.split("/").pop() ?? "";
}

// Opens Anna's feed until WANTED is true of it (posts are sent every few seconds).
async function feedUntil(a: string, anna: Person, wanted: (page: string) => boolean) {
  let page = "";
  for (let i = 0; i < 60; i++) {
    page = await open(a, anna, "/fediverse/feed");
    if (wanted(page)) return page;
    await new Promise((r) => setTimeout(r, 500));
  }
  return page;
}

const AP = { accept: "application/activity+json" };

test("every public post federates, as Tony asked", async () => {
  const rig = await startRig();
  await connectCopies(rig);
  const a = rig.a.url;
  const b = rig.b.url;
  const bHost = new URL(b).host;
  try {
    const anna = await join(a, "anna");
    const bob = await join(b, "Bob Smith");
    const cara = await join(b, "cara");

    // Bob's address, and the whole site's, are on his Fediverse page.
    let page = await open(b, bob, "/fediverse");
    assert.ok(page.includes(`@bob_smith@${bHost}`), "Bob's address shows");
    assert.ok(page.includes(`@localhost@${bHost}`), "the site's group address shows");

    let to = await send(a, anna, "/fediverse", { account: `bob_smith@${bHost}` });
    assert.equal(decodeURIComponent(to), `/posts?note=Follow request sent to @bob_smith@${bHost}`);
    to = await send(a, anna, "/fediverse", { account: `localhost@${bHost}` });
    assert.match(decodeURIComponent(to), /Follow request sent/);
    page = await open(a, anna, "/fediverse");
    assert.equal((page.match(/pill-active">Active</g) ?? []).length, 2, "both said yes");

    const rivers = await subject(b, bob, "Clean rivers", "Rivers need help #water");
    await subject(b, cara, "Bike lanes", "More bike lanes on 50th");
    await subject(b, bob, "Secret plans", "Nobody else sees this", { private: "yes" });
    assert.match(rivers, /^l\d+$/, "copy B's own post number");

    page = await feedUntil(a, anna, (p) => p.includes("Clean rivers") && p.includes("Bike lanes"));
    assert.match(page, /Clean rivers/, "Bob's post came by itself");
    assert.match(page, /Rivers need help #water/);
    assert.match(page, /Author: <strong>@bob_smith<\/strong>/);
    assert.match(page, /Bike lanes/, "Cara's post came through the site's group account");
    assert.match(page, /Author: <strong>@cara<\/strong>/);
    assert.doesNotMatch(page, /Secret plans/, "a private post never goes out");

    // Bob's outbox lists his public posts as pages with titles; the private one isn't there.
    const actor = (await (await fetch(`${b}/users/bob_smith`, { headers: AP })).json()) as {
      name: string;
      outbox: string;
    };
    assert.equal(actor.name, "Bob Smith");
    const outbox = (await (await fetch(actor.outbox, { headers: AP })).json()) as {
      first?: string;
      orderedItems?: unknown[];
    };
    const items =
      outbox.orderedItems ??
      (
        (await (await fetch(outbox.first ?? "", { headers: AP })).json()) as {
          orderedItems: unknown[];
        }
      ).orderedItems;
    const listed = JSON.stringify(items);
    assert.match(listed, /Clean rivers/);
    assert.match(listed, /"Page"/);
    assert.doesNotMatch(listed, /Secret plans/);

    // The post's own address gives the post to servers, and the page to people.
    const object = (await (await fetch(`${b}/posts/${rivers}`, { headers: AP })).json()) as {
      type: string;
      name: string;
      attributedTo: string;
      tag: { name: string }[];
    };
    assert.equal(object.type, "Page");
    assert.equal(object.name, "Clean rivers");
    assert.equal(object.attributedTo, `${b}/users/bob_smith`);
    assert.deepEqual(
      object.tag.map((t) => t.name),
      ["#water"],
    );
    const html = await (await fetch(`${b}/posts/${rivers}`)).text();
    assert.match(html, /<html/i, "a browser still gets the page");

    // An edit reaches the feed as a change, and a delete takes the post away.
    await send(b, bob, `/posts/${rivers}/edit`, {
      title: "Clean rivers",
      body: "Rivers are getting cleaner #water",
      tags: "",
      resource_tags: "",
    });
    page = await feedUntil(a, anna, (p) => p.includes("Rivers are getting cleaner"));
    assert.match(page, /Rivers are getting cleaner/, "the change came");
    assert.doesNotMatch(page, /Rivers need help/, "changed, not added again");

    await send(b, bob, `/posts/${rivers}/delete`, { back: "/posts" });
    page = await feedUntil(a, anna, (p) => !p.includes("Clean rivers"));
    assert.doesNotMatch(page, /Clean rivers/, "the delete came");
    assert.match(page, /Bike lanes/, "other posts stay");
  } finally {
    await rig.stop();
  }
});
