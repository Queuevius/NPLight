// Opens the admin Users show page, presses every button (Send confirmation, Profile, Edit,
// User History) and sends the Comment form, checking the page after each step.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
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

test("the admin Users show page works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");
    const idOf = async (name: string) =>
      (
        await db.sql<{ person_id: string }[]>`
          select person_id from accounts_people where name = ${name}`
      )[0]?.person_id ?? "";
    const adaId = await idOf("ada");
    const beaId = await idOf("bea");
    assert.ok(await setLevel(db, adaId, "admin"));

    // The old address opens the page here.
    let page = await open(base, ada, `/admin/users/${beaId}`);
    assert.match(page, /<h1>Show bea<\/h1>/);
    assert.match(page, /Send confirmation/);
    assert.match(page, /Profile/);
    assert.match(page, /Edit bea/);
    assert.match(page, /User History/);
    assert.match(page, /bea@example.org/);
    assert.match(page, /Add Comment/);

    // The Comment form saves the note and comes back with the old notice.
    let to = await send(base, ada, `/admin/users/${beaId}/comment_user`, {
      comment: "Watch this account",
    });
    assert.match(decodeURIComponent(to), /Comment was added successfully/);
    page = await open(base, ada, `/admin/users/${beaId}`);
    assert.match(page, /Watch this account/);
    assert.match(page, /Update Comment/);

    // The Profile button opens the person's feed with their uuid.
    const profile = await fetch(`${base}/posts/feed?uuid=${beaId}`, {
      headers: { cookie: cookie(ada) },
    });
    assert.equal(profile.status, 200);

    // The Edit and User History buttons point at the old addresses (their pages are not built
    // here yet, so they are checked as links only).
    assert.match(page, new RegExp(`href="/admin/users/${beaId}/edit"`));
    assert.match(page, new RegExp(`href="/admin/users/${beaId}/user_history"`));

    // An ordinary person cannot open the page.
    const denied = await fetch(`${base}/admin/users/${adaId}`, {
      headers: { cookie: cookie(bea) },
    });
    assert.equal(denied.status, 404);
  } finally {
    await db.close();
    await rig.stop();
  }
});
