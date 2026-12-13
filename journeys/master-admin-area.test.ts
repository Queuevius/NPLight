// The Master Admin Area: its own page at the old address with its own menu, the Admin
// Histories list, and the Admin History on an admin's page, with needpedia.org's copied
// entries and NP Light's own admin record side by side. Checks the page after each step.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { startRig } from "../tools/rig.ts";
import { openDatabase } from "../src/core/db/offers.ts";
import { setLevel } from "../src/core/permissions/offers.ts";
import { newId } from "../src/core/ids/offers.ts";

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

async function open(
  base: string,
  p: Person,
  path: string,
): Promise<{ status: number; text: string }> {
  const r = await fetch(base + path, { headers: { cookie: cookie(p) } });
  return { status: r.status, text: await r.text() };
}

async function join(base: string, name: string): Promise<Person> {
  const p: Person = { jar: new Map() };
  const password = `Aa1!${randomBytes(18).toString("base64url")}`;
  await send(base, p, "/accounts/sign-up", {
    name,
    email: `${name}@example.org`,
    password,
    password_confirmation: password,
  });
  return p;
}

test("the Master Admin Area has its own page, menu and Admin History", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");
    await join(base, "cy");
    const idOf = async (name: string): Promise<string> =>
      (
        await db.sql<{ person_id: string }[]>`
          select person_id from accounts_people where name = ${name}`
      )[0]?.person_id ?? "";
    const adaId = await idOf("ada");
    const cyId = await idOf("cy");

    // Not for people who aren't master admins.
    assert.equal((await open(base, bea, "/master_admin")).status, 404);
    assert.equal((await open(base, bea, "/master_admin/admin_histories")).status, 404);
    assert.ok(await setLevel(db, await idOf("bea"), "admin"));
    assert.equal((await open(base, bea, "/master_admin")).status, 404);
    const beaMenu = (await open(base, bea, "/admin")).text;
    assert.match(beaMenu, /href="\/admin">Admin Area</);
    assert.doesNotMatch(beaMenu, /href="\/master_admin">Master Admin Area</);
    assert.ok(await setLevel(db, adaId, "master_admin"));

    // The account menu has both areas for a master admin.
    const home = (await open(base, ada, "/")).text;
    assert.match(home, /href="\/master_admin">Master Admin Area</);
    assert.match(home, /href="\/admin">Admin Area</);

    // The Admin Area keeps the admin links only.
    const area = (await open(base, ada, "/admin")).text;
    assert.match(area, /<h1>Admin Area<\/h1>/);
    assert.match(area, /href="\/admin\/users"/);
    assert.doesNotMatch(area, /\/master_admin\/guests/);

    // The Master Admin Area at its old address: its menu, then the Users list.
    const master = await open(base, ada, "/master_admin");
    assert.equal(master.status, 200);
    assert.match(master.text, /Back to App/);
    for (const href of [
      "/master_admin/admin_histories",
      "/master_admin/settings",
      "/master_admin/webhooks",
    ]) {
      assert.ok(master.text.includes(`href="${href}"`), href);
    }
    assert.match(master.text, /<h1>Users<\/h1>/);
    assert.match(master.text, /cy@example\.org/);

    // Each menu link opens a page.
    const links =
      [...master.text.matchAll(/<nav class="row admin-menu"[\s\S]*?<\/nav>/g)][0]?.[0] ?? "";
    const hrefs = [...links.matchAll(/href="([^"]+)"/g)].map((m) => m[1] ?? "");
    assert.ok(hrefs.length > 30);
    for (const href of hrefs) {
      assert.equal((await open(base, ada, href)).status, 200, href);
    }

    // A master-only page goes back to the Master Admin Area.
    assert.match(
      (await open(base, ada, "/master_admin/announcements")).text,
      /href="\/master_admin">Master Admin Area</,
    );

    // An admin action here goes in the admin record; old entries are copied in by the tool.
    await send(base, ada, `/admin/users/${cyId}/comment_user`, { comment: "checked" });
    const oldId = newId();
    await db.sql`
      insert into admin_old_histories (id, old_number, person_id, action, target_type, target_id,
        message, ip_address, lead, link_text, link_href, tail, at, updated_at)
      values (${oldId}, 77, ${adaId}, 'Show', 'User', '5', 'Admin looked at a user profile',
        '10.0.0.9', 'as Admin looked at a user profile', 'cy', ${`/posts/feed?uuid=${cyId}`}, '',
        '2024-03-01T10:00:00Z', '2024-03-01T10:00:00Z')`;
    await assert.rejects(db.sql`update admin_old_histories set message = 'x' where id = ${oldId}`);
    await assert.rejects(db.sql`delete from admin_old_histories where id = ${oldId}`);

    // The Admin History on the admin's page: newest first, old and new together.
    const mine = (await open(base, ada, `/admin/users/${adaId}`)).text;
    assert.match(mine, /<h2 class="center">Admin History<\/h2>/);
    assert.ok(mine.includes(`href="/master_admin/user_ai_histories/show?user_id=${adaId}"`));
    assert.equal(
      (await open(base, ada, `/master_admin/user_ai_histories/show?user_id=${adaId}`)).status,
      200,
    );
    assert.match(mine, /user comment/);
    assert.match(mine, /as Admin looked at a user profile/);
    assert.match(mine, /Admin iP:<\/strong> 10\.0\.0\.9/);
    assert.match(mine, /March 1, 2024 10:00 AM/);
    assert.ok(mine.indexOf("user comment") < mine.indexOf("looked at a user profile"));
    // An admin who is not a master admin doesn't see it.
    assert.doesNotMatch((await open(base, bea, `/admin/users/${adaId}`)).text, /Admin History/);

    // Five a page.
    for (let n = 0; n < 5; n++) {
      await db.sql`
        insert into admin_old_histories (id, old_number, person_id, action, target_type,
          target_id, message, lead, link_text, at, updated_at)
        values (${newId()}, ${100 + n}, ${adaId}, 'Update', 'Post', '9', 'Admin Updated Post',
          'Update a', 'Post doesn''t exist anymore', '2023-01-01T00:00:00Z', '2023-01-01T00:00:00Z')`;
    }
    const first = (await open(base, ada, `/admin/users/${adaId}`)).text;
    assert.match(first, new RegExp(`href="/admin/users/${adaId}\\?page=2"`));
    const second = (await open(base, ada, `/admin/users/${adaId}?page=2`)).text;
    assert.match(second, /Post doesn&#39;t exist anymore|Post doesn't exist anymore/);

    // The Admin Histories list at its old address, and the show page for an old entry.
    const list = (await open(base, ada, "/master_admin/admin_histories")).text;
    assert.match(list, /<h1>Admin Histories<\/h1>/);
    assert.match(list, />77</);
    assert.match(list, /comment/);
    const show = (await open(base, ada, `/master_admin/admin_histories/${oldId}`)).text;
    assert.match(show, /<h1>Show Admin History<\/h1>/);
    assert.match(show, />Ip address</);
    assert.match(show, />Target type</);
    assert.match(show, /10\.0\.0\.9/);
    assert.match(show, /href="\/master_admin">Master Admin Area</);
  } finally {
    await db.close();
    await rig.stop();
  }
});
