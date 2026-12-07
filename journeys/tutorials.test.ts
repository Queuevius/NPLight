// A master admin writes a tutorial on the old admin Tutorials pages; it pops up once for each
// person on the page its link names, comes back when changed, and stays away when Show is off.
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

test("tutorials pop up once on their page, as on the old site", async () => {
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
    assert.ok(await setLevel(db, adaId ?? "", "master_admin"));
    assert.equal(
      (await fetch(base + "/onboarding/admin", { headers: { cookie: cookie(bea) } })).status,
      404,
    );
    assert.ok((await open(base, ada, "/admin")).includes('href="/onboarding/admin">Tutorials<'));
    assert.ok((await open(base, ada, "/master_admin/tutorials/new")).includes("Create Tutorial"));

    let to = await send(base, ada, "/onboarding/admin", {
      body: "Welcome to your Wall.",
      link: "/wall",
      show: "yes",
    });
    assert.match(to, /successfully%20created/);
    let list = await open(base, ada, "/onboarding/admin");
    assert.ok(list.includes("Welcome to your Wall."), "listed");
    const [t] = await db.sql<{ id: string }[]>`select id from onboarding_tutorials`;
    const id = t?.id ?? "";

    // Bea sees it on /wall, not elsewhere; closing it keeps it away.
    let page = await open(base, bea, "/wall");
    assert.ok(
      page.includes('id="tutorialModal"') && page.includes("Welcome to your Wall."),
      "pops up",
    );
    assert.ok(!(await open(base, bea, "/groups")).includes('id="tutorialModal"'), "only its page");
    assert.equal(
      await send(base, bea, `/onboarding/tutorials/${id}/seen`, { back: "/wall" }),
      "/wall",
    );
    assert.ok(!(await open(base, bea, "/wall")).includes('id="tutorialModal"'), "seen once");
    assert.ok(
      (await open(base, bea, "/user_tutorials")).includes("Welcome to your Wall."),
      "in list",
    );

    // Changing it shows it again; Show off hides it.
    await send(base, ada, `/onboarding/admin/${id}`, {
      body: "Your Wall, new words.",
      link: "/wall",
      show: "yes",
    });
    page = await open(base, bea, "/wall");
    assert.ok(page.includes("Your Wall, new words."), "changed tutorial pops up again");
    await send(base, ada, `/onboarding/admin/${id}`, { body: "Hidden now.", link: "/wall" });
    assert.ok(!(await open(base, bea, "/wall")).includes('id="tutorialModal"'), "Show off");

    // Destroy.
    to = await send(base, ada, `/onboarding/admin/${id}/destroy`, {});
    assert.match(to, /successfully%20destroyed/);
    list = await open(base, ada, "/onboarding/admin");
    assert.ok(!list.includes("Hidden now."), "gone");
  } finally {
    await db.close();
    await rig.stop();
  }
});
