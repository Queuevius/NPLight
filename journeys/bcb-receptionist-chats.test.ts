// Receptionist chats (LNP39): a chat quiet for three hours isn't reopened, past chats can be
// picked again, its person can delete test chats and people's chats, the ask page address has a
// Copy button, and its instructions show on the master admin AI Prompts page.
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

test("receptionist chats start fresh, can be picked again and deleted", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ana = await signUp(base, "ana");
    const ids = await db.sql<{ person_id: string }[]>`
      select person_id from accounts_people where name = 'ana'`;
    const anaId = ids[0]?.person_id ?? "";
    await send(base, ana, "/assistants/receptionist", { on: "yes", sheet: "Hi" });

    // The copy box, above Back to your BCB.
    let page = await open(base, ana, "/receptionist");
    assert.match(page, /data-copy-of="reception-address"/);
    assert.ok(page.indexOf("reception-copy") < page.indexOf("Back to your BCB"));
    assert.match(page, /copy-box\.js/);

    // Test chats: one, then a fresh one, then back to the first.
    let to = await send(base, ana, "/assistants/receptionist/try", { body: "first test" });
    page = await open(base, ana, to);
    assert.match(page, /first test/);
    page = await open(base, ana, "/receptionist?try=new");
    assert.doesNotMatch(page, /Stand-in reply to: first test/);
    to = await send(base, ana, "/assistants/receptionist/try", {
      chat: "new",
      body: "second test",
    });
    page = await open(base, ana, to);
    assert.match(page, /second test/);
    assert.doesNotMatch(page, /Stand-in reply to: first test/);
    assert.match(page, /\+ New chat/);
    assert.match(page, /aria-label="Delete this chat"/);
    const firstId =
      /try=([0-9a-z]+)#end"><span class="reception-side-title">first test/.exec(page)?.[1] ?? "";
    assert.ok(firstId);
    page = await open(base, ana, `/receptionist?try=${firstId}`);
    assert.match(page, /Stand-in reply to: first test/);
    // Test chats stay out of Conversations.
    assert.match(page, /Nobody has asked yet\./);

    // Bo asks; three hours later he starts fresh, and can open the old one.
    const bo = await signUp(base, "bo");
    to = await send(base, bo, "/assistants/ask/ana", { body: "old question" });
    page = await open(base, bo, to);
    assert.match(page, /Stand-in reply to: old question/);
    await db.sql`
      update assistants_reception_chats set updated_at = now() - interval '4 hours'
      where owner_id = ${anaId} and asker_name = 'bo'`;
    page = await open(base, bo, "/ask/ana");
    assert.doesNotMatch(page, /Stand-in reply to: old question/);
    assert.match(page, /\+ New chat/);
    assert.doesNotMatch(page, /Delete this chat/);
    const oldId =
      /chat=([0-9a-z]+)#end"><span class="reception-side-title">old question/.exec(page)?.[1] ?? "";
    assert.ok(oldId);
    page = await open(base, bo, `/ask/ana?chat=${oldId}`);
    assert.match(page, /Stand-in reply to: old question/);
    // Bo can't open someone else's chat by its number.
    page = await open(base, bo, `/ask/ana?chat=${firstId}`);
    assert.doesNotMatch(page, /first test/);
    to = await send(base, bo, "/assistants/ask/ana", { body: "new question" });
    page = await open(base, bo, to);
    assert.doesNotMatch(page, /Stand-in reply to: old question/);
    assert.match(page, /Stand-in reply to: new question/);

    // Ana deletes a test chat and one of Bo's.
    to = await send(base, ana, `/assistants/receptionist/chats/${firstId}/delete`, {
      back: "/receptionist?try=new#try",
    });
    assert.match(to, /^\/receptionist\?try=new/);
    page = await open(base, ana, "/receptionist");
    assert.doesNotMatch(page, />first test/);
    assert.match(page, /second test/);
    await send(base, ana, `/assistants/receptionist/chats/${oldId}/delete`, {});
    page = await open(base, ana, "/receptionist");
    assert.doesNotMatch(page, /old question/);
    assert.match(page, /new question/);
    // Bo can't delete Ana's chats.
    await send(
      base,
      bo,
      `/assistants/receptionist/chats/${to.match(/chat=([0-9a-z]+)/)?.[1] ?? ""}/delete`,
      {},
    );
    page = await open(base, ana, "/receptionist");
    assert.match(page, /new question/);

    // A master admin sees and can change its instructions with the other AIs'.
    assert.ok(await setLevel(db, anaId, "master_admin"));
    page = await open(base, ana, "/assistants/prompts");
    assert.match(page, /New Receptionists/);
    page = await open(base, ana, "/assistants/prompts/new?helper=Receptionist");
    assert.match(page, /Never pass on a message that is abusive, threatening/);
    await send(base, ana, "/assistants/prompts", {
      helper: "Receptionist",
      body: "You are {owner}'s receptionist. Say WAVE-123 always.",
    });
    // The saved version is the one used: trying it still answers.
    to = await send(base, ana, "/assistants/receptionist/try", { body: "hi after" });
    page = await open(base, ana, to);
    assert.match(page, /Stand-in reply to: hi after/);
    page = await open(base, ana, "/assistants/prompts");
    assert.match(page, /<td>Receptionist<\/td>/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
