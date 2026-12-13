// How Tos: a master admin writes, changes and removes entries on the old master admin list.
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

test("master admins keep the How Tos", async () => {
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
      (await open(base, ada, "/master_admin")).includes('href="/master_admin/how_tos">How Tos<'),
    );
    assert.equal(
      (await fetch(`${base}/master_admin/how_tos`, { headers: { cookie: cookie(bea) } })).status,
      404,
    );
    assert.match(await open(base, ada, "/master_admin/how_tos/new"), /New How to/);

    // Blank is refused; then two entries go in.
    let to = await send(base, ada, "/admin/how-tos", { title: "", body: "" });
    assert.match(decodeURIComponent(to), /can't be blank/);
    to = await send(base, ada, "/admin/how-tos", {
      title: "How to make a post",
      body: "<p>Press <b>New Post</b> and write.</p>",
    });
    assert.match(decodeURIComponent(to), /successfully created/);
    await send(base, ada, "/admin/how-tos", {
      title: "How to add a layer",
      body: "<p>Open the Layers menu.</p>",
    });
    let list = await open(base, ada, "/master_admin/how_tos");
    assert.match(list, /How to make a post/);
    assert.match(list, /Press New Post and write\./);

    // The same page at this copy's own address.
    assert.match(await open(base, ada, "/admin/how-tos"), /How to add a layer/);

    // Edit one, then remove it.
    const id = /href="\/admin\/how-tos\/([0-9a-z]{26})\/edit"/.exec(list)?.[1] ?? "";
    assert.match(await open(base, ada, `/master_admin/how_tos/${id}/edit`), /Edit How to/);
    to = await send(base, ada, `/admin/how-tos/${id}`, {
      title: "How to make a post, really",
      body: "<p>Press New Post.</p>",
    });
    assert.match(decodeURIComponent(to), /successfully updated/);
    list = await open(base, ada, "/master_admin/how_tos");
    assert.match(list, /How to make a post, really/);
    await send(base, bea, `/admin/how-tos/${id}/destroy`, {});
    assert.match(await open(base, ada, "/admin/how-tos"), /really/);
    await send(base, ada, `/admin/how-tos/${id}/destroy`, {});
    list = await open(base, ada, "/master_admin/how_tos");
    assert.doesNotMatch(list, /really/);
    assert.match(list, /How to add a layer/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
