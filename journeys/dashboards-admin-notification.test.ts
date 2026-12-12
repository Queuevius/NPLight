// Presses every button on the master admin Admin Notifications page (the old dashboard over
// the admin_notifications table): opens it, makes a notice, opens its page, edits it, and
// Destroys it, checking each step.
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

test("the master admin Admin Notifications page works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ann = await join(base, "ann");
    const ben = await join(base, "ben");

    // Not for everyone.
    assert.equal(
      (await fetch(`${base}/admin/admin_notifications`, { headers: { cookie: cookie(ben) } }))
        .status,
      404,
    );
    const annId = (
      await db.sql<
        { person_id: string }[]
      >`select person_id from accounts_people where name = 'ann'`
    )[0]?.person_id;
    assert.ok(await setLevel(db, annId ?? "", "master_admin"));

    // The list opens, empty, with the New admin notification button.
    let page = await open(base, ann, "/admin/admin_notifications");
    assert.match(page, /<h1>Admin Notifications<\/h1>/);
    assert.match(page, />New admin notification</);

    // The New form makes a notice.
    page = await open(base, ann, "/admin/admin_notifications/new");
    assert.match(page, /<h1>New Admin Notification<\/h1>/);
    assert.match(page, />Message</);
    assert.match(page, />User</);
    let to = await send(base, ann, "/admin/admin_notifications/new", {
      message: "Please review the new flags.",
      user: annId ?? "",
    });
    assert.equal(noteOf(to), "Admin notification was successfully created.");

    // The list shows the row: Id, Message, User, Created at, Updated at, Show, Edit, Destroy.
    page = await open(base, ann, "/admin/admin_notifications");
    assert.match(page, />Id</);
    assert.match(page, />Message</);
    assert.match(page, />User</);
    assert.match(page, />Created at</);
    assert.match(page, />Updated at</);
    assert.match(page, />Please review the new flags\./);
    assert.match(page, />Show</);
    assert.match(page, />Edit</);
    assert.match(page, />Destroy</);

    // One notice's page.
    const rowId =
      (page.match(/href="\/admin\/admin_notifications\/([0-9a-z]{26})"/) ?? [])[1] ?? "";
    assert.ok(rowId !== "", "the row has a page");
    page = await open(base, ann, `/admin/admin_notifications/${rowId}`);
    assert.match(page, /Show Admin Notification/);
    assert.match(page, />Please review the new flags\.</);

    // The Edit form changes it.
    page = await open(base, ann, `/admin/admin_notifications/${rowId}/edit`);
    assert.match(page, /Edit Admin Notification/);
    to = await send(base, ann, `/admin/admin_notifications/${rowId}`, {
      message: "Please review the new flags again.",
      user: annId ?? "",
    });
    assert.equal(noteOf(to), "Admin notification was successfully updated.");
    page = await open(base, ann, `/admin/admin_notifications/${rowId}`);
    assert.match(page, />Please review the new flags again\.</);

    // The old address opens the page here.
    const old = await fetch(`${base}/master_admin/admin_notifications`, {
      headers: { cookie: cookie(ann), "x-np-old-address": "/master_admin/admin_notifications" },
    });
    assert.equal(old.status, 200);
    assert.match(await old.text(), /<h1>Admin Notifications<\/h1>/);

    // Destroy removes it.
    to = await send(base, ann, `/admin/admin_notifications/${rowId}/destroy`, {});
    assert.equal(noteOf(to), "Admin notification was successfully destroyed.");
    page = await open(base, ann, "/admin/admin_notifications");
    assert.doesNotMatch(page, />Please review the new flags again\.</);
  } finally {
    await db.close();
    await rig.stop();
  }
});
