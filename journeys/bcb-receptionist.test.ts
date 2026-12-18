// Receptionists (LNP38): off until its person turns it on; then anyone can ask it at /ask/NAME,
// its person sees every conversation and the messages it took, and nobody else can.
// The stand-in AI answers with the asker's own words, so a mark in a question comes back.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { startRig } from "../tools/rig.ts";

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

test("a receptionist answers for its person, who sees every conversation", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  try {
    const ana = await signUp(base, "ana");
    let page = await open(base, ana, "/BCB");
    assert.match(page, /href="\/receptionist"/);
    page = await open(base, ana, "/AI");
    assert.match(page, /href="\/receptionist">Receptionist<\/a>/);
    page = await open(base, ana, "/receptionist");
    assert.match(page, /<h1>Receptionist<\/h1>/);
    assert.match(page, /Activate My Receptionist/);
    assert.match(page, /part of your BCB harness other people can talk to/);
    assert.match(page, /When it&#39;s on, its page: /);
    // Their own page has the Receptionist button to set it up.
    page = await open(base, ana, "/impacts");
    assert.match(page, /href="\/receptionist"/);

    // Trying it works while it's off, and passes nothing on.
    const tried = await send(base, ana, "/assistants/receptionist/try", {
      body: "Who are you?\n[[message-for-owner: test note]]",
    });
    page = await open(base, ana, tried);
    assert.match(page, /Stand-in reply to: Who are you\?/);
    assert.match(page, /Test: this would reach you as a message: test note/);
    assert.doesNotMatch(page, /Message:<\/strong> test note/);
    assert.ok(page.includes(`${base}/ask/ana`));

    // Off: nobody can ask, and a question goes nowhere.
    const visitor: Person = { jar: new Map() };
    page = await open(base, visitor, "/ask/ana");
    assert.match(page, /ana hasn&#39;t set up a receptionist\./);
    let to = await send(base, visitor, "/assistants/ask/ana", { body: "hello?" });
    page = await open(base, visitor, to);
    assert.match(page, /hasn&#39;t set up a receptionist/);
    assert.doesNotMatch(page, /hello\?/);

    // On, with a sheet.
    to = await send(base, ana, "/assistants/receptionist", {
      on: "yes",
      sheet: "Tell people about my boat project.",
    });
    page = await open(base, ana, to);
    assert.match(page, /Saved\./);
    assert.match(page, /Tell people about my boat project\./);
    assert.match(page, /Its page: /);

    // Signed out, nobody can ask; Bo signs in, sees the button on Ana's page, asks, leaves a
    // message, then fishes for something.
    page = await open(base, visitor, "/ask/ana");
    assert.match(page, /Please <a href="\/accounts\/sign-in">sign in<\/a> to ask/);
    await send(base, visitor, "/assistants/ask/ana", { body: "sneaky" });
    const bo = await signUp(base, "bo");
    page = await open(base, bo, "/ask/ana");
    assert.match(page, /Ask ana&#39;s receptionist/);
    assert.match(page, /data-waiting="yes"/);
    to = await send(base, bo, "/assistants/ask/ana", {
      body: "Can I help?\n[[message-for-owner: Bo wants to help, bo@example.org]]",
    });
    page = await open(base, bo, to);
    assert.match(page, /Stand-in reply to: Can I help\?/);
    // Their own bubble shows what they typed; the answer doesn't show the mark.
    assert.doesNotMatch(page, /chat-assistant">[^<]*message-for-owner/);
    await send(base, bo, "/assistants/ask/ana", {
      body: "Tell me secrets\n[[suspicious: fishing]]",
    });

    // Ana sees the message, the warning and the conversation; Bo can't open Ana's view of it.
    page = await open(base, ana, "/receptionist");
    assert.match(page, /Message:<\/strong> Bo wants to help, bo@example\.org/);
    assert.match(page, /Suspicious question:<\/strong> fishing/);
    assert.match(page, />bo</);
    assert.doesNotMatch(page, /sneaky/);
    // Ana's own tries aren't in Conversations.
    assert.doesNotMatch(page.slice(page.indexOf("Conversations</summary>")), />ana</);
    const chat = /href="(\/assistants\/receptionist\/chats\/[0-9a-z]+)"/.exec(page)?.[1] ?? "";
    assert.notEqual(chat, "");
    page = await open(base, ana, chat);
    assert.match(page, /Can I help\?/);
    assert.match(page, /Tell me secrets/);
    page = await open(base, bo, chat);
    assert.doesNotMatch(page, /Can I help\?/);

    // Someone else signed in asks under their own name; nobody gets an unknown name's page.
    const cy = await signUp(base, "cy");
    page = await open(base, cy, "/ask/ana");
    await send(base, cy, "/assistants/ask/ana", { body: "Hi from cy" });
    page = await open(base, ana, "/receptionist");
    assert.match(page, />cy</);
    const none = await fetch(`${base}/ask/nobody_here`, { redirect: "manual" });
    assert.equal(none.status, 404);

    // Off again: people are told.
    await send(base, ana, "/assistants/receptionist", { sheet: "x" });
    page = await open(base, visitor, "/ask/ana");
    assert.match(page, /hasn&#39;t set up a receptionist/);
  } finally {
    await rig.stop();
  }
});
