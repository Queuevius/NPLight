// Opens the admin Connections page, checks its columns and the connections it shows, presses
// New, Edit and Destroy and sends each form, and checks the page after each step, as the old
// admin Connections list did.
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

test("the admin Connections page works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const ben = await join(base, "ben");
    const cal = await join(base, "cal");
    const idOf = async (name: string) => {
      const [row] = await db.sql<{ person_id: string }[]>`
        select person_id from accounts_people where name = ${name}
      `;
      return row?.person_id ?? "";
    };
    const adaId = await idOf("ada");
    const benId = await idOf("ben");
    const calId = await idOf("cal");

    // Not for everyone.
    assert.equal(
      (await fetch(base + "/admin/connections", { headers: { cookie: cookie(ben) } })).status,
      404,
    );
    assert.ok(await setLevel(db, adaId, "admin"));

    // The old address opens the page here.
    const swapped = await fetch(base + "/admin/connections", {
      headers: { cookie: cookie(ada) },
      redirect: "manual",
    });
    assert.equal(swapped.status, 200);

    // Two connections, as the old site kept them.
    await db.sql`insert into messages_friends (person_id, friend_id) values (${adaId}, ${benId})`;
    await db.sql`insert into messages_friends (person_id, friend_id) values (${benId}, ${calId})`;

    // The list: User, Friend, Id, Friend id, with New, Edit and Destroy.
    let page = await open(base, ada, "/admin/connections");
    assert.match(page, /<h1>Connections<\/h1>/);
    assert.match(page, />User</);
    assert.match(page, />Friend</);
    assert.match(page, />Friend id</);
    assert.match(page, /href="\/admin\/connections\/new"[\s\S]*?New connection/);
    assert.match(page, /<td>ada<\/td>/);
    assert.match(page, /<td>ben<\/td>/);
    assert.match(page, /<td>cal<\/td>/);
    assert.match(page, /\/admin\/connections\/[^"]+\/edit/);
    assert.match(page, /\/admin\/connections\/[^"]+\/destroy/);

    // The Show page: User, Friend, Id, Friend id, Created at, Updated at.
    const showId = `${adaId}-${benId}`;
    page = await open(base, ada, `/admin/connections/${showId}`);
    assert.match(page, /<h1>Show Connection #/);
    assert.match(page, /attribute-label">User</);
    assert.match(page, /attribute-label">Friend</);
    assert.match(page, /attribute-label">Friend id</);
    assert.match(page, /attribute-label">Created at</);
    assert.match(page, /attribute-label">Updated at</);

    // The New form makes a connection.
    page = await open(base, ada, "/admin/connections/new");
    assert.match(page, /<h1>New Connection<\/h1>/);
    assert.match(page, /name="person_id"/);
    assert.match(page, /name="friend_id"/);
    let to = await send(base, ada, "/admin/connections", {
      person_id: calId,
      friend_id: adaId,
    });
    assert.match(decodeURIComponent(to), /Connection was successfully created\./);
    const made = await db.sql<{ n: number }[]>`
      select count(*)::int as n from messages_friends
      where person_id = ${calId} and friend_id = ${adaId}
    `;
    assert.equal(made[0]?.n, 1);

    // The Edit form changes the friend.
    page = await open(base, ada, `/admin/connections/${showId}/edit`);
    assert.match(page, /<h1>Edit Connection #/);
    to = await send(base, ada, `/admin/connections/${showId}`, {
      person_id: adaId,
      friend_id: calId,
    });
    assert.match(decodeURIComponent(to), /Connection was successfully updated\./);
    const changed = await db.sql<{ n: number }[]>`
      select count(*)::int as n from messages_friends
      where person_id = ${adaId} and friend_id = ${calId}
    `;
    assert.equal(changed[0]?.n, 1);

    // Destroy removes a connection and says so.
    const editedId = `${adaId}-${calId}`;
    to = await send(base, ada, `/admin/connections/${editedId}/destroy`, {});
    assert.match(decodeURIComponent(to), /Connection was successfully destroyed\./);
    const left = await db.sql<{ n: number }[]>`
      select count(*)::int as n from messages_friends
      where person_id = ${adaId} and friend_id = ${calId}
    `;
    assert.equal(left[0]?.n, 0);
  } finally {
    await db.close();
    await rig.stop();
  }
});
