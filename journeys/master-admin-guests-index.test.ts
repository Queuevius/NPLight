// The master admin Guests list (the old master_admin/guests dashboard): a master admin opens it
// at the old address and sees the guests (visitors) the AI helper saw, with their ID, the
// internet address of their last message and the AI credits they have left, a search box and
// Prev/Next pages. Only master admins see it.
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

test("the master admin Guests list works like the old master_admin/guests dashboard", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    // A visitor chats with the AI helper, so the copy has a guest to list.
    const visitor: Person = { jar: new Map() };
    await open(base, visitor, "/assistants/chat?sidebar=false");
    await send(base, visitor, "/assistants/send", {
      body: "What is Needpedia?",
      sidebar: "false",
      thread: "",
      post: "",
    });
    const guestId = visitor.jar.get("np_visitor") ?? "";
    assert.ok(guestId.length > 0, "the visitor has an ID");

    const ada = await join(base, "ada");
    const bea = await join(base, "bea");

    // Only master admins see the list.
    assert.equal(
      (await fetch(`${base}/master_admin/guests`, { headers: { cookie: cookie(bea) } })).status,
      404,
    );
    const adaId = (
      await db.sql<
        { person_id: string }[]
      >`select person_id from accounts_people where name = 'ada'`
    )[0]?.person_id;
    assert.ok(await setLevel(db, adaId ?? "", "master_admin"));

    // The old address opens the list, with the old columns.
    let page = await open(base, ada, "/master_admin/guests");
    assert.match(page, />Guests</);
    assert.match(page, />Id</);
    assert.match(page, />Ip</);
    assert.match(page, />Remaining Tokens</);
    assert.match(page, new RegExp(guestId.slice(0, 8)));
    assert.match(page, /1994/, "the guest's credits are shown");

    // The search box narrows the list.
    page = await open(base, ada, `/master_admin/guests?search=${guestId.slice(0, 8)}`);
    assert.match(page, new RegExp(guestId.slice(0, 8)));
    page = await open(base, ada, "/master_admin/guests?search=nobodyhere");
    assert.doesNotMatch(page, new RegExp(guestId.slice(0, 8)));

    // The master admin area links to the list.
    page = await open(base, ada, "/master_admin");
    assert.match(page, /href="\/master_admin\/guests"/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
