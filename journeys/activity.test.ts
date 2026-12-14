// The master admin Activity page and the phone alerts feed: people on the site right now, the
// server's load, and the old site's checker reporting with its key.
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
  return r;
}

async function open(base: string, p: Person, path: string): Promise<string> {
  const r = await fetch(base + path, { headers: { cookie: cookie(p), "user-agent": "Firefox" } });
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

type Feed = {
  now: { people: number; level: number; busy: number; disk: number };
  oldSite: { people: number; at: string | null };
  levels: number[];
  thresholds: { diskPercent: { on: number } };
  kinds: Record<string, string>;
  alerts: { n: number; kind: string; said: string }[];
};

test("the Activity page and the phone alerts feed", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const ada = await join(base, "ada");
    const bea = await join(base, "bea");
    const rows = await db.sql<{ person_id: string }[]>`
      select person_id from accounts_people where name = 'ada'
    `;
    const adaId = rows[0]?.person_id ?? "";
    assert.ok(adaId);

    // Not for everyone: a plain person cannot open it.
    const plain = await fetch(`${base}/master_admin/activity`, {
      headers: { cookie: cookie(bea) },
    });
    assert.equal(plain.status, 404);

    // A master admin finds it in the Master Admin Area and opens it.
    assert.ok(await setLevel(db, adaId, "master_admin"));
    assert.match(await open(base, ada, "/master_admin"), /href="\/master_admin\/activity"/);
    let page = await open(base, ada, "/master_admin/activity");
    assert.match(page, /<h1>Activity<\/h1>/);
    assert.match(page, /People on the site \(last 5 minutes\)/);
    assert.match(page, /Server: how busy/);
    assert.match(page, /Its checker has not reported yet\./);
    assert.match(page, /phone-alerts\/feed/);

    // The feed needs its key, shown on the page.
    assert.equal((await fetch(`${base}/phone-alerts/feed`)).status, 403);
    const feedAt = /phone-alerts\/feed\?key=([0-9a-z]+)/.exec(page)?.[1] ?? "";
    assert.ok(feedAt, "the page shows the feed address with its key");
    assert.match(page, /Checks for trouble/);
    assert.match(page, /ai-flag: /);
    // The feed: people seen just now, the level, the machine's numbers, every threshold.
    const feed = (await (await fetch(`${base}/phone-alerts/feed?key=${feedAt}`)).json()) as Feed;
    assert.equal(feed.thresholds.diskPercent.on, 85);
    assert.ok(typeof feed.kinds["people-up"] === "string");
    assert.ok(feed.now.people >= 1, "the people who just opened pages count");
    assert.ok(feed.now.level >= 1);
    assert.deepEqual(feed.levels, [1, 2, 5, 10, 20, 40, 80, 100, 120]);
    assert.ok(feed.now.disk > 0 && feed.now.disk <= 100);
    assert.equal(feed.oldSite.at, null);
    assert.ok(Array.isArray(feed.alerts));

    // The old site's checker: a wrong key is refused, the right one is kept.
    const guest: Person = { jar: new Map() };
    assert.equal((await send(base, guest, "/phone-alerts/old-site", { key: "x" })).status, 403);
    await db.sql`
      insert into phone_alerts_state (name, value) values ('old-site-key', 'k1')
      on conflict do nothing
    `;
    const kept = await db.sql<{ value: string }[]>`
      select value from phone_alerts_state where name = 'old-site-key'
    `;
    const key = kept[0]?.value ?? "";
    const ok = await send(base, guest, "/phone-alerts/old-site", { key, people: "3", robots: "7" });
    assert.equal(ok.status, 200);
    page = await open(base, ada, "/master_admin/activity");
    assert.match(page, /3 people and 7 robots in the last 5 minutes/);
    const after = (await (await fetch(`${base}/phone-alerts/feed?key=${feedAt}`)).json()) as Feed;
    assert.equal(after.oldSite.people, 3);
  } finally {
    await db.close();
    await rig.stop();
  }
});
