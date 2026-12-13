// Opens the old Nuclear Note, What's New and Fediverse Inbox pages at needpedia.org's addresses,
// and the old addresses of Award Time Gig and the feedback form, and checks each answers as
// the old site did.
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

test("Nuclear Note, What's New and the Fediverse Inbox work like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");

    // Nuclear Note: an empty yellow box, then the note the master admins wrote.
    let page = await (await fetch(base + "/nuclear_note")).text();
    assert.match(page, /class="alert-box warning" role="alert">\s*<\/div>/);
    await db.sql`
      insert into site_pages_settings (id, nuclear_note) values ('settingone', 'Back soon')
    `;
    page = await (await fetch(base + "/nuclear_note")).text();
    assert.match(page, /class="alert-box warning" role="alert">\s*Back soon/);

    // What's New: the empty line, then each announcement, newest first.
    page = await open(base, ada, "/announcements");
    assert.match(page, /<h1>What(&#39;|')s New<\/h1>/);
    assert.match(page, /Exciting stuff coming very soon!/);
    await db.sql`
      insert into notifications_announcements (id, announcement_type, name, description, published_at)
      values ('annone', 'new', 'Maps', 'Pins on a map', '2026-12-05T10:00:00Z'),
        ('anntwo', 'fix', 'Sign in', ${"First part\n\nSecond part"}, '2026-12-08T10:00:00Z')
    `;
    page = await (await fetch(`${base}/announcements`)).text();
    assert.doesNotMatch(page, /Exciting stuff coming very soon!/);
    assert.match(page, /id="announcement_anntwo"[\s\S]*<hr\/?>[\s\S]*id="announcement_annone"/);
    assert.match(page, /href="\/announcements#announcement_anntwo"><strong>Dec 08<\/strong>/);
    assert.match(page, /class="text-danger">Fix:<\/strong> <strong>Sign in<\/strong>/);
    assert.match(page, /class="text-success">New:<\/strong>/);
    assert.match(page, /<p>First part<\/p><p>Second part<\/p>/);

    // Fediverse Inbox: sign in first, then the empty inbox and Follow Someone New.
    let r = await fetch(`${base}/federated_inbox`, { redirect: "manual" });
    assert.match(r.headers.get("location") ?? "", /^\/accounts\/sign-in(\?|$)/);
    page = await open(base, ada, "/federated_inbox");
    assert.match(page, /Fediverse Inbox/);
    assert.match(page, /Posts from people you follow across the Fediverse/);
    assert.match(page, /No federated posts yet\. Follow some users on the Fediverse/);
    assert.match(page, /Recent Notifications/);
    assert.match(page, /No new notifications/);
    assert.match(page, /href="\/fediverse"[^>]*>\s*Follow Someone New/);

    // Award Time Gig at its old address (a gig that is not there), and the feedback form.
    r = await fetch(`${base}/transactions/award?gig_id=12`, { redirect: "manual" });
    assert.match(r.headers.get("location") ?? "", /^\/accounts\/sign-in(\?|$)/);
    r = await fetch(`${base}/transactions/award?gig_id=12`, {
      redirect: "manual",
      headers: { cookie: cookie(ada) },
    });
    assert.equal(r.status, 404);
    page = await open(base, ada, "/feedbacks/new");
    assert.match(page, /User Survey/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
