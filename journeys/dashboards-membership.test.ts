// Presses every button on the admin Membership pages (the list, one membership's page, the New
// and Edit forms, each Destroy) and checks each one does what the old site's dashboard does.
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

test("the admin Membership pages work like the old site's dashboard", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");
    const cy = await join(base, "cy");
    // Ada makes a group; she is its owner and first member.
    const made = await send(base, ada, "/groups/new", {
      name: "River crew",
      about: "Cleaning the river",
      join: "request",
    });
    const groupAt = made.split("?")[0] ?? "";
    const groupId = groupAt.split("/").pop() ?? "";
    const idOf = async (name: string) =>
      (
        await db.sql<
          { person_id: string }[]
        >`select person_id from accounts_people where name = ${name}`
      )[0]?.person_id ?? "";
    const adaId = await idOf("ada");
    const beaId = await idOf("bea");
    const cyId = await idOf("cy");

    // Not for everyone.
    assert.equal((await fetch(base + "/admin/membership")).status, 404);
    assert.ok(await setLevel(db, adaId, "admin"));

    // The Admin Area links the page.
    let page = await open(base, ada, "/admin");
    assert.match(page, /href="\/admin\/membership">Membership</);

    // The list: Id, Group, Role, User, with New, Edit and Destroy.
    page = await open(base, ada, "/admin/membership");
    assert.match(page, /<h1>Membership<\/h1>/);
    assert.match(page, />Group</);
    assert.match(page, />Role</);
    assert.match(page, />User</);
    assert.match(page, /href="\/admin\/membership\/new">New membership</);
    assert.match(page, /River crew/);
    assert.match(page, /ada/);
    assert.match(page, />member</);
    const ids = [...page.matchAll(/href="\/admin\/membership\/([0-9a-z]{26})"/g)].map(
      (m) => m[1] ?? "",
    );
    const adaMembership = [...new Set(ids)][0] ?? "";
    assert.ok(adaMembership !== "", "a membership id");

    // One membership's page: Id, Group, Role, User, Created at, Updated at.
    page = await open(base, ada, `/admin/membership/${adaMembership}`);
    assert.match(page, /Show Membership #/);
    assert.match(page, />Group</);
    assert.match(page, />Role</);
    assert.match(page, />User</);
    assert.match(page, />Created at</);
    assert.match(page, />Updated at</);
    assert.match(page, /River crew/);

    // The New form adds a membership: Bea joins the group as an admin.
    page = await open(base, ada, "/admin/membership/new");
    assert.match(page, /<h1>New Membership<\/h1>/);
    assert.match(page, /name="group"/);
    assert.match(page, /name="role"/);
    assert.match(page, /name="user"/);
    let to = await send(base, ada, "/admin/membership", {
      group: groupId,
      role: "admin",
      user: beaId,
    });
    assert.equal(noteOf(to), "Membership was successfully created.");
    page = await open(base, ada, "/admin/membership");
    assert.match(page, /bea/);
    assert.match(page, />admin</);

    // A blank form is refused.
    to = await send(base, ada, "/admin/membership", { group: "", role: "", user: "" });
    assert.equal(to, "");

    // The Edit form changes a membership: Cy joins as a member, then is made an admin.
    to = await send(base, ada, "/admin/membership", {
      group: groupId,
      role: "member",
      user: cyId,
    });
    assert.equal(noteOf(to), "Membership was successfully created.");
    page = await open(base, ada, "/admin/membership");
    const cyMembership = [
      ...new Set(
        [...page.matchAll(/href="\/admin\/membership\/([0-9a-z]{26})"/g)].map((m) => m[1] ?? ""),
      ),
    ].find((id) => id !== adaMembership);
    assert.ok(cyMembership !== undefined, "cy's membership");
    page = await open(base, ada, `/admin/membership/${cyMembership}/edit`);
    assert.match(page, /Edit Membership #/);
    to = await send(base, ada, `/admin/membership/${cyMembership}`, {
      group: groupId,
      role: "admin",
      user: cyId,
    });
    assert.equal(noteOf(to), "Membership was successfully updated.");

    // Destroy removes a membership.
    to = await send(base, ada, `/admin/membership/${cyMembership}/destroy`, {});
    assert.equal(noteOf(to), "Membership was successfully destroyed.");
    page = await open(base, ada, "/admin/membership");
    assert.doesNotMatch(page, /cy/);

    // The old address opens the page here.
    page = await open(base, ada, "/admin/membership");
    assert.match(page, /<h1>Membership<\/h1>/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
