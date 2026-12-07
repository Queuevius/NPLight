// Opens a #tag the way a person would, and checks the page works like the old site's tag page:
// "Subjects", Add New subject, then one card per tagged post.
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

test("the tag page works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  try {
    const ada = await join(base, "ada");
    const id = await post(base, ada, "subject", "Clean rivers in Portland", "rivers, water");
    await post(base, ada, "subject", "Bike lanes", "streets");
    const page = await open(base, ada, "/posts?tag=rivers");
    assert.ok(page.includes("<b>Subjects</b>"), "Subjects heading, as on the old site");
    assert.ok(
      page.includes('href="/posts/new?type=subject">Add New subject</a>'),
      "Add New subject",
    );
    assert.ok(page.includes(`href="/posts/${id}"`), "the tagged post's card");
    assert.ok(page.includes("<b>Subject:</b>"), "the card says its kind");
    assert.ok(!page.includes("Bike lanes"), "posts without the tag stay out");
    const quick = await post(base, ada, "quick", "River cleanup kit", "", {
      resource_tags: "rivers",
    });
    const res = await open(base, ada, "/posts?resource=rivers");
    assert.ok(res.includes(`href="/posts/${quick}"`), "resource page");
    const both = await open(base, ada, "/posts?tag=RIVERS");
    assert.ok(both.includes(`href="/posts/${quick}"`), "resource tags show too, any capitals");
    const subject = await open(base, ada, `/posts/${id}`);
    assert.ok(subject.includes('href="/posts?tag=rivers"'), "the post's tags open the tag page");
  } finally {
    await rig.stop();
  }
});
