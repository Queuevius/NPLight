// Uses the Settings page the way people would: every kind of notice in its own row, Save
// Changes, Set all, a row turned Off really stopping those notices, the daily email time, the
// account part, and the signed-in devices with Sign out and sign-out-on-close.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { startRig } from "../tools/rig.ts";
import { openDatabase } from "../src/core/db/offers.ts";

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

test("the Settings page keeps each person's notice choices", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const ben = await join(base, "ben");
    const [row] = await db.sql<{ person_id: string }[]>`
      select person_id from accounts_people where name = 'ben'
    `;
    const benId = row?.person_id ?? "";

    // The sidebar's Settings opens the page at the old address.
    let page = await open(base, ben, "/wall");
    assert.match(page, /href="\/users\/edit"/);
    page = await open(base, ben, "/users/edit");
    assert.match(page, /Your Updates/);
    assert.match(page, /Notification only/);
    assert.match(page, /Someone sends you a friend request/);
    assert.match(page, /Posts you track/);
    assert.match(page, /Someone awards you time credit/);
    assert.match(page, /Set every row to/);
    assert.match(page, /Daily email at/);
    assert.match(page, /Signed-in devices/);
    assert.match(page, /\(this device\)/);
    assert.match(page, /Provide Feedback/);

    // Friend requests Off: Ada's request reaches Ben's friend requests but not his bell.
    let to = await send(base, ben, "/notifications/settings", {
      "how:friend-request": "off",
      "how:messages": "off",
      daily_at: "07:30",
    });
    page = await open(base, ben, to);
    assert.match(page, /Your settings have been saved/);
    assert.match(page, /value="07:30"/);
    assert.match(page, /<option value="off" selected="">Off<\/option>/);
    await send(base, ada, "/messages/add", { to: benId, note: "Hi Ben" });
    page = await open(base, ben, "/notifications");
    assert.doesNotMatch(page, /ada has send a Friend Request/);
    page = await open(base, ben, "/messages/requests");
    assert.match(page, /ada/);
    // Messages cannot be turned Off: they always show at the message icon.
    const [m] = await db.sql<{ how: string }[]>`
      select how from notifications_choices where person_id = ${benId} and kind = 'messages'
    `;
    assert.equal(m?.how, "bell");

    // Set all: every row takes the one choice.
    await send(base, ben, "/notifications/settings", { all: "daily" });
    const rows = await db.sql<{ how: string }[]>`
      select how from notifications_choices where person_id = ${benId}
    `;
    assert.ok(rows.length > 15);
    assert.ok(rows.every((r) => r.how === "daily"));

    // Time zone: picked, kept, with the time there shown beside it.
    page = await open(base, ben, "/users/edit");
    assert.match(page, /Your time zone/);
    assert.match(page, /Right now there: \d{1,2}:\d\d [AP]M/);
    to = await send(base, ben, "/notifications/settings", { tz: "America/Los_Angeles" });
    page = await open(base, ben, to);
    assert.match(page, /<option value="America\/Los_Angeles" selected="">/);
    assert.match(page, /value="07:30"/);

    // Keep signed in: this device's session then runs for years.
    const keep = /action="\/accounts\/devices\/([0-9a-z]+)\/keep"/.exec(page)?.[1] ?? "";
    assert.ok(keep !== "");
    to = await send(base, ben, `/accounts/devices/${keep}/keep`, { on: "yes" });
    page = await open(base, ben, to);
    assert.match(page, /Kept signed in/);
    assert.match(page, /Stop keeping signed in/);
    const [kept] = await db.sql<{ expires_at: Date }[]>`
      select expires_at from auth_sessions where device_id = ${keep}
    `;
    assert.ok((kept?.expires_at.getTime() ?? 0) > Date.now() + 5 * 365 * 24 * 3600 * 1000);

    // Sign out when the browser closes: saved and shown ticked.
    to = await send(base, ben, "/accounts/sign-out-on-close", { on: "yes" });
    page = await open(base, ben, to);
    assert.match(page, /name="on" value="yes" checked/);

    // Back to my account goes to your own Wall.
    assert.match(page, /href="\/wall"[^>]*>\s*Back to my account/);

    // Nobody reaches someone else's Settings: an address naming Ada still shows Ben's own,
    // and Ben cannot keep or sign out Ada's device.
    const [arow] = await db.sql<{ person_id: string }[]>`
      select person_id from accounts_people where name = 'ada'
    `;
    page = await open(base, ben, `/users/edit?uuid=${arow?.person_id ?? ""}`);
    assert.match(page, /value="ben"/);
    assert.doesNotMatch(page, /value="ada"/);
    const [adaDevice] = await db.sql<{ id: string }[]>`
      select id from auth_devices where person_id = ${arow?.person_id ?? ""}
    `;
    await send(base, ben, `/accounts/devices/${adaDevice?.id ?? ""}/keep`, { on: "yes" });
    await send(base, ben, `/accounts/devices/${adaDevice?.id ?? ""}/sign-out`, {});
    const [still] = await db.sql<{ keep: boolean }[]>`
      select keep from auth_devices where id = ${adaDevice?.id ?? ""}
    `;
    assert.equal(still?.keep, false);
    page = await open(base, ada, "/users/edit");
    assert.match(page, /Your Updates/);

    // Signed out: sign in first.
    const r = await fetch(`${base}/users/edit`, { redirect: "manual" });
    assert.match(r.headers.get("location") ?? "", /^\/accounts\/sign-in(\?|$)/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
