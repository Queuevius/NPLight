// Preformatted Messages: a master admin writes, changes and removes entries on the old master
// admin list.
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

test("master admins keep the Preformatted Messages", async () => {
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

    // Only master admins see the list.
    assert.ok(
      (await open(base, ada, "/master_admin")).includes(
        'href="/master_admin/preformatted_messages">Preformatted Messages<',
      ),
    );
    assert.equal(
      (
        await fetch(`${base}/master_admin/preformatted_messages`, {
          headers: { cookie: cookie(bea) },
        })
      ).status,
      404,
    );
    assert.match(
      await open(base, ada, "/master_admin/preformatted_messages/new"),
      /New Preformatted message/,
    );

    // Blank is refused; then two entries go in.
    let to = await send(base, ada, "/admin/preformatted-messages", { title: "", body: "" });
    assert.match(decodeURIComponent(to), /can't be blank/);
    to = await send(base, ada, "/admin/preformatted-messages", {
      title: "Welcome",
      body: "<p>Welcome to Needpedia!</p>",
    });
    assert.match(decodeURIComponent(to), /successfully created/);
    await send(base, ada, "/admin/preformatted-messages", {
      title: "Please be kind",
      body: "<p>Be kind to one another.</p>",
    });
    let list = await open(base, ada, "/master_admin/preformatted_messages");
    assert.match(list, /Welcome/);
    assert.match(list, /Welcome to Needpedia!/);

    // The same page at this copy's own address.
    assert.match(await open(base, ada, "/admin/preformatted-messages"), /Please be kind/);

    // Edit one, then remove it.
    const id = /href="\/admin\/preformatted-messages\/([0-9a-z]{26})\/edit"/.exec(list)?.[1] ?? "";
    assert.match(
      await open(base, ada, `/master_admin/preformatted_messages/${id}/edit`),
      /Edit Preformatted message/,
    );
    to = await send(base, ada, `/admin/preformatted-messages/${id}`, {
      title: "Welcome, friend",
      body: "<p>Welcome to Needpedia, friend!</p>",
    });
    assert.match(decodeURIComponent(to), /successfully updated/);
    list = await open(base, ada, "/master_admin/preformatted_messages");
    assert.match(list, /Welcome, friend/);
    await send(base, bea, `/admin/preformatted-messages/${id}/destroy`, {});
    assert.match(await open(base, ada, "/admin/preformatted-messages"), /Welcome, friend/);
    await send(base, ada, `/admin/preformatted-messages/${id}/destroy`, {});
    list = await open(base, ada, "/master_admin/preformatted_messages");
    assert.doesNotMatch(list, /Welcome, friend/);
    assert.match(list, /Please be kind/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
