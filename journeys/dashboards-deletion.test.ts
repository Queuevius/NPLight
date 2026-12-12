// Opens the master admin Deletions page, checks its columns and the Deletions lines it shows,
// presses each Destroy, and checks the page after each step, as the old dashboards/deletion
// page did.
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

async function post(base: string, p: Person, type: string, title: string, parent = "") {
  const to = await send(base, p, "/posts/new", { type, parent, layer: "", title, body: title });
  return to.split("/").pop() ?? "";
}

test("the master admin Deletions page works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");

    // Two posts, each deleted, so the old site writes a Deletions line for each.
    const first = await post(base, ada, "subject", "First Post");
    const second = await post(base, ada, "subject", "Second Post");
    await send(base, ada, `/posts/${first}/delete`, {});
    await send(base, ada, `/posts/${second}/delete`, {});

    // Not for everyone.
    assert.equal(
      (await fetch(base + "/admin/deletions", { headers: { cookie: cookie(bea) } })).status,
      404,
    );
    const adaId = (
      await db.sql<
        { person_id: string }[]
      >`select person_id from accounts_people where name = 'ada'`
    )[0]?.person_id;
    assert.ok(await setLevel(db, adaId ?? "", "master_admin"));

    // The old address opens the page here.
    const viaOld = await fetch(base + "/master_admin/deletions", {
      headers: { cookie: cookie(ada) },
    });
    assert.equal(viaOld.status, 200);
    assert.match(await viaOld.text(), /<h1>Deletions<\/h1>/);

    // The list: Id, Post, User, Reason, Created at, newest first.
    let page = await open(base, ada, "/admin/deletions");
    assert.match(page, /<h1>Deletions<\/h1>/);
    assert.match(page, />Post</);
    assert.match(page, />User</);
    assert.match(page, />Reason</);
    assert.match(page, />Created at</);
    assert.match(page, /First Post/);
    assert.match(page, /Second Post/);
    const reasons = [...page.matchAll(/<td>(Complete Post deletion[^<]*)<\/td>/g)].map((m) => m[1]);
    assert.equal(reasons.length, 2, "two Deletions lines");
    assert.match(reasons[0] ?? "", new RegExp(`post_id: ${second} `));
    assert.match(reasons[1] ?? "", new RegExp(`post_id: ${first} `));

    // Destroy on one Deletions line removes it and says so.
    const ids = [...page.matchAll(/action="\/admin\/deletions\/([0-9a-z]{26})\/destroy"/g)].map(
      (m) => m[1] ?? "",
    );
    assert.equal(ids.length, 2);
    const to = await send(base, ada, `/admin/deletions/${ids[0]}/destroy`, {});
    assert.match(decodeURIComponent(to), /Deletion was successfully destroyed\./);
    page = await open(base, ada, "/admin/deletions");
    assert.doesNotMatch(page, new RegExp(`post_id: ${second} `));
    assert.match(page, new RegExp(`post_id: ${first} `));

    // Destroy the last one; the list is empty.
    await send(base, ada, `/admin/deletions/${ids[1]}/destroy`, {});
    page = await open(base, ada, "/admin/deletions");
    assert.doesNotMatch(page, new RegExp(`post_id: ${first} `));
    const left = await db.sql<{ n: number }[]>`select count(*)::int as n from posts_deletions`;
    assert.equal(left[0]?.n, 0);
  } finally {
    await db.close();
    await rig.stop();
  }
});
