// Opens posts by their numbers, the way people share them (/posts/48 on the old site), and
// checks the long ID still opens the same post.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { startRig } from "../tools/rig.ts";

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

async function post(base: string, p: Person, type: string, title: string, tags: string, more = {}) {
  const to = await send(base, p, "/posts/new", {
    type,
    parent: "",
    layer: "",
    title,
    body: title,
    tags,
    ...more,
  });
  return to.split("/").pop() ?? "";
}

test("posts have numbers in their addresses, and the long ID still opens them", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  try {
    const ada = await join(base, "ada");
    const first = await post(base, ada, "subject", "Clean rivers in Portland", "rivers");
    const second = await post(base, ada, "subject", "Bike lanes", "streets");
    // This copy is not joined to a network yet, so its own posts carry its mark: l1, l2.
    assert.match(first, /^l[0-9]+$/);
    assert.equal(second, `l${Number(first.slice(1)) + 1}`);
    const page = await open(base, ada, `/posts/${first}`);
    assert.ok(page.includes("Clean rivers in Portland"), "the number opens the post");
    assert.ok(page.includes(`href="/posts/${first}/edit"`), "links on the page use the number");
    const tagged = await open(base, ada, "/posts?tag=rivers");
    assert.ok(tagged.includes(`href="/posts/${first}"`), "cards link by number");
    // The long ID still works, and sends the reader on to the number.
    const form = await open(base, ada, `/posts/new?type=layer&parent=${first}`);
    const longId = /name="parent" value="([0-9a-z]{26})"/.exec(form)?.[1] ?? "";
    assert.equal(longId.length, 26);
    const r = await fetch(`${base}/posts/${longId}?lang=es`, { redirect: "manual" });
    assert.equal(r.status, 301);
    assert.equal(r.headers.get("location"), `/posts/${first}?lang=es`);
    const missing = await fetch(`${base}/posts/l999999`);
    assert.equal(missing.status, 404);
    // The other copy counts its own posts on its own.
    const bea = await join(rig.b.url, "bea");
    const other = await post(rig.b.url, bea, "subject", "Library hours", "books");
    assert.match(other, /^l[0-9]+$/);
  } finally {
    await rig.stop();
  }
});
