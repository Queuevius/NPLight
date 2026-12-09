// Opens the admin New Blocked Ip page, checks its Back button and Ip form, sends the form
// (blank, then a real address, then a repeat), and checks the page after each step, as the
// old admin New Blocked Ip page did.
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
  return { to: r.headers.get("location") ?? "", body: await r.text() };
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

test("the admin New Blocked Ip page works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");

    // Not for everyone.
    assert.equal(
      (await fetch(base + "/admin/blocked-ips/new", { headers: { cookie: cookie(bea) } })).status,
      404,
    );
    const adaId = (
      await db.sql<
        { person_id: string }[]
      >`select person_id from accounts_people where name = 'ada'`
    )[0]?.person_id;
    assert.ok(await setLevel(db, adaId ?? "", "admin"));

    // The form: the title, the Back button and the one Ip box.
    const page = await open(base, ada, "/admin/blocked-ips/new");
    assert.match(page, /<h1>New Blocked Ip<\/h1>/);
    assert.match(page, /href="\/admin\/blocked-ips"/);
    assert.match(page, />Back</);
    assert.match(page, /action="\/admin\/blocked-ips\/new"/);
    assert.match(page, /name="ip"/);
    assert.match(page, />Create Blocked ip</);

    // A blank address is refused, with the old words.
    const blank = await send(base, ada, "/admin/blocked-ips/new", { ip: "" });
    assert.equal(blank.to, "");
    assert.match(blank.body, /Ip can't be blank/);

    // A real address is saved and the list is told.
    const made = await send(base, ada, "/admin/blocked-ips/new", { ip: "203.0.113.7" });
    assert.match(decodeURIComponent(made.to), /Blocked ip was successfully created\./);
    const rows = await db.sql<{ ip: string }[]>`select ip from accounts_blocked_ips`;
    assert.deepEqual(
      rows.map((r) => r.ip),
      ["203.0.113.7"],
    );

    // A repeat is refused, with the old words.
    const again = await send(base, ada, "/admin/blocked-ips/new", { ip: "203.0.113.7" });
    assert.equal(again.to, "");
    assert.match(again.body, /Ip has already been taken/);
    const left = await db.sql<{ n: number }[]>`select count(*)::int as n from accounts_blocked_ips`;
    assert.equal(left[0]?.n, 1);
  } finally {
    await db.close();
    await rig.stop();
  }
});
