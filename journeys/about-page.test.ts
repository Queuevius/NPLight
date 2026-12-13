// Uses the About page the way people would and checks it works like the old site's: About,
// Location and Create Date beside the sidebar, Edit only on your own page, the Add Details form
// with Update User, the notice after, and the new details shown to others. Text is checked.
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

test("the About page works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const ben = await join(base, "ben");
    const [row] = await db.sql<{ person_id: string }[]>`
      select person_id from accounts_people where name = 'ada'
    `;
    const adaId = row?.person_id ?? "";

    // The sidebar's About opens the page: About, Location, Create Date (today) and Edit.
    let page = await open(base, ada, "/posts/wall");
    assert.match(page, /href="\/about"/);
    page = await open(base, ada, "/accounts/about");
    assert.match(page, /About:/);
    assert.match(page, /Location:/);
    assert.match(page, /Create Date:/);
    const d = new Date();
    const two = (n: number) => String(n).padStart(2, "0");
    assert.ok(
      page.includes(`${two(d.getUTCDate())}.${two(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`),
    );
    assert.match(page, /href="\/about\?edit=1"/);

    // Edit: the Add Details form.
    page = await open(base, ada, "/accounts/about?edit=1");
    assert.match(page, /Add Details/);
    assert.match(page, /Update User/);
    assert.match(page, /name="location"/);

    // Update User: back to About with the old notice, the details shown.
    let to = await send(base, ada, "/accounts/about", {
      about: "<p>I grow <b>tomatoes</b></p><script>bad()</script>",
      location: "Portland",
    });
    page = await open(base, ada, to);
    assert.match(page, /Your details have been successfully updated/);
    assert.match(page, /I grow <b>tomatoes<\/b>/);
    assert.doesNotMatch(page, /bad\(\)/);
    assert.match(page, /Portland/);

    // Ben sees Ada's About through her ID, with no Edit; his Edit view shows his own form.
    page = await open(base, ben, `/accounts/about?uuid=${adaId}`);
    assert.match(page, /Portland/);
    assert.doesNotMatch(page, /edit=1/);
    page = await open(base, ben, `/accounts/about?uuid=${adaId}&edit=1`);
    assert.doesNotMatch(page, /Add Details/);

    // Ben's save changes only his own details, whatever the form says.
    await send(base, ben, "/accounts/about", {
      about: "Ben here",
      location: "Salem",
      user_id: adaId,
    });
    page = await open(base, ben, `/accounts/about?uuid=${adaId}`);
    assert.match(page, /Portland/);
    assert.doesNotMatch(page, /Salem/);

    // Signed out: sign in first.
    const nobody: Person = { jar: new Map() };
    to = await send(base, nobody, "/accounts/about", { about: "x", location: "y" });
    assert.match(to ?? "", /^\/accounts\/sign-in(\?|$)/);
    assert.equal((await fetch(`${base}/accounts/about?uuid=nobody`)).status, 404);
  } finally {
    await db.close();
    await rig.stop();
  }
});
