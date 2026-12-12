// Opens the admin Users user_history page, presses every button (Show User, Search, Clear
// Search) and sends the search form, checking the page after each step.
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

test("the admin Users user_history page works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");
    const idOf = async (name: string) =>
      (
        await db.sql<{ person_id: string }[]>`
          select person_id from accounts_people where name = ${name}`
      )[0]?.person_id ?? "";
    const adaId = await idOf("ada");
    const beaId = await idOf("bea");
    assert.ok(await setLevel(db, adaId, "admin"));

    // The old address opens the page here, with the person's name and History heading.
    let page = await open(base, ada, `/admin/users/${beaId}/user_history`);
    assert.match(page, /<h1>bea History<\/h1>/);
    assert.match(page, /Show User/);
    assert.match(page, /From:/);
    assert.match(page, /To:/);
    assert.match(page, /Items per page:/);
    assert.match(page, /Search/);
    assert.match(page, /Clear Search/);

    // The Show User button points back at the person's page.
    assert.match(page, new RegExp(`href="/admin/users/${beaId}"`));

    // The search form sends the dates and the page size and comes back with the page.
    page = await open(
      base,
      ada,
      `/admin/users/${beaId}/user_history?per=20&start_date=2020-01-01&end_date=2030-01-01`,
    );
    assert.match(page, /<h1>bea History<\/h1>/);
    assert.match(page, /value="2020-01-01"/);
    assert.match(page, /value="2030-01-01"/);

    // The Clear Search button points back at the plain page.
    assert.match(page, new RegExp(`href="/admin/users/${beaId}/user_history"`));

    // An ordinary person cannot open the page.
    const denied = await fetch(`${base}/admin/users/${beaId}/user_history`, {
      headers: { cookie: cookie(bea) },
    });
    assert.equal(denied.status, 404);
  } finally {
    await db.close();
    await rig.stop();
  }
});
