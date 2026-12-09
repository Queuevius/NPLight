// Opens the master admin User AI Histories page (the old master_admin/user_ai_histories/show):
// a person's AI chats and messages, chosen by ?user_id= or ?uuid=. Sends the form, checks the
// page after each step, and checks the old address opens it here.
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

test("the master admin User AI Histories page works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ann = await join(base, "ann");
    const ben = await join(base, "ben");

    // Ann chats with the AI, making a thread with messages.
    let to = await send(base, ann, "/assistants/send", {
      body: "Hello there",
      thread: "",
      sidebar: "",
      post: "",
    });
    const thread = (to.match(/thread=([0-9a-z]{26})/) ?? [])[1] ?? "";
    assert.ok(thread !== "", "the chat has a thread");
    await send(base, ann, "/assistants/send", {
      body: "Second question",
      thread,
      sidebar: "",
      post: "",
    });

    // Not for everyone.
    assert.equal(
      (await fetch(`${base}/assistants/ai-histories`, { headers: { cookie: cookie(ben) } })).status,
      404,
    );

    const annId = (
      await db.sql<
        { person_id: string }[]
      >`select person_id from accounts_people where name = 'ann'`
    )[0]?.person_id;
    assert.ok(await setLevel(db, annId ?? "", "master_admin"));

    // The page opens with no user chosen.
    let page = await open(base, ann, "/assistants/ai-histories");
    assert.match(page, /<h1>User AI Histories<\/h1>/);
    assert.match(page, /No user chosen/);

    // The form picks a user by id and shows their chats and messages.
    page = await open(base, ann, `/assistants/ai-histories?user_id=${annId ?? ""}`);
    assert.match(page, />ann</);
    assert.match(page, /Hello there/);
    assert.match(page, /Stand-in reply to: Second question/);
    assert.match(page, /Thread ID/);
    assert.match(page, /Assistant/);

    // A user with no history shows the empty note.
    const benId = (
      await db.sql<
        { person_id: string }[]
      >`select person_id from accounts_people where name = 'ben'`
    )[0]?.person_id;
    page = await open(base, ann, `/assistants/ai-histories?user_id=${benId ?? ""}`);
    assert.match(page, /No AI history for this user/);

    // An unknown id shows no user.
    page = await open(base, ann, "/assistants/ai-histories?user_id=nobody");
    assert.match(page, /No user chosen/);

    // The old address opens the page here.
    const old = await fetch(`${base}/master_admin/user_ai_histories/show`, {
      headers: { cookie: cookie(ann), "x-np-old-address": "/master_admin/user_ai_histories/show" },
    });
    assert.equal(old.status, 200);
    assert.match(await old.text(), /<h1>User AI Histories<\/h1>/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
