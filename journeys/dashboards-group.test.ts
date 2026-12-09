// Opens the admin Groups dashboard, presses every button and sends every form, and checks the
// page after each step, as the old Administrate dashboard did.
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

test("the admin Groups dashboard works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");

    // A group to look at, made the ordinary way.
    const made = await send(base, ada, "/groups/new", {
      name: "River crew",
      about: "We clean the river.",
      join: "request",
    });
    const gid = (made.split("?")[0] ?? "").split("/").pop() ?? "";
    assert.match(gid, /^[0-9a-z]{26}$/);

    // Not for everyone.
    assert.equal(
      (await fetch(base + "/admin/groups", { headers: { cookie: cookie(bea) } })).status,
      404,
    );
    const adaId = (
      await db.sql<
        { person_id: string }[]
      >`select person_id from accounts_people where name = 'ada'`
    )[0]?.person_id;
    assert.ok(await setLevel(db, adaId ?? "", "admin"));

    // The list: Id, Name, About, Owner, Join mode, Created at, with New, Edit and Destroy.
    let page = await open(base, ada, "/admin/groups");
    assert.match(page, /<h1>Groups<\/h1>/);
    assert.match(page, />Join mode</);
    assert.match(page, />Created at</);
    assert.match(page, /River crew/);
    assert.match(page, /We clean the river\./);
    assert.match(page, /href="\/admin\/groups\/new">New group</);
    assert.match(page, new RegExp(`href="/admin/groups/${gid}/edit">Edit<`));
    assert.match(page, new RegExp(`action="/admin/groups/${gid}/destroy"`));

    // One group's page.
    page = await open(base, ada, `/admin/groups/${gid}`);
    assert.match(page, /Show Group #/);
    assert.match(page, />River crew</);
    assert.match(page, />request</);
    assert.match(page, new RegExp(`href="/admin/groups/${gid}/edit">Edit`));

    // The New form: blank fields are refused, then a group is made.
    page = await open(base, ada, "/admin/groups/new");
    assert.match(page, /<h1>New Group<\/h1>/);
    let to = await send(base, ada, "/admin/groups/new", { name: "", about: "", owner: "" });
    assert.match(decodeURIComponent(to), /Name and About can't be blank/);
    to = await send(base, ada, "/admin/groups/new", {
      name: "Bike crew",
      about: "We ride bikes.",
      owner: adaId ?? "",
      join_mode: "open",
    });
    assert.match(decodeURIComponent(to), /Group was successfully created\./);
    page = await open(base, ada, "/admin/groups");
    assert.match(page, /Bike crew/);
    const bikeId =
      (await db.sql<{ id: string }[]>`select id from groups_groups where name = 'Bike crew'`)[0]
        ?.id ?? "";

    // The Edit form changes a group.
    page = await open(base, ada, `/admin/groups/${bikeId}/edit`);
    assert.match(page, /Edit Group #/);
    to = await send(base, ada, `/admin/groups/${bikeId}`, {
      name: "Bike crew",
      about: "We ride bikes together.",
      owner: adaId ?? "",
      join_mode: "request",
    });
    assert.match(decodeURIComponent(to), /Group was successfully updated\./);
    page = await open(base, ada, `/admin/groups/${bikeId}`);
    assert.match(page, /We ride bikes together\./);
    assert.match(page, />request</);

    // Destroy takes a group away.
    to = await send(base, ada, `/admin/groups/${bikeId}/destroy`, {});
    assert.match(decodeURIComponent(to), /Group was successfully destroyed\./);
    page = await open(base, ada, "/admin/groups");
    assert.doesNotMatch(page, /Bike crew/);
    assert.equal(
      (await db.sql<{ id: string }[]>`select id from groups_groups where id = ${bikeId}`).length,
      0,
    );
  } finally {
    await db.close();
    await rig.stop();
  }
});
