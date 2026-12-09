// Opens the master admin Announcements page, checks its columns and the announcements it
// shows, presses each Destroy, and checks the page after each step, as the old
// dashboards/announcement page did.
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

test("the master admin Announcements page works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    // The admins' announcements (the old site's master admin writes these).
    await db.sql`insert into notifications_announcements
      (id, announcement_type, name, description, published_at) values
      ('a0000000000000000000000001', 'new', 'Quick Share', 'Share a post in one step.',
        now() - interval '1 hour'),
      ('a0000000000000000000000002', 'fix', 'Search', 'Search is faster now.', now())`;
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");

    // Not for everyone.
    assert.equal(
      (await fetch(base + "/admin/announcements", { headers: { cookie: cookie(bea) } })).status,
      404,
    );
    const adaId = (
      await db.sql<
        { person_id: string }[]
      >`select person_id from accounts_people where name = 'ada'`
    )[0]?.person_id;
    assert.ok(await setLevel(db, adaId ?? "", "master_admin"));

    // The old address opens the page here.
    const viaOld = await fetch(base + "/master_admin/announcements", {
      headers: { cookie: cookie(ada) },
    });
    assert.equal(viaOld.status, 200);
    assert.match(await viaOld.text(), /<h1>Announcements<\/h1>/);

    // The list: Id, Type, Name, Description, Published at, newest first.
    let page = await open(base, ada, "/admin/announcements");
    assert.match(page, /<h1>Announcements<\/h1>/);
    assert.match(page, />Type</);
    assert.match(page, />Name</);
    assert.match(page, />Description</);
    assert.match(page, />Published at</);
    assert.match(page, /Quick Share/);
    assert.match(page, /Search is faster now\./);
    const names = [...page.matchAll(/<td>(Quick Share|Search)<\/td>/g)].map((m) => m[1]);
    assert.deepEqual(names, ["Search", "Quick Share"], "newest first");

    // Destroy on one announcement removes it and says so.
    const ids = [...page.matchAll(/action="\/admin\/announcements\/([0-9a-z]{26})\/destroy"/g)].map(
      (m) => m[1] ?? "",
    );
    assert.equal(ids.length, 2);
    const to = await send(base, ada, `/admin/announcements/${ids[0]}/destroy`, {});
    assert.match(decodeURIComponent(to), /Announcement was successfully destroyed\./);
    page = await open(base, ada, "/admin/announcements");
    assert.doesNotMatch(page, /Search is faster now\./);
    assert.match(page, /Quick Share/);

    // Destroy the last one; the list is empty.
    await send(base, ada, `/admin/announcements/${ids[1]}/destroy`, {});
    page = await open(base, ada, "/admin/announcements");
    assert.doesNotMatch(page, /Quick Share/);
    const left = await db.sql<
      { n: number }[]
    >`select count(*)::int as n from notifications_announcements`;
    assert.equal(left[0]?.n, 0);
  } finally {
    await db.close();
    await rig.stop();
  }
});
