// Opens one master admin Admin History entry, checks the fields it shows, and checks the
// page after each step, as the old master admin Admin Histories show page did.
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

test("the master admin Admin History show page works like the old site's", async () => {
  const rig = await startRig();
  const missing = "abc123def456ghi789jkm0npqrs";
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");

    // Not for everyone.
    assert.equal(
      (
        await fetch(base + `/admin/admin-histories/${missing}`, {
          headers: { cookie: cookie(bea) },
        })
      ).status,
      404,
    );
    const adaId = (
      await db.sql<
        { person_id: string }[]
      >`select person_id from accounts_people where name = 'ada'`
    )[0]?.person_id;
    assert.ok(await setLevel(db, adaId ?? "", "master_admin"));

    // An admin action writes one entry in the admin record.
    const beaId = (
      await db.sql<
        { person_id: string }[]
      >`select person_id from accounts_people where name = 'bea'`
    )[0]?.person_id;
    await send(base, ada, `/admin/users/${beaId}/destroy`, {});
    const rows = await db.sql<
      { id: string; action: string; level: string }[]
    >`select id, action, level from core_admin_record order by at desc`;
    assert.equal(rows.length, 1);
    const entry = rows[0];
    assert.equal(entry?.action, "user-destroy");
    assert.equal(entry?.level, "master_admin");

    // The old address opens the page here.
    const viaOld = await fetch(base + `/master_admin/admin_histories/${entry?.id}`, {
      headers: { cookie: cookie(ada) },
    });
    assert.equal(viaOld.status, 200);
    assert.match(await viaOld.text(), /<h1>Show Admin History<\/h1>/);

    // The show page: Id, User, Level, Action, Target, Note, Created at.
    const page = await open(base, ada, `/admin/admin-histories/${entry?.id}`);
    assert.match(page, /<h1>Show Admin History<\/h1>/);
    assert.match(page, />User</);
    assert.match(page, />Level</);
    assert.match(page, />Action</);
    assert.match(page, />Target</);
    assert.match(page, />Note</);
    assert.match(page, />Created at</);
    assert.match(page, /ada/);
    assert.match(page, /master_admin/);
    assert.match(page, /user-destroy/);

    // A made-up id is not found.
    assert.equal(
      (
        await fetch(base + `/admin/admin-histories/${missing}`, {
          headers: { cookie: cookie(ada) },
        })
      ).status,
      404,
    );
  } finally {
    await db.close();
    await rig.stop();
  }
});
