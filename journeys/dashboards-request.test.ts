// The admin Request page: opens the list, shows the old columns, opens one record, sends the
// New and Edit forms, and its Destroy removes the record. The old address /admin/request
// opens it too.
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

test("the admin Request page works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");

    // Ada makes a group people ask to join; Bea asks to join it.
    const to = await send(base, ada, "/groups/new", {
      name: "Bird watchers",
      about: "Watching birds",
      join: "request",
    });
    const groupId = to.split("/").pop()?.split("?")[0] ?? "";
    assert.ok(groupId !== "", "group was made");
    await send(base, bea, `/groups/${groupId}/join`, {});

    // Not for everyone.
    assert.equal(
      (await fetch(base + "/admin/request", { headers: { cookie: cookie(bea) } })).status,
      404,
    );
    const adaId = (
      await db.sql<
        { person_id: string }[]
      >`select person_id from accounts_people where name = 'ada'`
    )[0]?.person_id;
    assert.ok(await setLevel(db, adaId ?? "", "admin"));

    // The list: the old columns and the ask.
    let page = await open(base, ada, "/admin/request");
    assert.match(page, /<h1>Requests<\/h1>/);
    assert.match(page, />Id</);
    assert.match(page, />Group</);
    assert.match(page, />User</);
    assert.match(page, />Created at</);
    assert.match(page, /Bird watchers/);
    assert.match(page, /bea/);
    const ids = [
      ...new Set(
        [...page.matchAll(/href="\/admin\/request\/([0-9a-z]{26})"/g)].map((m) => m[1] ?? ""),
      ),
    ];
    assert.equal(ids.length, 1, "one request shown");
    const requestId = ids[0] ?? "";

    // The old address opens the same list.
    page = await open(base, ada, "/admin/request");
    assert.match(page, /<h1>Requests<\/h1>/);

    // One record's page: the old fields, Edit and Destroy.
    page = await open(base, ada, `/admin/request/${requestId}`);
    assert.match(page, /<h1>Show Request #/);
    assert.match(page, />Group</);
    assert.match(page, />Bird watchers</);
    assert.match(page, />User</);
    assert.match(page, />bea</);
    assert.match(page, />Created at</);
    assert.match(page, />Updated at</);
    assert.match(page, new RegExp(`href="/admin/request/${requestId}/edit"`));
    assert.match(page, new RegExp(`action="/admin/request/${requestId}/destroy"`));

    // The Edit form changes the group.
    page = await open(base, ada, `/admin/request/${requestId}/edit`);
    assert.match(page, /<h1>Edit Request #/);
    assert.match(page, /action="\/admin\/request\/[0-9a-z]{26}"/);
    const to2 = await send(base, ada, `/admin/request/${requestId}`, {
      group: groupId,
      user:
        (
          await db.sql<
            { person_id: string }[]
          >`select person_id from accounts_people where name = 'bea'`
        )[0]?.person_id ?? "",
    });
    assert.match(decodeURIComponent(to2), /Request was successfully updated/);

    // The New form makes another ask.
    const to3 = await send(base, ada, "/admin/request/new", {
      group: groupId,
      user: adaId ?? "",
    });
    assert.match(decodeURIComponent(to3), /Request was successfully created/);
    page = await open(base, ada, "/admin/request");
    assert.match(page, /ada/);

    // Destroy removes the ask.
    const to4 = await send(base, ada, `/admin/request/${requestId}/destroy`, {});
    assert.match(decodeURIComponent(to4), /Request was successfully destroyed/);
    assert.equal(
      (await fetch(base + `/admin/request/${requestId}`, { headers: { cookie: cookie(ada) } }))
        .status,
      404,
    );
    const left = await db.sql<{ n: number }[]>`
      select count(*)::int as n from groups_members
      where group_id = ${groupId} and status = 'requested'`;
    assert.equal(left[0]?.n, 1, "only the new ask is left");
  } finally {
    await db.close();
    await rig.stop();
  }
});
