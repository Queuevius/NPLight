// Opens needpedia.org's own addresses on this copy and checks the same pages answer, with the
// address left as typed: /about, /wall, /friends, /friend_request and the rest. An old ?uuid=
// finds the person it belonged to, and old numbers find the records the import copied.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { startRig } from "../tools/rig.ts";
import { openDatabase } from "../src/core/db/offers.ts";
import { oldSiteId } from "../src/core/ids/offers.ts";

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

test("needpedia.org addresses open the same pages here", async () => {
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
    const old = "0b5e6a4e-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
    await db.sql`update accounts_people set old_uuid = ${old}, location = 'Portland' where person_id = ${adaId}`;

    // Each old address answers in place, with no jump to another address.
    for (const [path, words] of [
      ["/about", /Create Date:/],
      ["/wall", /Your Posts/],
      ["/friends", /Friends/],
      ["/friend_request", /Friend Request:/],
      ["/conversations", /Conversations|No conversations/],
      ["/time_bank", /Time Bank|Gig/],
    ] as const) {
      const r = await fetch(base + path, { redirect: "manual", headers: { cookie: cookie(ada) } });
      assert.equal(r.status, 200, path);
      assert.match(await r.text(), words, path);
    }

    // An old ?uuid= opens that person's page, as on needpedia.org.
    let page = await open(base, ben, `/about?uuid=${old}`);
    assert.match(page, /Portland/);
    page = await open(base, ben, `/wall?uuid=${old.toUpperCase()}`);
    assert.match(page, /ada/);
    page = await open(base, ben, `/posts/wall?uuid=${old}`);
    assert.match(page, /ada/);

    // The sidebar's links are the old addresses too.
    page = await open(base, ada, "/wall");
    assert.match(page, /href="\/about"/);
    assert.match(page, /href="\/friends"/);
    assert.match(page, /href="\/friend_request"/);

    // Old numbers find the records the import copied: a group made with the ID the import
    // would give needpedia.org's group 12 opens at /groups/12.
    await db.sql`
      insert into groups_groups (id, name, about, owner_id, join_mode)
      values (${oldSiteId("group", 12)}, 'Old Group Twelve', '', ${adaId}, 'open')
    `;
    page = await open(base, ben, "/groups/12");
    assert.match(page, /Old Group Twelve/);

    // Saving still works, and unknown old records say not found.
    const to = await send(base, ada, "/accounts/about", { about: "hi", location: "Salem" });
    assert.match(to, /^\/about\?note=/);
    assert.equal((await fetch(base + "/groups/999999")).status, 404);
  } finally {
    await db.close();
    await rig.stop();
  }
});
