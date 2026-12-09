// Presses every button on the admin Gigs pages (the list, each gig's own page, the New and
// Edit forms, each Destroy) and checks each one does what the old site's dashboard did.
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

test("the admin Gigs pages work like the old site's dashboard", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const ann = await join(base, "ann");
    const adaId =
      (
        await db.sql<
          { person_id: string }[]
        >`select person_id from accounts_people where name = 'ada'`
      )[0]?.person_id ?? "";
    assert.ok(await setLevel(db, adaId, "admin"));
    // Both have passed the one-time check for Have, Want and Time Bank posts.
    await db.sql`insert into accounts_checks (person_id, checked_at) select person_id, now() from accounts_people`;

    // Ann offers a gig, so the admin list has one to show.
    let to = await send(base, ann, "/bartering/gigs", {
      title: "Garden help",
      area_tag: "Portland",
      body: "Pull weeds",
      amount: "1",
    });
    assert.equal(noteOf(to), "Gig was successfully created.");
    const gigId =
      (await db.sql<{ id: string }[]>`select id from bartering_gigs where title = 'Garden help'`)[0]
        ?.id ?? "";
    assert.ok(gigId !== "", "the gig was made");

    // The list: the old dashboard's columns, the gig's row, and the New gig button.
    let page = await open(base, ada, "/admin/gigs");
    assert.match(page, /<h1>Gigs<\/h1>/);
    assert.match(page, />User</);
    assert.match(page, />Title</);
    assert.match(page, />Area tag</);
    assert.match(page, />Disabled</);
    assert.match(page, /Garden help/);
    assert.match(page, /Portland/);
    assert.match(page, /href="\/admin\/gigs\/new"/);

    // One gig's page: the old show page's fields, with Edit and Destroy.
    page = await open(base, ada, `/admin/gigs/${gigId}`);
    assert.match(page, /Show Garden help/);
    assert.match(page, /Pull weeds/);
    assert.match(page, />Amount</);
    assert.match(page, />Status</);
    assert.match(page, /Edit Garden help/);
    assert.match(page, /Destroy/);

    // The Edit form, sent with new words, updates the gig.
    page = await open(base, ada, `/admin/gigs/${gigId}/edit`);
    assert.match(page, /Edit Garden help/);
    assert.match(page, /name="title"/);
    assert.match(page, /name="area_tag"/);
    assert.match(page, /name="amount"/);
    assert.match(page, /name="status"/);
    assert.match(page, /name="disabled"/);
    to = await send(base, ada, `/admin/gigs/${gigId}`, {
      title: "Garden help, take two",
      area_tag: "Seattle",
      body: "Pull weeds and water",
      amount: "2",
      status: "progress",
      disabled: "yes",
    });
    assert.equal(noteOf(to), "Gig was successfully updated.");
    page = await open(base, ada, `/admin/gigs/${gigId}`);
    assert.match(page, /Show Garden help, take two/);
    assert.match(page, /Seattle/);
    assert.match(page, /progress/);
    assert.match(page, /true/);

    // The New form makes a gig.
    page = await open(base, ada, "/admin/gigs/new");
    assert.match(page, /<h1>New Gig<\/h1>/);
    to = await send(base, ada, "/admin/gigs/new", {
      title: "Bike repair",
      area_tag: "Denver",
      body: "Fix a flat",
      amount: "3",
      status: "active",
      disabled: "",
    });
    assert.match(noteOf(to), /Gig was successfully created\./);
    const madeId = to.split("/").pop() ?? "";
    page = await open(base, ada, `/admin/gigs/${madeId}`);
    assert.match(page, /Show Bike repair/);
    assert.match(page, /Denver/);

    // A blank form is refused, as the old dashboard's validations were.
    to = await send(base, ada, "/admin/gigs/new", {
      title: "",
      area_tag: "",
      body: "",
      amount: "1",
      status: "pending",
      disabled: "",
    });
    assert.equal(to, "", "the form is shown again, not a redirect");
    page = await open(base, ada, "/admin/gigs/new");
    assert.match(page, /1 error prohibited this gig from being saved/);

    // Destroy removes the gig.
    to = await send(base, ada, `/admin/gigs/${madeId}/destroy`, {});
    assert.equal(noteOf(to), "Gig was successfully destroyed.");
    assert.equal((await fetch(`${base}/admin/gigs/${madeId}`)).status, 404);
    page = await open(base, ada, "/admin/gigs");
    assert.doesNotMatch(page, /Bike repair/);

    // A visitor cannot open the admin Gigs pages.
    const visitor = await fetch(`${base}/admin/gigs`, { redirect: "manual" });
    assert.equal(visitor.status, 404);
  } finally {
    await db.close();
    await rig.stop();
  }
});
