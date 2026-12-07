// Opens a Quick Share post the way a person would and checks it shows as the old site's does:
// the Subject-style page, "Quick Share Post", Back to the Quick Share search, no Problems
// button, its resource tags, and the "Edit Quick Share Post" page.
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

test("a Quick Share post's page works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  try {
    const ada = await join(base, "ada");
    const to = await send(base, ada, "/posts/new", {
      type: "quick",
      parent: "",
      layer: "",
      title: "a quick share about bikes",
      body: "Bikes are good",
      resource_tags: "bikes",
    });
    const quick = to.split("/").pop() ?? "";
    let page = await open(base, ada, `/posts/${quick}`);
    assert.match(page, />Quick Share Post</);
    assert.match(page, />A Quick Share About Bikes</);
    assert.match(page, /href="\/posts\?type=quick"[^>]*>Back/);
    assert.doesNotMatch(page, /title="Problems"/);
    assert.match(page, /#bikes/);
    page = await open(base, ada, `/posts/${quick}/edit`);
    assert.match(page, /Edit Quick Share Post/);
    page = await open(base, ada, "/posts?type=quick");
    assert.match(page, /a quick share about bikes/);
  } finally {
    await rig.stop();
  }
});
