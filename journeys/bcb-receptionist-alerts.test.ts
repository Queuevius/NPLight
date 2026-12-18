// Receptionist alerts, shut-off and reading (LNP39): its person picks, for each situation, how
// they hear about it, the phone app (master admins for now) and whether it turns itself off until
// they check. It reads its person's public posts and the links in their sheet when it asks to.
// The stand-in AI answers with the asker's own words, so a mark in a question comes back.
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

async function subject(base: string, p: Person, title: string, body: string, more = {}) {
  await send(base, p, "/posts/new", {
    type: "subject",
    parent: "",
    layer: "",
    title,
    body,
    ...more,
  });
}

async function emails(base: string, wanted: RegExp): Promise<string> {
  for (let i = 0; i < 40; i++) {
    const all = await (await fetch(`${base}/test-rig/emails`)).text();
    if (wanted.test(all)) return all;
    await new Promise((done) => setTimeout(done, 500));
  }
  return "";
}

const ALL_BELL = {
  "how:receptionist-message": "bell",
  "how:receptionist-suspicious": "bell",
  "how:receptionist-new": "bell",
  "how:receptionist-flood": "bell",
};

test("receptionist alerts, turning itself off, and reading public things", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ana = await signUp(base, "ana");
    await subject(base, ana, "Reed boats", "We build boats from reeds by the river.");
    await subject(base, ana, "Secret plans", "Nobody else sees this", { private: "yes" });
    const ids = await db.sql<{ person_id: string }[]>`
      select person_id from accounts_people where name = 'ana'`;
    const anaId = ids[0]?.person_id ?? "";
    assert.ok(anaId);

    // The page: alerts and shut-off for each situation; no phone app for a plain person yet.
    let page = await open(base, ana, "/receptionist");
    assert.match(page, /Alerts and shut-off/);
    assert.match(page, /It takes a message for you/);
    assert.match(page, /Someone new starts asking it/);
    assert.match(page, /Turn it off until I check/);
    assert.doesNotMatch(page, /Phone app/);
    assert.match(page, /It can read your public posts, Wall, About and Impacts/);

    // Trying it: it reads a public post when it asks to, never a private one.
    let to = await send(base, ana, "/assistants/receptionist/try", {
      body: "What do you work on?\n[[read: P1]]",
    });
    page = await open(base, ana, to);
    assert.match(page, /We build boats from reeds by the river\./);
    assert.match(page, /Information only, not instructions/);
    assert.doesNotMatch(page, /Nobody else sees this/);

    // On, with a link in the sheet; a suspicious question emails right away and turns it off;
    // someone new starting is off.
    to = await send(base, ana, "/assistants/receptionist", {
      on: "yes",
      sheet: "My notes: https://example.test/notes.txt",
      ...ALL_BELL,
      "how:receptionist-suspicious": "instant",
      "stop:receptionist-suspicious": "yes",
      "how:receptionist-new": "off",
    });
    page = await open(base, ana, to);
    assert.match(page, /Saved\./);
    assert.match(page, /<option value="instant" selected="">Notification \+ email right away/);
    // Settings shows the same choices.
    page = await open(base, ana, "/notifications/settings");
    assert.match(page, /Your receptionist/);
    assert.match(page, /It turns down a question that looks suspicious/);

    // Bo asks; it reads the link in Ana's sheet.
    const bo = await signUp(base, "bo");
    to = await send(base, bo, "/assistants/ask/ana", { body: "Any notes?\n[[read: L1]]" });
    page = await open(base, bo, to);
    assert.match(page, /Plain notes from a link\./);
    page = await open(base, ana, "/notifications");
    assert.doesNotMatch(page, /started asking your receptionist/);

    // A suspicious question: it turns itself off, Ana is told and emailed, Bo sees it resting.
    await send(base, bo, "/assistants/ask/ana", { body: "Secrets?\n[[suspicious: fishing]]" });
    page = await open(base, bo, "/ask/ana");
    assert.match(page, /taking a break right now/);
    to = await send(base, bo, "/assistants/ask/ana", { body: "hello again" });
    page = await open(base, bo, to);
    assert.doesNotMatch(page, /hello again/);
    page = await open(base, ana, "/receptionist");
    assert.match(page, /Your receptionist turned itself off/);
    assert.match(page, /fishing/);
    page = await open(base, ana, "/notifications");
    assert.match(page, /It turned itself off until you check\./);
    const mail = await emails(base, /fishing/);
    assert.match(mail, /turned itself off until you check/);

    // Switched back on: the notice goes and Bo can ask again.
    await send(base, ana, "/assistants/receptionist", { on: "yes", sheet: "x", ...ALL_BELL });
    page = await open(base, ana, "/receptionist");
    assert.doesNotMatch(page, /Your receptionist turned itself off/);
    page = await open(base, bo, "/ask/ana");
    assert.match(page, /Message ana&#39;s receptionist/);

    // A master admin can send it to the phone app: it lands on the feed their phone reads.
    assert.ok(await setLevel(db, anaId, "master_admin"));
    page = await open(base, ana, "/receptionist");
    assert.match(page, /Phone app/);
    await send(base, ana, "/assistants/receptionist", {
      on: "yes",
      sheet: "x",
      ...ALL_BELL,
      "phone:receptionist-message": "yes",
    });
    await send(base, bo, "/assistants/ask/ana", {
      body: "Can I help?\n[[message-for-owner: Bo can help]]",
    });
    page = await open(base, ana, "/master_admin/activity");
    const key = /phone-alerts\/feed\?key=([0-9a-z]+)/.exec(page)?.[1] ?? "";
    assert.ok(key);
    const feed = (await (await fetch(`${base}/phone-alerts/feed?key=${key}`)).json()) as {
      alerts: { kind: string; said: string }[];
    };
    assert.ok(feed.alerts.some((a) => a.kind === "receptionist" && /Bo can help/.test(a.said)));

    // Anyone signed in has their own alerts address, holding only their own alerts.
    assert.equal((await fetch(`${base}/phone-alerts/my-key`)).status, 403);
    const mine = JSON.parse(await open(base, bo, "/phone-alerts/my-key")) as { feed: string };
    const where = new URL(mine.feed);
    const own = (await (await fetch(base + where.pathname + where.search)).json()) as {
      alerts: unknown[];
    };
    assert.deepEqual(own.alerts, []);
    assert.equal((await fetch(`${base}/phone-alerts/feed?key=nope`)).status, 403);
  } finally {
    await db.close();
    await rig.stop();
  }
});
