// Opens the master admin Users page, checks its columns and the people it shows, opens each
// person's page, sends each Destroy form, and checks the page after each step, as the old
// master admin Users list did.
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

test("the master admin Users page works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");
    await join(base, "cal");

    // Not for everyone.
    assert.equal(
      (await fetch(base + "/admin/users", { headers: { cookie: cookie(bea) } })).status,
      404,
    );
    const adaId = (
      await db.sql<
        { person_id: string }[]
      >`select person_id from accounts_people where name = 'ada'`
    )[0]?.person_id;
    assert.ok(await setLevel(db, adaId ?? "", "master_admin"));

    // The old address opens the page here.
    const viaOld = await fetch(base + "/master_admin/users", { headers: { cookie: cookie(ada) } });
    assert.equal(viaOld.status, 200);
    assert.match(await viaOld.text(), /<h1>Users<\/h1>/);

    // The list: Id, Name, Email, Level, Created at, newest first.
    let page = await open(base, ada, "/admin/users");
    assert.match(page, /<h1>Users<\/h1>/);
    assert.match(page, />Name</);
    assert.match(page, />Email</);
    assert.match(page, />Level</);
    assert.match(page, />Created at</);
    assert.match(page, /ada@example\.org/);
    assert.match(page, /bea@example\.org/);
    assert.match(page, /cal@example\.org/);
    assert.match(page, /master_admin/);

    // Each row links to that person's page.
    const ids = [...page.matchAll(/action="\/admin\/users\/([0-9a-z]{26})\/destroy"/g)].map(
      (m) => m[1] ?? "",
    );
    assert.equal(ids.length, 3);
    const one = await open(base, ada, `/admin/users/${ids[0]}`);
    assert.match(one, /<h1>Show /);
    assert.match(one, /Email/);

    // Destroy on one row removes that person from the list and says so.
    const to = await send(base, ada, `/admin/users/${ids[0]}/destroy`, {});
    assert.match(decodeURIComponent(to), /User was successfully destroyed\./);
    page = await open(base, ada, "/admin/users");
    const left = [...page.matchAll(/action="\/admin\/users\/([0-9a-z]{26})\/destroy"/g)];
    assert.equal(left.length, 2);

    // Destroy the rest; the list is empty.
    for (const id of ids.slice(1)) await send(base, ada, `/admin/users/${id}/destroy`, {});
    page = await open(base, ada, "/admin/users");
    assert.doesNotMatch(page, /ada@example\.org/);
    assert.doesNotMatch(page, /bea@example\.org/);
    assert.doesNotMatch(page, /cal@example\.org/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
