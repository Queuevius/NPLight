// Presses every button on the admin Button Images page (the old dashboard over the
// button_images table): opens it, makes a record, opens its page, edits it, and Destroys it,
// checking each step.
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

function noteOf(to: string): string {
  return decodeURIComponent(to.split("note=")[1] ?? "");
}

test("the admin Button Images page works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ann = await join(base, "ann");
    const ben = await join(base, "ben");

    // Not for everyone.
    assert.equal(
      (await fetch(`${base}/admin/button-images`, { headers: { cookie: cookie(ben) } })).status,
      404,
    );
    const annId = (
      await db.sql<
        { person_id: string }[]
      >`select person_id from accounts_people where name = 'ann'`
    )[0]?.person_id;
    assert.ok(await setLevel(db, annId ?? "", "admin"));

    // The list opens with the New button image button.
    let page = await open(base, ann, "/admin/button-images");
    assert.match(page, /<h1>Button Images<\/h1>/);
    assert.match(page, />New button image</);

    // The New form makes a record.
    page = await open(base, ann, "/admin/button-images/new");
    assert.match(page, />Page name</);
    assert.match(page, />Avatar</);
    let to = await send(base, ann, "/admin/button-images/new", {
      name: "Join button",
      page_name: "home",
    });
    assert.equal(noteOf(to), "Button image was successfully created.");

    // The list shows it, and its page opens.
    page = await open(base, ann, "/admin/button-images");
    assert.match(page, />Join button</);
    assert.match(page, />home</);
    const rowId = (page.match(/href="\/admin\/button-images\/([0-9a-z]{26})"/) ?? [])[1] ?? "";
    assert.ok(rowId !== "", "the row has a page");
    page = await open(base, ann, `/admin/button-images/${rowId}`);
    assert.match(page, /Show Join button/);

    // The Edit form changes it.
    page = await open(base, ann, `/admin/button-images/${rowId}/edit`);
    assert.match(page, />Update Button image</);
    to = await send(base, ann, `/admin/button-images/${rowId}`, {
      name: "Join now",
      page_name: "home",
    });
    assert.equal(noteOf(to), "Button image was successfully updated.");
    page = await open(base, ann, `/admin/button-images/${rowId}`);
    assert.match(page, /Show Join now/);

    // The old address opens the list here.
    const old = await fetch(`${base}/admin/button_images`, {
      headers: { cookie: cookie(ann), "x-np-old-address": "/admin/button_images" },
    });
    assert.equal(old.status, 200);
    assert.match(await old.text(), /<h1>Button Images<\/h1>/);

    // Destroy removes it.
    to = await send(base, ann, `/admin/button-images/${rowId}/destroy`, {});
    assert.equal(noteOf(to), "Button image was successfully destroyed.");
    page = await open(base, ann, "/admin/button-images");
    assert.doesNotMatch(page, />Join now</);
  } finally {
    await db.close();
    await rig.stop();
  }
});
