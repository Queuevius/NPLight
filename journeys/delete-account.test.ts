// Uses Delete account the way people would: the page saying what goes and what stays, then
// the button. Wiki posts stay as by "Deleted account"; the sign-in, Have posts, friends and
// pictures go, and groups they own pass to another member.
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

test("Delete account keeps wiki posts and removes the rest", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const password = "A-long-password-for-ada1";
    const ada: Person = { jar: new Map() };
    await send(base, ada, "/accounts/sign-up", { name: "ada", email: "ada@example.org", password });
    const ben = await join(base, "ben");
    const [row] = await db.sql<{ person_id: string }[]>`
      select person_id from accounts_people where name = 'ada'
    `;
    const adaId = row?.person_id ?? "";
    const [brow] = await db.sql<{ person_id: string }[]>`
      select person_id from accounts_people where name = 'ben'
    `;
    const benId = brow?.person_id ?? "";

    // Ada writes a Subject and a Have post, is friends with Ben, and owns a group Ben is in.
    let to = await send(base, ada, "/posts/new", {
      type: "subject",
      title: "Community gardens",
      body: "Land for growing food",
      tags: "garden",
    });
    const subject = to.split("/").pop() ?? "";
    to = await send(base, ada, "/posts/new", {
      type: "have",
      title: "garden tools to lend",
      body: "Two shovels and a rake",
      tags: "garden",
    });
    const have = to.split("/").pop() ?? "";
    await db.sql`insert into messages_friends (person_id, friend_id) values (${adaId}, ${benId})`;
    await db.sql`insert into messages_friends (person_id, friend_id) values (${benId}, ${adaId})`;
    await db.sql`
      insert into groups_groups (id, name, about, owner_id, join_mode)
      values ('groupone', 'Gardeners', '', ${adaId}, 'open')
    `;
    await db.sql`
      insert into groups_members (group_id, person_id, status) values ('groupone', ${benId}, 'member')
    `;

    // Settings links the page, which says what goes and what stays.
    let page = await open(base, ada, "/users/edit");
    assert.match(page, /href="\/accounts\/delete"/);
    page = await open(base, ada, "/accounts/delete");
    assert.match(page, /Delete your account\?/);
    assert.match(page, /Deleted account/);
    assert.match(page, /Yes, delete my account/);
    assert.match(page, /class="button button-main" href="\/users\/edit"/);

    to = await send(base, ada, "/accounts/delete", {});
    assert.match(to ?? "", /^\/accounts\/sign-in(\?|$)/);

    // The Subject stays, by "Deleted account"; the Have post is gone.
    page = await open(base, ben, `/posts/${subject}`);
    assert.match(page, /Community gardens/);
    assert.match(page, /Deleted account/);
    assert.doesNotMatch(page, />ada</);
    page = await open(base, ben, `/posts/${have}`);
    assert.doesNotMatch(page, /Two shovels and a rake/);
    const kept = await db.sql`select 1 from versions_versions where body like '%shovels%'`;
    assert.equal(kept.length, 0);

    // Ada can no longer sign in; her page is gone; Ben owns the group and has no friend left.
    page = await open(base, ada, "/users/edit");
    assert.doesNotMatch(page, /Your Updates/);
    const back: Person = { jar: new Map() };
    to = await send(base, back, "/accounts/sign-in", { email: "ada@example.org", password });
    assert.notEqual(to, "/posts");
    const [g] = await db.sql<
      { owner_id: string }[]
    >`select owner_id from groups_groups where id = 'groupone'`;
    assert.equal(g?.owner_id, benId);
    const friends = await db.sql`select 1 from messages_friends where person_id = ${benId}`;
    assert.equal(friends.length, 0);
  } finally {
    await db.close();
    await rig.stop();
  }
});
