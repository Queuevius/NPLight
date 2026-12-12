// Presses every button on the master admin Webhook Configurations page (the old dashboard over
// the webhook_configurations table): opens it, makes a webhook, opens its page, edits it, and
// Destroys it, checking each step.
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

test("the master admin Webhook Configurations page works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ann = await join(base, "ann");
    const ben = await join(base, "ben");

    // Not for everyone.
    assert.equal(
      (await fetch(`${base}/admin/webhook_configurations`, { headers: { cookie: cookie(ben) } }))
        .status,
      404,
    );
    const annId = (
      await db.sql<
        { person_id: string }[]
      >`select person_id from accounts_people where name = 'ann'`
    )[0]?.person_id;
    assert.ok(await setLevel(db, annId ?? "", "master_admin"));

    // The list opens, empty, with the New webhook configuration button.
    let page = await open(base, ann, "/admin/webhook_configurations");
    assert.match(page, /<h1>Webhook Configurations<\/h1>/);
    assert.match(page, />New webhook configuration</);

    // The New form makes a webhook.
    page = await open(base, ann, "/admin/webhook_configurations/new");
    assert.match(page, /<h1>New Webhook Configuration<\/h1>/);
    assert.match(page, />Url</);
    let to = await send(base, ann, "/admin/webhook_configurations/new", {
      url: "https://example.org/hooks/needpedia",
    });
    assert.equal(noteOf(to), "Webhook configuration was successfully created.");

    // The list shows the row: Id, Url, Created at, Updated at, Show, Edit, Destroy.
    page = await open(base, ann, "/admin/webhook_configurations");
    assert.match(page, />Id</);
    assert.match(page, />Url</);
    assert.match(page, />Created at</);
    assert.match(page, />Updated at</);
    assert.match(page, /https:\/\/example\.org\/hooks\/needpedia/);
    assert.match(page, />Show</);
    assert.match(page, />Edit</);
    assert.match(page, />Destroy</);

    // One webhook's page.
    const rowId =
      (page.match(/href="\/admin\/webhook_configurations\/([0-9a-z]{26})"/) ?? [])[1] ?? "";
    assert.ok(rowId !== "", "the row has a page");
    page = await open(base, ann, `/admin/webhook_configurations/${rowId}`);
    assert.match(page, /Show Webhook Configuration/);
    assert.match(page, /https:\/\/example\.org\/hooks\/needpedia/);

    // The Edit form changes it.
    page = await open(base, ann, `/admin/webhook_configurations/${rowId}/edit`);
    assert.match(page, /Edit Webhook Configuration/);
    to = await send(base, ann, `/admin/webhook_configurations/${rowId}`, {
      url: "https://example.org/hooks/needpedia-two",
    });
    assert.equal(noteOf(to), "Webhook configuration was successfully updated.");
    page = await open(base, ann, `/admin/webhook_configurations/${rowId}`);
    assert.match(page, /https:\/\/example\.org\/hooks\/needpedia-two/);

    // The old address opens the page here.
    const old = await fetch(`${base}/master_admin/webhook_configurations`, {
      headers: {
        cookie: cookie(ann),
        "x-np-old-address": "/master_admin/webhook_configurations",
      },
    });
    assert.equal(old.status, 200);
    assert.match(await old.text(), /<h1>Webhook Configurations<\/h1>/);

    // Destroy removes it.
    to = await send(base, ann, `/admin/webhook_configurations/${rowId}/destroy`, {});
    assert.equal(noteOf(to), "Webhook configuration was successfully destroyed.");
    page = await open(base, ann, "/admin/webhook_configurations");
    assert.doesNotMatch(page, /https:\/\/example\.org\/hooks\/needpedia-two/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
