// Opens the admin New User page, sends its form (a good one and a few bad ones), and checks
// each step: the page, the new person, and the admin ticks only master admins may set.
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

async function sendPage(base: string, p: Person, path: string, form: Record<string, string>) {
  const r = await fetch(base + path, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded", cookie: cookie(p) },
    body: new URLSearchParams(form).toString(),
  });
  keep(p, r);
  return { to: r.headers.get("location") ?? "", page: await r.text() };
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

test("the admin New User page makes a person like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  const idOf = async (n: string) =>
    (
      await db.sql<{ person_id: string }[]>`
      select person_id from accounts_people where name = ${n}`
    )[0]?.person_id ?? "";
  const levelOf = async (id: string) =>
    (
      await db.sql<{ level: string }[]>`
      select level from core_levels where person_id = ${id}`
    )[0]?.level ?? "person";
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");

    // Not for everyone.
    assert.equal(
      (await fetch(`${base}/admin/users/new`, { headers: { cookie: cookie(bea) } })).status,
      404,
    );

    const adaId = await idOf("ada");
    assert.ok(await setLevel(db, adaId, "admin"));

    // The Admin Area links the page.
    let page = await open(base, ada, "/admin");
    assert.match(page, /href="\/admin\/users">Users</);

    // The form: its words, its boxes and its button.
    page = await open(base, ada, "/admin/users/new");
    assert.match(page, /<h1>New User<\/h1>/);
    assert.match(page, /name="name"/);
    assert.match(page, /name="email"/);
    assert.match(page, /name="password"/);
    assert.match(page, /name="password_confirmation"/);
    assert.match(page, />Create User</);
    // An admin (not master) sees no admin ticks.
    assert.doesNotMatch(page, /name="admin"/);
    assert.doesNotMatch(page, /name="master_admin"/);

    // A password that does not match is refused, with the old words.
    let sent = await sendPage(base, ada, "/admin/users/new", {
      name: "cara",
      email: "cara@example.org",
      password: "Aa1!aaaa",
      password_confirmation: "Aa1!bbbb",
    });
    assert.equal(sent.to, "");
    assert.match(sent.page, /Password confirmation doesn't match Password/);

    // A weak password is refused.
    sent = await sendPage(base, ada, "/admin/users/new", {
      name: "cara",
      email: "cara@example.org",
      password: "weak",
      password_confirmation: "weak",
    });
    assert.match(sent.page, /Password is too short/);

    // A good one makes the person and sends the admin to the Users list.
    sent = await sendPage(base, ada, "/admin/users/new", {
      name: "cara",
      email: "cara@example.org",
      password: "Aa1!cara",
      password_confirmation: "Aa1!cara",
    });
    assert.match(decodeURIComponent(sent.to), /User was successfully created/);
    const caraId = await idOf("cara");
    assert.ok(caraId !== "", "cara was made");
    assert.equal(await levelOf(caraId), "person");

    // A name already taken is refused.
    sent = await sendPage(base, ada, "/admin/users/new", {
      name: "cara",
      email: "other@example.org",
      password: "Aa1!cara",
      password_confirmation: "Aa1!cara",
    });
    assert.match(sent.page, /That name is taken/);

    // A master admin sees the ticks and can make another admin.
    assert.ok(await setLevel(db, adaId, "master_admin"));
    page = await open(base, ada, "/admin/users/new");
    assert.match(page, /name="admin"/);
    assert.match(page, /name="master_admin"/);
    sent = await sendPage(base, ada, "/admin/users/new", {
      name: "dora",
      email: "dora@example.org",
      password: "Aa1!dora",
      password_confirmation: "Aa1!dora",
      admin: "yes",
    });
    assert.match(decodeURIComponent(sent.to), /User was successfully created/);
    const doraId = await idOf("dora");
    assert.equal(await levelOf(doraId), "admin");
  } finally {
    await db.close();
    await rig.stop();
  }
});
