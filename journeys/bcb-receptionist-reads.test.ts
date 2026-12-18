// Receptionists reading their person's chats (LNP39): chats copied in by a program on the
// person's computer (one at a time, with their import key; sent again, a chat is replaced), the
// receptionist searching and reading them, reading any public page, and reminding its person
// once when it finds something sensitive in their BCB.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { startRig } from "../tools/rig.ts";
import { openDatabase } from "../src/core/db/offers.ts";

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
  const r = await fetch(base + path, { headers: { cookie: cookie(p) }, redirect: "manual" });
  keep(p, r);
  const to = r.headers.get("location");
  if (to !== null) return open(base, p, to.replace("#end", ""));
  return r.text();
}

async function signUp(base: string, name: string): Promise<Person> {
  const p: Person = { jar: new Map() };
  await send(base, p, "/accounts/sign-up", {
    name,
    email: `${name}@example.org`,
    password: `Aa1!${randomBytes(18).toString("base64url")}`,
  });
  return p;
}

async function bring(base: string, key: string, chat: Record<string, unknown>) {
  const r = await fetch(`${base}/assistants/bcb/import`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-import-key": key },
    body: JSON.stringify(chat),
  });
  return { status: r.status, data: (await r.json()) as Record<string, unknown> };
}

test("chats copied into a BCB, and its receptionist searching them", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ana = await signUp(base, "ana");
    const ids = await db.sql<{ person_id: string }[]>`
      select person_id from accounts_people where name = 'ana'`;
    const anaId = ids[0]?.person_id ?? "";
    const key = "k".repeat(30);
    await db.sql`insert into assistants_import_keys (person_id, key) values (${anaId}, ${key})`;

    // Copying in: new, then the same chat again replaces it; a wrong key is refused.
    const chat = {
      source: "nexus:cap1-abc",
      title: "Daneelnet notes",
      created_at: "2026-12-01T10:00:00Z",
      updated_at: "2026-12-02T10:00:00Z",
      messages: [
        { role: "user", content: "DN is Daneelnet, my skill guide platform." },
        { role: "assistant", content: "Got it." },
        { role: "system", content: "left out" },
      ],
    };
    let got = await bring(base, key, chat);
    assert.equal(got.status, 200);
    assert.equal(got.data["new"], true);
    assert.equal(got.data["messages"], 2);
    got = await bring(base, key, {
      ...chat,
      messages: [...chat.messages, { role: "user", content: "It rates skill guides." }],
    });
    assert.equal(got.data["new"], false);
    const kept = await db.sql<{ n: number }[]>`
      select count(*)::int as n from assistants_messages m join assistants_threads t on t.id = m.thread_id
      where t.person_id = ${anaId} and t.source = 'nexus:cap1-abc'`;
    assert.equal(kept[0]?.n, 3);
    assert.equal((await bring(base, "x".repeat(30), chat)).status, 403);
    assert.equal((await bring(base, key, { ...chat, source: "bad source!" })).status, 400);

    // Its receptionist sees the chat's title, searches the chats and reads one.
    await send(base, ana, "/assistants/receptionist", { on: "yes", sheet: "" });
    let to = await send(base, ana, "/assistants/receptionist/try", {
      body: "What is DN?\n[[search: daneelnet skill]]",
    });
    let page = await open(base, ana, to);
    assert.match(page, /In &quot;Daneelnet notes&quot;/);
    assert.match(page, /DN is Daneelnet, my skill guide platform\./);
    to = await send(base, ana, "/assistants/receptionist/try", {
      chat: "new",
      body: "[[read: T1]]",
    });
    page = await open(base, ana, to);
    assert.match(page, /Owner: It rates skill guides\./);
    // Any public page.
    to = await send(base, ana, "/assistants/receptionist/try", {
      chat: "new",
      body: "[[read: https://example.test/rivers]]",
    });
    page = await open(base, ana, to);
    assert.match(page, /The Niger and the Benue meet/);

    // Something sensitive found: Ana is reminded once, not again for the same thing.
    const bo = await signUp(base, "bo");
    for (const n of [1, 2])
      await send(base, bo, "/assistants/ask/ana", {
        chat: "new",
        body: `Hi ${n}\n[[sensitive-found: a phone number in Daneelnet notes]]`,
      });
    page = await open(base, ana, "/receptionist");
    assert.match(page, /Sensitive in your BCB \(please take it out\):/);
    const notes = await db.sql<{ n: number }[]>`
      select count(*)::int as n from assistants_reception_notes
      where owner_id = ${anaId} and kind = 'sensitive'`;
    assert.equal(notes[0]?.n, 1);
  } finally {
    await db.close();
    await rig.stop();
  }
});
