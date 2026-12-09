// Presses every button on the admin User Gigs page (the old dashboard over the user_gigs join
// table): opens it, searches, sorts, opens one row's page, and Destroys it, checking each step.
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

test("the admin User Gigs page works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ann = await join(base, "ann");
    const ben = await join(base, "ben");
    // Both have passed the one-time check for Time Bank posts.
    await db.sql`insert into accounts_checks (person_id, checked_at) select person_id, now() from accounts_people`;

    // Ann offers a gig; Ben accepts it, making a UserGig row.
    let to = await send(base, ann, "/bartering/gigs", {
      title: "Garden help",
      area_tag: "Portland",
      body: "Pull weeds",
      amount: "1",
    });
    assert.equal(noteOf(to), "Gig was successfully created.");
    let page = await open(base, ann, "/bartering/gigs");
    const gigPath = (page.match(/href="(\/bartering\/gigs\/[0-9a-z]{26})"/) ?? [])[1] ?? "";
    assert.ok(gigPath !== "", "the gig has a page");
    to = await send(base, ben, `${gigPath}/accept`, {});
    assert.equal(noteOf(to), "Gig Accepted successfully.");

    // Not for everyone.
    assert.equal(
      (await fetch(`${base}/admin/user_gigs`, { headers: { cookie: cookie(ben) } })).status,
      404,
    );
    const annId = (
      await db.sql<
        { person_id: string }[]
      >`select person_id from accounts_people where name = 'ann'`
    )[0]?.person_id;
    assert.ok(await setLevel(db, annId ?? "", "admin"));

    // The list shows the UserGig row: User, Gig, Created at, Show and Destroy.
    page = await open(base, ann, "/admin/user_gigs");
    assert.match(page, /<h1>User Gigs<\/h1>/);
    assert.match(page, />User</);
    assert.match(page, />Gig</);
    assert.match(page, />Created at</);
    assert.match(page, />ben</);
    assert.match(page, />Garden help</);
    assert.match(page, />Show</);
    assert.match(page, />Destroy</);

    // The search box narrows the list.
    page = await open(base, ann, "/admin/user_gigs?search=garden");
    assert.match(page, />Garden help</);
    page = await open(base, ann, "/admin/user_gigs?search=nothing");
    assert.doesNotMatch(page, />Garden help</);

    // Sorting by a heading keeps the row.
    page = await open(base, ann, "/admin/user_gigs?order=user&direction=desc");
    assert.match(page, />Garden help</);

    // One row's page.
    const rowId = (page.match(/href="\/admin\/user_gigs\/([^"]+)"/) ?? [])[1] ?? "";
    assert.ok(rowId !== "", "the row has a page");
    page = await open(base, ann, `/admin/user_gigs/${rowId}`);
    assert.match(page, /Show UserGig #/);
    assert.match(page, />ben</);
    assert.match(page, />Garden help</);

    // The old address opens the page here.
    const old = await fetch(`${base}/admin/user_gigs`, {
      headers: { cookie: cookie(ann), "x-np-old-address": "/admin/user_gigs" },
    });
    assert.equal(old.status, 200);
    assert.match(await old.text(), /<h1>User Gigs<\/h1>/);

    // Destroy takes the person off the gig.
    to = await send(base, ann, `/admin/user_gigs/${rowId}/destroy`, {});
    assert.equal(noteOf(to), "UserGig was successfully destroyed.");
    page = await open(base, ann, "/admin/user_gigs");
    assert.doesNotMatch(page, />Garden help</);
  } finally {
    await db.close();
    await rig.stop();
  }
});
