// Presses every button on the admin Invitations page (each record's own page, each Destroy)
// and checks each one does what the old site's Administrate dashboard did.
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

test("the admin Invitations page works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");
    const adaId = (
      await db.sql<
        { person_id: string }[]
      >`select person_id from accounts_people where name = 'ada'`
    )[0]?.person_id;
    assert.ok(await setLevel(db, adaId ?? "", "admin"));

    // Ada may invite friends, so she sends two invitations.
    await db.sql`insert into accounts_features (person_id, feature)
      values (${adaId ?? ""}, 'invitable')`;
    await send(base, ada, "/accounts/invitation/new", { email: "carl@example.org" });
    await send(base, ada, "/accounts/invitation/new", { email: "dora@example.org" });

    // Not for everyone.
    assert.equal(
      (await fetch(base + "/admin/invitations", { headers: { cookie: cookie(bea) } })).status,
      404,
    );

    // The list shows Email, Invited by, Created at, newest first, with a Destroy.
    let page = await open(base, ada, "/admin/invitations");
    assert.match(page, /<h1>Invitations<\/h1>/);
    assert.match(page, />Email</);
    assert.match(page, />Invited by</);
    assert.match(page, />Created at</);
    const emails = [...page.matchAll(/>(carl@example\.org|dora@example\.org)</g)].map((m) => m[1]);
    assert.deepEqual(emails, ["dora@example.org", "carl@example.org"]);
    assert.match(page, />ada</);

    // One invitation's own page.
    page = await open(base, ada, "/admin/invitations/carl@example.org");
    assert.match(page, /Show Invitation #/);
    assert.match(page, /carl@example\.org/);
    assert.match(page, />ada</);

    // Destroy removes the invitation waiting to become an account.
    let to = await send(base, ada, "/admin/invitations/carl@example.org/destroy", {});
    assert.match(decodeURIComponent(to), /Invitation was successfully destroyed/);
    page = await open(base, ada, "/admin/invitations");
    assert.doesNotMatch(page, /carl@example\.org/);
    assert.match(page, /dora@example\.org/);

    // The old address opens the page here.
    page = await open(base, ada, "/admin/invitations");
    assert.match(page, /<h1>Invitations<\/h1>/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
