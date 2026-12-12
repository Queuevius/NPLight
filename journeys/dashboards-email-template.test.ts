// Presses every button on the admin Email Templates page (the old dashboard over the
// email_templates table): opens it, makes a template, opens its page, edits it, and Destroys
// it, checking each step.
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

test("the admin Email Templates page works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ann = await join(base, "ann");
    const ben = await join(base, "ben");

    // Not for everyone.
    assert.equal(
      (await fetch(`${base}/admin/email_templates`, { headers: { cookie: cookie(ben) } })).status,
      404,
    );
    const annId = (
      await db.sql<
        { person_id: string }[]
      >`select person_id from accounts_people where name = 'ann'`
    )[0]?.person_id;
    assert.ok(await setLevel(db, annId ?? "", "admin"));

    // The list opens, empty, with the New email template button.
    let page = await open(base, ann, "/admin/email_templates");
    assert.match(page, /<h1>Email Templates<\/h1>/);
    assert.match(page, />New email template</);

    // The New form makes a template.
    page = await open(base, ann, "/admin/email_templates/new");
    assert.match(page, /<h1>New Email Template<\/h1>/);
    assert.match(page, />Name</);
    assert.match(page, />Subject</);
    assert.match(page, />Body</);
    let to = await send(base, ann, "/admin/email_templates/new", {
      name: "Welcome",
      subject: "Welcome to Needpedia",
      body: "Hello and welcome.",
    });
    assert.equal(noteOf(to), "Email template was successfully created.");

    // The list shows the row: Id, Name, Subject, Created at, Updated at, Show, Edit, Destroy.
    page = await open(base, ann, "/admin/email_templates");
    assert.match(page, />Id</);
    assert.match(page, />Name</);
    assert.match(page, />Subject</);
    assert.match(page, />Created at</);
    assert.match(page, />Updated at</);
    assert.match(page, />Welcome</);
    assert.match(page, />Show</);
    assert.match(page, />Edit</);
    assert.match(page, />Destroy</);

    // One template's page.
    const rowId = (page.match(/href="\/admin\/email_templates\/([0-9a-z]{26})"/) ?? [])[1] ?? "";
    assert.ok(rowId !== "", "the row has a page");
    page = await open(base, ann, `/admin/email_templates/${rowId}`);
    assert.match(page, /Show Welcome/);
    assert.match(page, />Welcome to Needpedia</);
    assert.match(page, />Hello and welcome\.</);

    // The Edit form changes it.
    page = await open(base, ann, `/admin/email_templates/${rowId}/edit`);
    assert.match(page, /Edit Welcome/);
    to = await send(base, ann, `/admin/email_templates/${rowId}`, {
      name: "Welcome",
      subject: "Welcome aboard",
      body: "Hello again.",
    });
    assert.equal(noteOf(to), "Email template was successfully updated.");
    page = await open(base, ann, `/admin/email_templates/${rowId}`);
    assert.match(page, />Welcome aboard</);
    assert.match(page, />Hello again\.</);

    // The old address opens the page here.
    const old = await fetch(`${base}/admin/email_templates`, {
      headers: { cookie: cookie(ann), "x-np-old-address": "/admin/email_templates" },
    });
    assert.equal(old.status, 200);
    assert.match(await old.text(), /<h1>Email Templates<\/h1>/);

    // Destroy removes it.
    to = await send(base, ann, `/admin/email_templates/${rowId}/destroy`, {});
    assert.equal(noteOf(to), "Email template was successfully destroyed.");
    page = await open(base, ann, "/admin/email_templates");
    assert.doesNotMatch(page, />Welcome</);
  } finally {
    await db.close();
    await rig.stop();
  }
});
