// Uses the Time Bank the way people would, as on the old site: one free credit at sign-up, a
// gig offered for it, found in Search Time Gigs, accepted by someone else, then awarded to them.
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

function noteOf(to: string): string {
  return decodeURIComponent(to.split("note=")[1] ?? "");
}

test("the Time Bank and Time Gigs work like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const visitor = await fetch(`${base}/bartering`, { redirect: "manual" });
    assert.match(
      visitor.headers.get("location") ?? "",
      /^\/accounts\/sign-in(\?|$)/,
      "signed-in people only",
    );

    const ann = await join(base, "ann");
    const ben = await join(base, "ben");
    // Both have passed the one-time check for Have, Want and Time Bank posts (its own journey).
    await db.sql`insert into accounts_checks (person_id, checked_at) select person_id, now() from accounts_people`;
    let page = await open(base, ann, "/bartering");
    for (const b of ["Offer Time Gigs", "Search Time Gigs", "My Time Gigs"])
      assert.ok(page.includes(b), b);
    assert.match(page, /You have <strong>1\.0<\/strong> Credit Left/, "one free credit at sign-up");
    assert.match(page, /title="Time Bank"/, "the bar has the Time Bank button");

    page = await open(base, ann, "/bartering/gigs");
    assert.match(page, /My Gigs/);
    assert.match(page, /There are no gig created yet/);

    page = await open(base, ann, "/bartering/gigs/new");
    assert.match(page, /Add Gig/);
    for (const p of ["Title", "Area tag", "Body", "Amount"])
      assert.ok(page.includes(`placeholder="${p}"`), p);

    // Blank, then too much: the old site's error words, joined by commas.
    page = await (
      await fetch(`${base}/bartering/gigs`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", cookie: cookie(ann) },
        body: new URLSearchParams({ title: "", area_tag: "", body: "", amount: "" }).toString(),
      })
    ).text();
    assert.match(
      page,
      /Title can&#39;t be blank,Area tag can&#39;t be blank,Body can&#39;t be blank/,
    );
    page = await (
      await fetch(`${base}/bartering/gigs`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", cookie: cookie(ann) },
        body: new URLSearchParams({
          title: "Fix",
          area_tag: "Portland",
          body: "x",
          amount: "5",
        }).toString(),
      })
    ).text();
    assert.match(page, /Amount can not be greater than available credit/);

    let to = await send(base, ann, "/bartering/gigs", {
      title: "Garden help",
      area_tag: "Portland",
      body: "Pull weeds\nWater beds",
      amount: "1",
    });
    assert.equal(noteOf(to), "Gig was successfully created.");
    page = await open(base, ann, "/bartering/gigs");
    assert.match(page, /Garden help/);
    assert.match(page, /Pull weeds<br\/?>Water beds/);
    assert.match(page, /You have <strong>0\.0<\/strong> Credit Left/, "the gig holds the credit");
    const gigPath = (page.match(/href="(\/bartering\/gigs\/[0-9a-z]{26})"/) ?? [])[1] ?? "";
    assert.ok(gigPath !== "", "the gig has a page");

    let r = await fetch(`${base}/bartering/gigs/new`, {
      redirect: "manual",
      headers: { cookie: cookie(ann) },
    });
    assert.equal(
      noteOf(r.headers.get("location") ?? ""),
      "You dont have enough credit hours to Post a gig",
    );

    page = await open(base, ben, "/bartering/search");
    assert.match(page, /placeholder="Search"/);
    page = await open(base, ben, "/bartering/search-results?q=garden");
    assert.match(page, /Search results/);
    assert.match(page, /1 results found for &quot;garden&quot;/);
    assert.match(page, /Garden help/);
    assert.match(page, /Author: ann/);

    page = await open(base, ben, gigPath);
    assert.match(page, /Credits: 1\.0/);
    assert.doesNotMatch(page, />\s*Edit\s*</, "only the person who offered it can edit");
    r = await fetch(`${base}${gigPath}/edit`, {
      redirect: "manual",
      headers: { cookie: cookie(ben) },
    });
    assert.match(noteOf(r.headers.get("location") ?? ""), /Only the person who offered this gig/);

    page = await open(base, ann, gigPath);
    assert.match(page, /title="No User accepted this Gig yet"/, "Award waits for someone");

    to = await send(base, ben, `${gigPath}/accept`, {});
    assert.equal(noteOf(to), "Gig Accepted successfully.");
    page = await open(base, ben, gigPath);
    assert.match(page, /title="You have accepted this already"/);
    page = await open(base, ann, "/notifications");
    assert.match(page, /ben accepted your gig/);

    page = await open(base, ann, `${gigPath}/award`);
    assert.match(page, /Award Time Gig/);
    assert.match(page, /Select Awardee/);
    const benId = (page.match(/<option value="([0-9a-z]{26})">ben</) ?? [])[1] ?? "";
    to = await send(base, ann, `${gigPath}/award`, { recipient: benId });
    assert.equal(noteOf(to), "Gig Awarded successfully.");
    page = await open(base, ann, gigPath);
    assert.match(page, /This Gig is awarded to ben/);
    to = await send(base, ann, `${gigPath}/award`, { recipient: benId });
    assert.equal(noteOf(to), "This Gig can not be awarded.", "a gig is awarded once");

    page = await open(base, ben, "/bartering");
    assert.match(page, /You have <strong>2\.0<\/strong> Credit Left/, "ben got the gig's credit");
    page = await open(base, ann, "/bartering");
    assert.match(page, /You have <strong>0\.0<\/strong> Credit Left/, "ann paid it");
    page = await open(base, ben, "/notifications");
    assert.match(page, /You were awarded time credit by ann/);
    page = await open(base, ben, "/bartering/gigs");
    assert.match(page, /Garden help/, "My Gigs lists gigs one accepted too");

    to = await send(base, ann, `${gigPath}/delete`, {});
    assert.equal(noteOf(to), "Post was successfully destroyed.");
    page = await open(base, ann, "/bartering/gigs");
    assert.match(page, /There are no gig created yet/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
