// Presses every button on the admin Users page (the search box, each row's own page, Edit,
// Destroy, New user) and checks each one does what the old site's admin dashboard did.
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

test("the admin Users page works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  const idOf = async (n: string) =>
    (await db.sql<{ person_id: string }[]>`
      select person_id from accounts_people where name = ${n}`)[0]?.person_id ?? "";
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");
    const beaId = await idOf("bea");

    // Not for everyone.
    assert.equal((await fetch(base + "/admin/users", { headers: { cookie: cookie(bea) } })).status, 404);
    const adaId = await idOf("ada");
    assert.ok(await setLevel(db, adaId, "admin"));

    // The Admin Area links the page.
    let page = await open(base, ada, "/admin");
    assert.match(page, /href="\/admin\/users">Users</);

    // The list: a search box, the columns, each row's own page, Edit and Destroy, New user.
    page = await open(base, ada, "/admin/users");
    assert.match(page, /<h1>Users<\/h1>/);
    assert.match(page, /placeholder="Search Users"/);
    assert.match(page, />Name</);
    assert.match(page, />Joined at</);
    assert.match(page, />Deleted</);
    assert.match(page, /href="\/admin\/users\/new">New user</);
    assert.match(page, /href="\/admin\/users\/[0-9a-z]{26}\/edit">Edit</);
    assert.match(page, /action="\/admin\/users\/[0-9a-z]{26}\/destroy"/);

    // The search box keeps only people whose name has the words.
    page = await open(base, ada, "/admin/users?search=bea");
    assert.match(page, />bea</);
    assert.doesNotMatch(page, />ada</);
    page = await open(base, ada, "/admin/users?search=zzz");
    assert.doesNotMatch(page, />bea</);

    // One person's page.
    page = await open(base, ada, `/admin/users/${beaId}`);
    assert.match(page, /Show bea/);
    assert.match(page, />Name</);
    assert.match(page, /href="\/admin\/users\/[0-9a-z]{26}\/edit">Edit bea</);

    // Edit changes the name.
    let to = await send(base, ada, `/admin/users/${beaId}`, { name: "bea two" });
    assert.match(decodeURIComponent(to), /User was successfully updated/);
    page = await open(base, ada, `/admin/users/${beaId}`);
    assert.match(page, /Show bea two/);

    // New user makes a person.
    to = await send(base, ada, "/admin/users/new", { name: "cee" });
    assert.match(decodeURIComponent(to), /User was successfully created/);
    page = await open(base, ada, "/admin/users");
    assert.match(page, />cee</);

    // Destroy ends the account, which stays in the list marked Deleted.
    to = await send(base, ada, `/admin/users/${beaId}/destroy`, {});
    assert.match(decodeURIComponent(to), /User was successfully destroyed/);
    page = await open(base, ada, `/admin/users/${beaId}`);
    assert.match(page, /Show bea two/);
    assert.match(page, />true</);
  } finally {
    await db.close();
    await rig.stop();
  }
});
