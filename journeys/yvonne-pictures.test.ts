// Pictures for Yvonne (LNP28): the picture button in her box, a picture sent with words and one
// without, shown in the chat to its owner only, read by the AI (the stand-in on the test copy
// says it got them), credits taken for each picture, wrong files and too many refused, and the
// pictures gone with a deleted chat.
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

// Sends a message to Yvonne the way her box does, with pictures.
async function ask(base: string, p: Person, words: string, files: Blob[], thread = "") {
  const form = new FormData();
  form.set("body", words);
  form.set("thread", thread);
  form.set("sidebar", "");
  form.set("post", "");
  form.set("group", "");
  for (const f of files) form.append("pictures", f, "picture");
  const r = await fetch(base + "/assistants/send", {
    method: "POST",
    redirect: "manual",
    headers: { cookie: cookie(p) },
    body: form,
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

const PNG = new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13])], {
  type: "image/png",
});
const JPEG = new Blob([new Uint8Array([255, 216, 255, 224, 0, 16])], { type: "image/jpeg" });

test("people send Yvonne pictures", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");
    let page = await open(base, ada, "/assistants");
    assert.ok(page.includes('enctype="multipart/form-data"'), "her box takes files");
    assert.ok(page.includes('data-send-pictures="yes"') && page.includes("Add a picture"));
    const credits = async () => {
      const rows = await db.sql<{ credits: number }[]>`
        select c.credits from assistants_credits c
        join accounts_people p on 'p' || p.person_id = c.holder where p.name = 'ada'`;
      return rows[0]?.credits ?? 0;
    };
    const before = await credits();

    // A picture with words: kept, shown, read by the AI, and 300 credits taken.
    let to = await ask(base, ada, "What plant is this?", [PNG]);
    const thread = /thread=([0-9a-z]{26})/.exec(to)?.[1] ?? "";
    assert.ok(thread !== "", "a chat started");
    page = await open(base, ada, `/assistants?thread=${thread}`);
    assert.ok(page.includes("Stand-in reply to: What plant is this? (and 1 picture)"), "AI saw it");
    const pictureAt = /src="(\/assistants\/pictures\/[0-9a-z]{26})"/.exec(page)?.[1] ?? "";
    assert.ok(pictureAt !== "", "the picture shows in the chat");
    const spent = before - (await credits());
    assert.ok(spent >= 300, `a picture takes 300 credits (took ${spent})`);
    let r = await fetch(base + pictureAt, { headers: { cookie: cookie(ada) } });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("content-type"), "image/png");
    r = await fetch(base + pictureAt, { headers: { cookie: cookie(bea) } });
    assert.equal(r.status, 404, "nobody else sees it");
    await r.text();

    // A picture with no words, and two at once.
    to = await ask(base, ada, "", [JPEG, PNG], thread);
    page = await open(base, ada, `/assistants?thread=${thread}`);
    assert.ok(page.includes("(and 2 pictures)"), "two pictures read");

    // Wrong files and too many are refused, with a note.
    to = await ask(base, ada, "This one?", [new Blob(["just words"], { type: "image/png" })]);
    assert.ok(decodeURIComponent(to).includes("Pictures must be JPEG or PNG."), "not a picture");
    to = await ask(base, ada, "All of these?", [PNG, PNG, PNG, PNG, PNG], thread);
    assert.ok(decodeURIComponent(to).includes("at most 4 pictures"), "too many");
    const kept = await db.sql<{ n: number }[]>`
      select count(*)::int as n from assistants_pictures where thread_id = ${thread}`;
    assert.equal(kept[0]?.n, 3, "only the good ones are kept");

    // Deleting the chat takes its pictures with it.
    await send(base, ada, `/assistants/threads/${thread}/delete`, {});
    r = await fetch(base + pictureAt, { headers: { cookie: cookie(ada) } });
    assert.equal(r.status, 404, "gone with the chat");
    await r.text();
  } finally {
    await db.close();
    await rig.stop();
  }
});
