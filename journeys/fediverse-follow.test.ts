// Follows someone on another server the way a person would, on the old site's Follow from
// another site page: copy A's person follows copy B's person by their user@domain address,
// copy B says yes at once, and copy A's list shows them as Active.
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
    email: `${name}@example.org`,
    password: `Aa1!${randomBytes(18).toString("base64url")}`,
  });
  return p;
}

test("following someone on another server works like the old site's", async () => {
  const rig = await startRig();
  await connectCopies(rig);
  const a = rig.a.url;
  const b = rig.b.url;
  const bHost = new URL(b).host;
  try {
    const visitor = await fetch(`${a}/fediverse`, { redirect: "manual" });
    assert.match(
      visitor.headers.get("location") ?? "",
      /^\/accounts\/sign-in(\?|$)/,
      "signed-in people only",
    );

    const anna = await join(a, "anna");
    await join(b, "bob");
    let page = await open(a, anna, "/fediverse");
    assert.match(page, /Follow Someone from Another Server/);
    assert.match(page, /Enter their Fediverse address/);
    assert.match(page, /placeholder="username@domain.com"/);
    assert.match(page, /Send Follow Request/);
    assert.match(page, /href="\/posts"[^>]*>\s*Go Back/);
    assert.doesNotMatch(page, /People You Follow on Other Servers/, "no list before following");

    let to = await send(a, anna, "/fediverse", { account: "bob" });
    assert.match(decodeURIComponent(to), /format username@domain.com/);
    page = await open(a, anna, to);
    assert.match(page, /Please enter a valid Fediverse account/);

    to = await send(a, anna, "/fediverse", { account: `ghost@${bHost}` });
    assert.match(decodeURIComponent(to), /User @ghost@.* was not found on the Fediverse/);

    to = await send(a, anna, "/fediverse", { account: `@bob@${bHost}` });
    assert.equal(decodeURIComponent(to), `/posts?note=Follow request sent to @bob@${bHost}`);
    page = await open(a, anna, to);
    assert.match(page, /Follow request sent to @bob@/, "the note shows on the next page");

    page = await open(a, anna, "/fediverse");
    assert.match(page, /People You Follow on Other Servers/);
    assert.ok(page.includes(`${b}/users/bob`), "the followed account's address is listed");
    assert.match(page, /pill-active">Active</, "copy B said yes, so the follow is Active");
  } finally {
    await rig.stop();
  }
});
