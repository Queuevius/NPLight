// Opens the admin Blocked IPs page and presses every button and sends every form on it
// (Destroy on a row), checking the page after each step, as the old site's did.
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

test("the admin Blocked IPs page works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    // Two blocked addresses, as the old admin list held.
    await db.sql`insert into admin_blocked_ips (id, address, person_id) values ('b0000000000000000000000001', '10.0.0.1', null)`;
    await db.sql`insert into admin_blocked_ips (id, address, person_id) values ('b0000000000000000000000002', '10.0.0.2', null)`;
    const ada = await join(base, "ada");
    const adaId =
      (
        await db.sql<
          { id: string }[]
        >`select person_id as id from accounts_people where name = 'ada'`
      )[0]?.id ?? "";
    assert.ok(await setLevel(db, adaId, "admin"));

    // The old address opens this page.
    let page = await open(base, ada, "/admin/blocked_ips");
    assert.match(page, /<h1>Blocked IPs<\/h1>/);
    assert.match(page, />Id</);
    assert.match(page, />IP Address</);
    assert.match(page, />User</);
    assert.match(page, />Created at</);
    assert.match(page, /New blocked IP/);
    assert.match(page, /10\.0\.0\.1/);
    assert.match(page, /10\.0\.0\.2/);
    assert.match(page, /Edit/);
    assert.match(page, /Destroy/);

    // Destroy removes one blocked IP and comes back with the old notice.
    const to = await send(base, ada, "/admin/blocked_ips/b0000000000000000000000001/destroy", {});
    assert.match(decodeURIComponent(to), /Blocked IP was successfully destroyed/);
    page = await open(base, ada, "/admin/blocked_ips");
    assert.doesNotMatch(page, /10\.0\.0\.1/);
    assert.match(page, /10\.0\.0\.2/);
    assert.equal(
      (await db.sql<{ n: number }[]>`select count(*)::int as n from admin_blocked_ips`)[0]?.n,
      1,
    );
  } finally {
    await db.close();
    await rig.stop();
  }
});
