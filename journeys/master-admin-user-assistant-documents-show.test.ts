// The master admin AI helper document page (the old master_admin/user_assistant_documents
// show page): a master admin opens one document at the old address and sees its fields, with
// Edit and Destroy. Only master admins see it.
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

test("the master admin AI helper document page works like the old show page", async () => {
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

    // A document, as the old site kept one; its ID here is worked out from the old number.
    const oldNumber = 5;
    const id = oldSiteId("user_assistant_document", oldNumber);
    await db.sql`
      insert into assistants_documents
        (id, title, description, change_log, file_name, file_url, file_type, person_id)
      values (${id}, ${"Helper notes"}, ${"What the helper knows."}, ${"First version."},
        ${"notes.pdf"}, ${"/files/notes.pdf"}, ${"application/pdf"}, ${adaId ?? null})`;

    // Only master admins see it.
    assert.equal(
      (
        await fetch(`${base}/master_admin/user_assistant_documents/${id}`, {
          headers: { cookie: cookie(bea) },
        })
      ).status,
      404,
    );

    // The old address opens the page, with the old fields and buttons.
    let page = await open(base, ada, `/master_admin/user_assistant_documents/${oldNumber}`);
    assert.match(page, /Show UserAssistantDocument #/);
    assert.match(page, />Id</);
    assert.match(page, />Change log</);
    assert.match(page, />Description</);
    assert.match(page, />File</);
    assert.match(page, />Title</);
    assert.match(page, />User</);
    assert.match(page, />Created at</);
    assert.match(page, />Updated at</);
    assert.match(page, /Helper notes/);
    assert.match(page, /What the helper knows\./);
    assert.match(page, /First version\./);
    assert.match(page, /notes\.pdf/);
    assert.match(page, /ada/);
    assert.match(page, /Edit UserAssistantDocument #/);
    assert.match(page, /Destroy/);

    // The Edit button opens the form; sending it changes the document.
    page = await open(base, ada, `/assistants/documents/${id}/edit`);
    assert.match(page, /Edit UserAssistantDocument #/);
    let to = await send(base, ada, `/assistants/documents/${id}`, {
      title: "Helper notes, revised",
      description: "What the helper now knows.",
      file: "/files/notes2.pdf",
      file_type: "application/pdf",
      change_log: "Second version.",
    });
    assert.match(to, new RegExp(`/assistants/documents/${id}`));
    page = await open(base, ada, `/master_admin/user_assistant_documents/${oldNumber}`);
    assert.match(page, /Helper notes, revised/);
    assert.match(page, /What the helper now knows\./);
    assert.match(page, /Second version\./);

    // The Destroy button removes it.
    to = await send(base, ada, `/assistants/documents/${id}/destroy`, {});
    assert.match(to, /\/admin/);
    assert.equal(
      (
        await fetch(`${base}/master_admin/user_assistant_documents/${id}`, {
          headers: { cookie: cookie(ada) },
        })
      ).status,
      404,
    );
  } finally {
    await db.close();
    await rig.stop();
  }
});
