// Emails as the old site sent them: Forgot your password and its reset link, Password
// Changed, a message emailed right away for someone who chose that in Settings, and a daily
// email at the time and in the time zone they chose.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { startRig } from "../tools/rig.ts";
import { openDatabase } from "../src/core/db/offers.ts";

type Person = { jar: Map<string, string> };
type Sent = { to: string; subject: string; text: string };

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
  const body = await r.text();
  return { to: r.headers.get("location") ?? "", body };
}

async function open(base: string, p: Person, path: string): Promise<string> {
  const r = await fetch(base + path, { headers: { cookie: cookie(p) } });
  keep(p, r);
  return r.text();
}

const pass = () => `Aa1!${randomBytes(12).toString("base64url")}`;

async function join(base: string, name: string): Promise<Person> {
  const p: Person = { jar: new Map() };
  await send(base, p, "/accounts/sign-up", {
    name,
    email: `${name}@example.org`,
    password: pass(),
  });
  return p;
}

async function emails(base: string): Promise<Sent[]> {
  return (await (await fetch(base + "/test-rig/emails")).json()) as Sent[];
}

// Waits for an email the copy sends by itself (it looks every few seconds).
async function waitFor(base: string, found: (m: Sent) => boolean): Promise<Sent> {
  for (let i = 0; i < 60; i += 1) {
    const m = (await emails(base)).find(found);
    if (m !== undefined) return m;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("The email never came");
}

test("emails work like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    await join(base, "ada");
    const ben = await join(base, "ben");
    const idOf = async (name: string) =>
      (
        await db.sql<{ person_id: string }[]>`
          select person_id from accounts_people where name = ${name}`
      )[0]?.person_id ?? "";
    const adaId = await idOf("ada");
    const benId = await idOf("ben");

    // Forgot your password, from the Log in page; the old address opens the same page.
    const nobody: Person = { jar: new Map() };
    assert.match(await open(base, nobody, "/accounts/sign-in"), /Forgot your password\?/);
    let page = await open(base, nobody, "/users/password/new");
    assert.match(page, /Reset your password/);
    assert.match(page, /Send password reset email/);
    let r = await send(base, nobody, "/accounts/password/new", { email: "who@example.org" });
    assert.match(r.body, /Email not found/);
    r = await send(base, nobody, "/accounts/password/new", { email: "ADA@example.org" });
    page = await open(base, nobody, r.to);
    assert.match(page, /You will receive an email with instructions/);
    const reset = (await emails(base)).find((m) => m.subject === "Reset password instructions");
    assert.equal(reset?.to, "ada@example.org");
    const link = /https?:\/\/\S+reset_password_token=(\S+)/.exec(reset?.text ?? "");
    const code = link?.[1] ?? "";
    page = await open(base, nobody, `/accounts/password/edit?reset_password_token=${code}`);
    assert.match(page, /Change your password/);
    const fresh = pass();
    r = await send(base, nobody, "/accounts/password/edit", {
      reset_password_token: code,
      password: fresh,
      password_confirmation: "different",
    });
    assert.match(r.body, /Password confirmation doesn&#39;t match|confirmation doesn't match/);
    r = await send(base, nobody, "/accounts/password/edit", {
      reset_password_token: code,
      password: fresh,
      password_confirmation: fresh,
    });
    assert.match(decodeURIComponent(r.to), /changed successfully\. You are now signed in\./);
    assert.ok((await emails(base)).some((m) => m.subject === "Password Changed"));
    r = await send(base, nobody, "/accounts/password/edit", {
      reset_password_token: code,
      password: fresh,
      password_confirmation: fresh,
    });
    assert.match(r.body, /Reset password token is invalid/);
    const again: Person = { jar: new Map() };
    r = await send(base, again, "/accounts/sign-in", { email: "ada@example.org", password: fresh });
    assert.equal(r.to, "/posts", "the new password signs in");

    // Ben wants friend requests in a daily email, due now in UTC, and messages right away.
    const nowUtc = new Date().toISOString().slice(11, 16);
    await send(base, ben, "/notifications/settings", {
      "how:friend-request": "daily",
      "how:messages": "instant",
      daily_at: nowUtc,
      tz: "UTC",
    });
    await send(base, again, "/messages/add", { to: benId, note: "Hi Ben" });
    const daily = await waitFor(base, (m) => m.subject === "Today's Notifications");
    assert.equal(daily.to, "ben@example.org");
    assert.match(daily.text, /Hi ben!\n\nToday's Activity:/);
    assert.match(daily.text, /ada has send a Friend Request\nhttp\S+\/messages\/requests/);
    assert.match(daily.text, /Needpedia@gmail\.com/);

    // Friends now; Ada's message reaches Ben by email right away.
    const [ask] = await db.sql<{ id: string }[]>`select id from messages_requests`;
    await send(base, ben, "/messages/accept", { request: ask?.id ?? "" });
    const chat = (await send(base, again, "/messages/start", { to: benId })).to;
    const conversation = chat.split("/").pop() ?? "";
    await send(base, again, "/messages/send", { conversation, body: "Hello Ben" });
    const told = await waitFor(base, (m) => m.subject === "New Message");
    assert.equal(told.to, "ben@example.org");
    assert.match(told.text, /Hello ben!\n\nYou received a new message from ada/);
    assert.ok(told.text.includes(`/messages/c/${conversation}`));

    // Ada chose nothing: she gets no notice emails when Ben writes back.
    await send(base, ben, "/messages/send", { conversation, body: "Hi Ada" });
    await new Promise((res) => setTimeout(res, 6000));
    assert.ok(
      !(await emails(base)).some((m) => m.to === "ada@example.org" && m.subject === "New Message"),
    );
    assert.ok(adaId !== "");
  } finally {
    await db.close();
    await rig.stop();
  }
});
