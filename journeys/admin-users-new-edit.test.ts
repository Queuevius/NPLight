// Presses every button on the admin New User and Edit User forms: makes an account, finds it
// in the Users list, changes its name, turns on Invitable (the old Invite Friend switch) and
// Admin, turns on Disabled, and checks the form refuses a weak password and a taken name.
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

function noteOf(to: string): string {
  return decodeURIComponent(to.split("note=")[1] ?? "");
}

test("the admin New User and Edit User forms work like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");
    assert.equal(
      (await fetch(`${base}/admin/users/new`, { headers: { cookie: cookie(bea) } })).status,
      404,
    );
    const adaId = (
      await db.sql<
        { person_id: string }[]
      >`select person_id from accounts_people where name = 'ada'`
    )[0]?.person_id;
    assert.ok(await setLevel(db, adaId ?? "", "master_admin"));

    // The Users list has a New user button; the old address opens the form.
    let page = await open(base, ada, "/admin/users");
    assert.match(page, /href="\/admin\/users\/new"/);
    page = await open(base, ada, "/master_admin/users/new");
    assert.match(page, /<h1>New User<\/h1>/);
    page = await open(base, ada, "/admin/users/new");
    assert.match(page, /<h1>New User<\/h1>/);
    assert.match(page, /name="email"/);
    assert.match(page, /name="password"/);
    assert.match(page, /Invitable/);

    // A weak password and a taken name are refused, keeping what was typed.
    let to = await send(base, ada, "/admin/users", {
      email: "cal@example.org",
      name: "cal",
      password: "short",
    });
    assert.equal(to, "");
    page = await (
      await fetch(`${base}/admin/users`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", cookie: cookie(ada) },
        body: new URLSearchParams({
          email: "cal@example.org",
          name: "bea",
          password: "Aa1!long-enough",
        }),
      })
    ).text();
    assert.match(page, /That name is taken/);
    assert.match(page, /cal@example.org/);

    // Create User makes the account and opens its page.
    to = await send(base, ada, "/admin/users", {
      email: "cal@example.org",
      name: "cal",
      password: "Aa1!long-enough",
      invitable: "yes",
    });
    assert.equal(noteOf(to), "user  was successfully created.");
    const calPath = to.split("?")[0] ?? "";
    page = await open(base, ada, calPath);
    assert.match(page, /Show cal/);
    assert.match(page, /cal@example.org/);
    page = await open(base, ada, "/admin/users");
    assert.match(page, />cal</);

    // Cal can sign in with that password.
    const cal: Person = { jar: new Map() };
    to = await send(base, cal, "/accounts/sign-in", {
      email: "cal@example.org",
      password: "Aa1!long-enough",
    });
    assert.ok(!to.includes("sign-in"), `cal signs in (went to ${to})`);

    // Edit: the form shows the account, Update User saves name, Admin and Invitable.
    page = await open(base, ada, `${calPath}/edit`);
    assert.match(page, /<h1>Edit cal<\/h1>/);
    assert.match(page, /cal@example.org/);
    assert.match(page, /name="invitable" value="yes" checked/);
    to = await send(base, ada, calPath, { name: "cal2", admin: "yes", invitable: "yes" });
    assert.equal(noteOf(to), "User was successfully updated.");
    page = await open(base, ada, calPath);
    assert.match(page, /Show cal2/);
    assert.match(page, /Admin<\/dt><dd class="attribute-data">true/);
    page = await open(base, cal, "/admin");
    assert.match(page, /<h1>Admin Area<\/h1>/);

    // Turning Invitable and Admin off, and Disabled on.
    to = await send(base, ada, calPath, { name: "cal2", disabled: "yes" });
    assert.equal(noteOf(to), "User was successfully updated.");
    page = await open(base, ada, `${calPath}/edit`);
    assert.doesNotMatch(page, /name="invitable" value="yes" checked/);
    assert.match(page, /name="disabled" value="yes" checked/);
    page = await open(base, ada, calPath);
    assert.match(page, /Disabled<\/dt><dd class="attribute-data">true/);

    // A taken name is refused on Edit too.
    page = await (
      await fetch(base + calPath, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", cookie: cookie(ada) },
        body: new URLSearchParams({ name: "bea" }).toString(),
      })
    ).text();
    assert.match(page, /That name is taken/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
