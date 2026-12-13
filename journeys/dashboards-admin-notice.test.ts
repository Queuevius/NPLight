// The master admin Admin Notices page (the old master_admin/admin_notices dashboard): a master
// admin opens it at the old address, sees the notices with their words, whether they are active
// and when they were made, and can make, change and destroy one. Only master admins see it.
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

test("the master admin Admin Notices page works like the old dashboard", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");

    // Only master admins see the list.
    assert.equal(
      (await fetch(`${base}/master_admin/admin_notices`, { headers: { cookie: cookie(bea) } }))
        .status,
      404,
    );
    const adaId = (
      await db.sql<
        { person_id: string }[]
      >`select person_id from accounts_people where name = 'ada'`
    )[0]?.person_id;
    assert.ok(await setLevel(db, adaId ?? "", "master_admin"));

    // The old address opens the list, with the old columns and a New button.
    let page = await open(base, ada, "/master_admin/admin_notices");
    assert.match(page, /<h1>Admin Notices<\/h1>/);
    assert.match(page, />Id</);
    assert.match(page, />Notice</);
    assert.match(page, />Active</);
    assert.match(page, />Created at</);
    assert.match(page, />Updated at</);
    assert.match(page, /New admin notice/);

    // The New form makes a notice.
    page = await open(base, ada, "/admin/notices/new");
    assert.match(page, /New Admin notice/);
    let to = await send(base, ada, "/admin/notices", {
      notice: "The site is read only today.",
      active: "yes",
    });
    assert.match(decodeURIComponent(to), /Admin notice was successfully created/);
    page = await open(base, ada, "/admin/notices");
    assert.match(page, /The site is read only today\./);
    assert.match(page, />true</);

    // A blank notice is refused.
    to = await send(base, ada, "/admin/notices", { notice: "  " });
    assert.match(decodeURIComponent(to), /Notice can't be blank/);

    // One notice's own page shows its words and switches.
    const id = (await db.sql<{ id: string }[]>`select id from admin_notices limit 1`)[0]?.id ?? "";
    assert.ok(id.length > 0);
    page = await open(base, ada, `/admin/notices/${id}`);
    assert.match(page, /Show Admin notice #/);
    assert.match(page, /The site is read only today\./);

    // The Edit form changes it.
    page = await open(base, ada, `/admin/notices/${id}/edit`);
    assert.match(page, /Edit Admin notice #/);
    to = await send(base, ada, `/admin/notices/${id}`, {
      notice: "The site is open again.",
      active: "",
    });
    assert.match(decodeURIComponent(to), /Admin notice was successfully updated/);
    page = await open(base, ada, `/admin/notices/${id}`);
    assert.match(page, /The site is open again\./);
    assert.match(page, />false</);

    // Destroy removes it.
    to = await send(base, ada, `/admin/notices/${id}/destroy`, {});
    assert.match(decodeURIComponent(to), /Admin notice was successfully destroyed/);
    page = await open(base, ada, "/admin/notices");
    assert.doesNotMatch(page, /The site is open again\./);

    // The master admin area links to the list.
    page = await open(base, ada, "/master_admin");
    assert.match(page, /href="\/master_admin\/admin_notices"/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
