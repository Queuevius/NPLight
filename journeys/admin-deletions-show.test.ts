// The admin Deletion page: opens one deletion record, shows the old columns, and its Destroy
// removes the record. The old address /admin/deletions/:id opens it too.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { startRig } from "../tools/rig.ts";
import { openDatabase } from "../src/core/db/offers.ts";
import { setLevel } from "../src/core/permissions/offers.ts";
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

async function post(base: string, p: Person, type: string, title: string, parent = "") {
  const to = await send(base, p, "/posts/new", { type, parent, layer: "", title, body: title });
  return to.split("/").pop() ?? "";
}

test("the admin Deletion page works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");
    const subject = await post(base, ada, "subject", "Parks in Portland");
    const problem = await post(base, ada, "problem", "Too few benches", subject);

    // Ada deletes the problem; the old site wrote a Deletion record for it.
    await send(base, ada, `/posts/${problem}/delete`, { back: "/posts" });
    const [row] = await db.sql<
      { id: string; post_id: string; person_id: string; reason: string }[]
    >`
      select id, post_id, person_id, reason from posts_deletions order by at desc limit 1`;
    assert.ok(row !== undefined, "a deletion record was written");
    const deletionId = row.id;

    // Not for everyone.
    assert.equal(
      (await fetch(base + `/admin/deletions/${deletionId}`, { headers: { cookie: cookie(bea) } }))
        .status,
      404,
    );
    const adaId = (
      await db.sql<
        { person_id: string }[]
      >`select person_id from accounts_people where name = 'ada'`
    )[0]?.person_id;
    assert.ok(await setLevel(db, adaId ?? "", "admin"));

    // The record's page: the old columns, the post it deleted, and the Destroy button.
    let page = await open(base, ada, `/admin/deletions/${deletionId}`);
    assert.match(page, /<h1>Show Deletion #/);
    assert.match(page, />Deletable</);
    assert.match(page, />Too few benches</);
    assert.match(page, />Reason</);
    assert.match(page, />User</);
    assert.match(page, />Created at</);
    assert.match(page, />Updated at</);
    assert.match(page, /href="\/admin\/deletions\/[0-9a-z]{26}\/edit"/);
    assert.match(page, /action="\/admin\/deletions\/[0-9a-z]{26}\/destroy"/);

    // The old address opens the same page.
    page = await open(base, ada, `/admin/deletions/${deletionId}`);
    assert.match(page, /<h1>Show Deletion #/);

    // Destroy removes the record; the post stays deleted.
    const to = await send(base, ada, `/admin/deletions/${deletionId}/destroy`, {});
    assert.match(decodeURIComponent(to), /Deletion was successfully destroyed/);
    assert.equal(
      (await fetch(base + `/admin/deletions/${deletionId}`, { headers: { cookie: cookie(ada) } }))
        .status,
      404,
    );
    const left = await db.sql<{ n: number }[]>`
      select count(*)::int as n from posts_deletions where id = ${deletionId}`;
    assert.equal(left[0]?.n, 0);
    page = await open(base, ada, "/admin/posts?deleted_at=true");
    assert.match(page, /Too few benches/);

    // An old number finds the record the import copied.
    const oldId = oldSiteId("deletion", 7);
    await db.sql`
      insert into posts_deletions (id, post_id, person_id, reason, at)
      values (${oldId}, ${row.post_id}, ${row.person_id}, 'Old reason line', now())`;
    page = await open(base, ada, "/admin/deletions/7");
    assert.match(page, /<h1>Show Deletion #/);
    assert.match(page, /Old reason line/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
