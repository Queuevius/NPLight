// The master admin User Assistant Documents page (the old master_admin/user_assistant_documents
// dashboard): a master admin opens it at the old address, sees the documents with their title
// and change log, and can make, change and destroy one. Only master admins see it.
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

test("the master admin User Assistant Documents page works like the old dashboard", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");

    // Only master admins see the list.
    assert.equal(
      (
        await fetch(`${base}/master_admin/user_assistant_documents`, {
          headers: { cookie: cookie(bea) },
        })
      ).status,
      404,
    );
    const adaId = (
      await db.sql<
        { person_id: string }[]
      >`select person_id from accounts_people where name = 'ada'`
    )[0]?.person_id;
    assert.ok(await setLevel(db, adaId ?? "", "master_admin"));

    // The old address opens the list, with the old columns and a New button.
    let page = await open(base, ada, "/master_admin/user_assistant_documents");
    assert.match(page, /<h1>User Assistant Documents<\/h1>/);
    assert.match(page, />Id</);
    assert.match(page, />Title</);
    assert.match(page, />Change log</);
    assert.match(page, /New user assistant document/);

    // The New form makes a document.
    page = await open(base, ada, "/admin/user-documents/new");
    assert.match(page, /New User assistant document/);
    let to = await send(base, ada, "/admin/user-documents", {
      title: "A guide to the AI helper",
      description: "How the helper works.",
      change_log: "First version.",
      file_type: "application/pdf",
    });
    assert.match(decodeURIComponent(to), /User assistant document was successfully created/);
    page = await open(base, ada, "/admin/user-documents");
    assert.match(page, /A guide to the AI helper/);
    assert.match(page, /First version\./);

    // A blank title is refused.
    to = await send(base, ada, "/admin/user-documents", { title: "  " });
    assert.match(decodeURIComponent(to), /Title can't be blank/);

    // One document's own page shows its words.
    const id =
      (await db.sql<{ id: string }[]>`select id from admin_user_assistant_documents limit 1`)[0]
        ?.id ?? "";
    assert.ok(id.length > 0);
    page = await open(base, ada, `/admin/user-documents/${id}`);
    assert.match(page, /Show User assistant document #/);
    assert.match(page, /A guide to the AI helper/);
    assert.match(page, /How the helper works\./);

    // The Edit form changes it.
    page = await open(base, ada, `/admin/user-documents/${id}/edit`);
    assert.match(page, /Edit User assistant document #/);
    to = await send(base, ada, `/admin/user-documents/${id}`, {
      title: "A guide to the AI helper, second edition",
      description: "How the helper works, again.",
      change_log: "Second version.",
      file_type: "application/pdf",
    });
    assert.match(decodeURIComponent(to), /User assistant document was successfully updated/);
    page = await open(base, ada, `/admin/user-documents/${id}`);
    assert.match(page, /A guide to the AI helper, second edition/);
    assert.match(page, /Second version\./);

    // Destroy removes it.
    to = await send(base, ada, `/admin/user-documents/${id}/destroy`, {});
    assert.match(decodeURIComponent(to), /User assistant document was successfully destroyed/);
    page = await open(base, ada, "/admin/user-documents");
    assert.doesNotMatch(page, /A guide to the AI helper, second edition/);

    // The master admin area links to the list.
    page = await open(base, ada, "/master_admin");
    assert.match(page, /href="\/master_admin\/user_assistant_documents"/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
