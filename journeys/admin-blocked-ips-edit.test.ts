// Opens the admin Blocked IPs edit page, sends its form (the Update Blocked IP button) and
// checks the page after the step, as the old site's did.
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

test("the admin Blocked IPs edit page works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");
    const adaId =
      (
        await db.sql<
          { id: string }[]
        >`select person_id as id from accounts_people where name = 'ada'`
      )[0]?.id ?? "";
    assert.ok(await setLevel(db, adaId, "admin"));
    await db.sql`insert into moderation_blocked_ips (id, ip, note) values ('blockedone', '10.0.0.7', 'Spam')`;

    // The old address opens this page.
    let page = await open(base, ada, "/admin/blocked_ips/blockedone/edit");
    assert.match(page, /<h1>Edit Blocked IP /);
    assert.match(page, />Ip</);
    assert.match(page, />Note</);
    assert.match(page, /value="10\.0\.0\.7"/);
    assert.match(page, /value="Spam"/);
    assert.match(page, /Update Blocked IP/);
    assert.match(page, /Show Blocked IP/);

    // The Update Blocked IP button changes the address and the note.
    const to = await send(base, ada, "/admin/blocked_ips/blockedone", {
      ip: "10.0.0.9",
      note: "Spam again",
    });
    assert.match(decodeURIComponent(to), /Blocked IP was successfully updated/);
    const rows = await db.sql<{ ip: string; note: string }[]>`
      select ip, note from moderation_blocked_ips where id = 'blockedone'
    `;
    assert.equal(rows[0]?.ip, "10.0.0.9");
    assert.equal(rows[0]?.note, "Spam again");

    // The page shows the new values after the step.
    page = await open(base, ada, "/admin/blocked_ips/blockedone/edit");
    assert.match(page, /value="10\.0\.0\.9"/);
    assert.match(page, /value="Spam again"/);

    // An ordinary person cannot open the page.
    const denied = await fetch(`${base}/admin/blocked_ips/blockedone/edit`, {
      headers: { cookie: cookie(bea) },
    });
    assert.equal(denied.status, 404);
  } finally {
    await db.close();
    await rig.stop();
  }
});
