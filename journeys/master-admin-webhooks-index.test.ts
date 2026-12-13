// The master admin Webhook Settings page (old master_admin/webhooks): opens it, sends its
// form both ways and checks the page after each step. The old address /master_admin/webhooks
// opens it here.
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

test("the master admin Webhook Settings page works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");

    // Not for everyone: a plain person and an admin both get nothing.
    for (const path of ["/master_admin/webhooks", "/admin/webhooks"])
      assert.equal((await fetch(base + path, { headers: { cookie: cookie(bea) } })).status, 404);
    const adaId = (
      await db.sql<
        { person_id: string }[]
      >`select person_id from accounts_people where name = 'ada'`
    )[0]?.person_id;
    assert.ok(await setLevel(db, adaId ?? "", "admin"));
    assert.equal(
      (await fetch(base + "/admin/webhooks", { headers: { cookie: cookie(ada) } })).status,
      404,
      "an admin cannot open the master admin page",
    );
    assert.ok(await setLevel(db, adaId ?? "", "master_admin"));

    // The old address opens the page here.
    let page = await open(base, ada, "/master_admin/webhooks");
    assert.match(page, /<h2>Webhook Settings<\/h2>/);
    assert.match(page, /Enable receiving posts/);
    assert.match(page, /value="yes" checked/, "taking in posts starts on");

    // The Master Admin Area links it.
    page = await open(base, ada, "/master_admin");
    assert.match(page, /href="\/master_admin\/webhooks">Webhooks</);

    // Save with the box ticked keeps taking in posts on and says so.
    let to = await send(base, ada, "/admin/webhooks/update_settings", {
      receiving_enabled: "yes",
    });
    assert.match(decodeURIComponent(to), /Webhook settings updated\./);
    page = await open(base, ada, "/admin/webhooks");
    assert.match(page, /value="yes" checked/);

    // Save with the box unticked turns taking in posts off.
    to = await send(base, ada, "/admin/webhooks/update_settings", {});
    assert.match(decodeURIComponent(to), /Webhook settings updated\./);
    page = await open(base, ada, "/admin/webhooks");
    assert.doesNotMatch(page, /value="yes" checked/);

    // Save with the box ticked again turns it back on.
    await send(base, ada, "/admin/webhooks/update_settings", { receiving_enabled: "yes" });
    page = await open(base, ada, "/admin/webhooks");
    assert.match(page, /value="yes" checked/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
