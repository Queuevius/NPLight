// The admin Blocked IP page: opens one blocked IP record, shows the old columns, and its
// Destroy removes the record. The old address /admin/blocked_ips/:id opens it too.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { startRig } from "../tools/rig.ts";
import { openDatabase } from "../src/core/db/offers.ts";
import { setLevel } from "../src/core/permissions/offers.ts";
import { newId, oldSiteId } from "../src/core/ids/offers.ts";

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

test("the admin Blocked IP page works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");

    const ipId = newId();
    await db.sql`
      insert into moderation_blocked_ips (id, ip_address, reason, at)
      values (${ipId}, '203.0.113.7', 'Spam from this address', now())`;

    // Not for everyone.
    assert.equal(
      (await fetch(base + `/admin/blocked_ips/${ipId}`, { headers: { cookie: cookie(bea) } }))
        .status,
      404,
    );
    const adaId = (
      await db.sql<
        { person_id: string }[]
      >`select person_id from accounts_people where name = 'ada'`
    )[0]?.person_id;
    assert.ok(await setLevel(db, adaId ?? "", "admin"));

    // The record's page: the old columns and the Destroy button.
    let page = await open(base, ada, `/admin/blocked_ips/${ipId}`);
    assert.match(page, /<h1>Show Blocked IP #/);
    assert.match(page, />Ip address</);
    assert.match(page, />203\.0\.113\.7</);
    assert.match(page, />Reason</);
    assert.match(page, />Spam from this address</);
    assert.match(page, />Created at</);
    assert.match(page, />Updated at</);
    assert.match(page, /href="\/admin\/blocked_ips\/[0-9a-z]{26}\/edit"/);
    assert.match(page, /action="\/admin\/blocked_ips\/[0-9a-z]{26}\/destroy"/);

    // Destroy removes the record.
    const to = await send(base, ada, `/admin/blocked_ips/${ipId}/destroy`, {});
    assert.match(decodeURIComponent(to), /Blocked IP was successfully destroyed/);
    assert.equal(
      (await fetch(base + `/admin/blocked_ips/${ipId}`, { headers: { cookie: cookie(ada) } }))
        .status,
      404,
    );
    const left = await db.sql<{ n: number }[]>`
      select count(*)::int as n from moderation_blocked_ips where id = ${ipId}`;
    assert.equal(left[0]?.n, 0);

    // An old number finds the record the import copied.
    const oldId = oldSiteId("blocked-ip", 7);
    await db.sql`
      insert into moderation_blocked_ips (id, ip_address, reason, at)
      values (${oldId}, '198.51.100.9', 'Old reason line', now())`;
    page = await open(base, ada, "/admin/blocked_ips/7");
    assert.match(page, /<h1>Show Blocked IP #/);
    assert.match(page, /Old reason line/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
