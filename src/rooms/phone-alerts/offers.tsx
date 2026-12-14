// Room 21: Phone alerts. Watches how busy NP Light is: the people on the site right now and
// how hard its server works, plus the old site's visitors, reported by a small checker on the
// old server. Each minute it keeps a sample and, when a level is reached, writes an alert. The
// master admin Activity page shows it all; the phone app reads the alerts at /phone-alerts/feed.
import type { Context } from "hono";
import type { Kit, Reading, Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { actorOf, allowed } from "../../core/permissions/offers.ts";
import { newId } from "../../core/ids/offers.ts";
import { screen } from "../accounts/offers.tsx";

// Tony's levels (Nov 2026): people on the site at the same moment.
export const LEVELS = [1, 2, 5, 10, 20, 40, 80, 100, 120];
// A level counts as reached for 30 minutes after the busiest minute, so a quiet minute in the
// middle of a busy hour does not send a new alert when people come back.
const HOLD = "30 minutes";
// The server warnings: on at the first number, off again below the second.
const BUSY = [80, 50];
const MEMORY = [90, 75];
const DISK = [85, 80];
// The old site's checker reports each minute; silent this long means it or the old server
// stopped.
const SILENT_MS = 15 * 60 * 1000;

export function levelFor(people: number): number {
  let level = 0;
  for (const l of LEVELS) if (people >= l) level = l;
  return level;
}

export function levelWords(level: number): string {
  if (level === 0) return "No one on the site.";
  if (level === 1) return "Someone is on the site.";
  return `${level} or more people on the site at the same moment.`;
}

type Event = { n: string; at: Date; kind: string; level: number; people: number; said: string };

async function stateOf(db: Database, name: string): Promise<string> {
  const rows = await db.sql<{ value: string }[]>`
    select value from phone_alerts_state where name = ${name}
  `;
  return rows[0]?.value ?? "";
}

async function setState(db: Database, name: string, value: string): Promise<void> {
  const changed = await db.sql`update phone_alerts_state set value = ${value} where name = ${name}`;
  if (changed.count === 0) {
    await db.sql`
      insert into phone_alerts_state (name, value) values (${name}, ${value})
      on conflict do nothing
    `;
  }
}

// The key the old site's checker sends with each report, made the first time it is needed.
export async function oldSiteKey(db: Database): Promise<string> {
  const have = await stateOf(db, "old-site-key");
  if (have !== "") return have;
  await setState(db, "old-site-key", newId());
  return stateOf(db, "old-site-key");
}

async function alert(db: Database, kind: string, level: number, people: number, said: string) {
  await db.sql`
    insert into phone_alerts_events (kind, level, people, said)
    values (${kind}, ${level}, ${people}, ${said})
  `;
}

// A warning that turns on at one number and off below another, with an alert each way.
async function warning(
  db: Database,
  name: string,
  value: number,
  limits: number[],
  on: string,
  off: string,
): Promise<void> {
  const was = (await stateOf(db, name)) === "on";
  const [high, low] = [limits[0] ?? 100, limits[1] ?? 0];
  if (!was && value >= high) {
    await setState(db, name, "on");
    await alert(db, name, 0, 0, on);
  } else if (was && value < low) {
    await setState(db, name, "off");
    await alert(db, `${name}-over`, 0, 0, off);
  }
}

type OldSite = { people: number; robots: number; at: Date | null };

async function oldSite(db: Database): Promise<OldSite> {
  const at = await stateOf(db, "old-site-at");
  return {
    people: Number(await stateOf(db, "old-site-people")) || 0,
    robots: Number(await stateOf(db, "old-site-robots")) || 0,
    at: at === "" ? null : new Date(at),
  };
}

// One minute's look: keep a sample, then write the alerts it calls for.
export async function sample(db: Database, r: Reading): Promise<void> {
  const old = await oldSite(db);
  const fresh = old.at !== null && Date.now() - old.at.getTime() < 5 * 60 * 1000;
  await db.sql`
    insert into phone_alerts_samples (people, robots, pages, busy, memory, swap, disk, old_people)
    values (${r.people}, ${r.robots}, ${r.pagesLastMinute}, ${r.busy}, ${r.memory}, ${r.swap},
      ${r.disk}, ${fresh ? old.people : null})
  `;
  await db.sql`delete from phone_alerts_samples where at < now() - interval '14 days'`;
  const held = await db.sql<{ people: number | null; old: number | null }[]>`
    select max(people) as people, max(old_people) as old from phone_alerts_samples
    where at > now() - ${HOLD}::interval
  `;
  const peak = Math.max(r.people, held[0]?.people ?? 0);
  const level = levelFor(peak);
  const was = Number(await stateOf(db, "level")) || 0;
  if (level !== was) {
    await setState(db, "level", String(level));
    if (level > was) {
      const said =
        level === 1
          ? "Someone is on NP Light."
          : `${r.people} people on NP Light at once (level ${level}).`;
      await alert(db, "people-up", level, r.people, said);
    } else {
      const said =
        level === 0
          ? "NP Light is quiet again: no one for 30 minutes."
          : `Fewer people on NP Light now (level ${level}).`;
      await alert(db, "people-down", level, r.people, said);
    }
  }
  const busy = "Pick a bigger size in Infomaniak's panel if this keeps up.";
  await warning(
    db,
    "server-busy",
    r.busy,
    BUSY,
    `NP Light's server is ${r.busy}% busy. ${busy}`,
    "NP Light's server is calm again.",
  );
  await warning(
    db,
    "memory-low",
    r.memory,
    MEMORY,
    `NP Light's server memory is ${r.memory}% full. ${busy}`,
    "NP Light's server memory is fine again.",
  );
  await warning(
    db,
    "disk-full",
    r.disk,
    DISK,
    `NP Light's server disk is ${r.disk}% full. ${busy}`,
    "NP Light's server disk has room again.",
  );
  // The old site: visitors, quiet, and whether its checker still reports.
  if (old.at === null) return;
  const oldPeak = Math.max(fresh ? old.people : 0, held[0]?.old ?? 0);
  const oldWas = (await stateOf(db, "old-site-level")) === "1";
  if (oldPeak > 0 && !oldWas) {
    await setState(db, "old-site-level", "1");
    await alert(
      db,
      "old-site-visitors",
      1,
      old.people,
      `The old site has visitors: ${old.people} right now.`,
    );
  } else if (oldPeak === 0 && oldWas) {
    await setState(db, "old-site-level", "0");
    await alert(db, "old-site-quiet", 0, 0, "The old site is quiet again: no one for 30 minutes.");
  }
  const silent = Date.now() - old.at.getTime() > SILENT_MS;
  await warning(
    db,
    "old-site-silent",
    silent ? 1 : 0,
    [1, 1],
    "The old site's checker stopped reporting: the old server may be down.",
    "The old site's checker reports again.",
  );
}

async function events(db: Database, after: number, limit: number): Promise<Event[]> {
  return db.sql<Event[]>`
    select n::text as n, at, kind, level, people, said from phone_alerts_events
    where n > ${after} order by n desc limit ${limit}
  `;
}

async function peakToday(db: Database): Promise<number> {
  const rows = await db.sql<{ people: number | null }[]>`
    select max(people) as people from phone_alerts_samples
    where at > date_trunc('day', now() at time zone 'America/Los_Angeles')
      at time zone 'America/Los_Angeles'
  `;
  return rows[0]?.people ?? 0;
}

function portland(at: Date): string {
  return at.toLocaleString("en-US", {
    timeZone: "America/Los_Angeles",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

async function activityPage(c: Context, kit: Kit) {
  const r = kit.activity.now();
  const level = levelFor(r.people);
  const today = Math.max(r.people, await peakToday(kit.db));
  const old = await oldSite(kit.db);
  const list = (await events(kit.db, 0, 30)).map((e) => (
    <li>
      {portland(e.at)}: {e.said}
    </li>
  ));
  const feed = `${kit.home}/phone-alerts/feed`;
  const body = (
    <>
      <p>
        <a href="/master_admin">Master Admin Area</a>
      </p>
      <h1>Activity</h1>
      <h2>Right now</h2>
      <table class="old-table admin-small">
        <tbody>
          <tr>
            <td>People on the site (last 5 minutes)</td>
            <td>{r.people}</td>
          </tr>
          <tr>
            <td>Level</td>
            <td>
              {level}: {levelWords(level)}
            </td>
          </tr>
          <tr>
            <td>Most people at once today</td>
            <td>{today}</td>
          </tr>
          <tr>
            <td>Robots and search engines (last 5 minutes)</td>
            <td>{r.robots}</td>
          </tr>
          <tr>
            <td>Pages asked for in the last minute</td>
            <td>{r.pagesLastMinute}</td>
          </tr>
          <tr>
            <td>Server: how busy</td>
            <td>{r.busy}%</td>
          </tr>
          <tr>
            <td>Server: memory used</td>
            <td>
              {r.memory}% (spare memory on disk: {r.swap}% used)
            </td>
          </tr>
          <tr>
            <td>Server: disk used</td>
            <td>{r.disk}%</td>
          </tr>
        </tbody>
      </table>
      <h2>The old site</h2>
      {old.at === null ? (
        <p>Its checker has not reported yet.</p>
      ) : (
        <p>
          {old.people} people and {old.robots} robots in the last 5 minutes (checked{" "}
          {portland(old.at)}).
        </p>
      )}
      <h2>Alerts</h2>
      {list.length === 0 ? <p>No alerts yet.</p> : <ul>{list}</ul>}
      <h2>For the phone app</h2>
      <p>
        The alerts, newest first, as data: {feed} (add ?after=NUMBER for only the alerts after that
        one).
      </p>
      <p>Levels: {LEVELS.join(", ")} people on the site at the same moment.</p>
    </>
  );
  return screen(c, kit, "Activity", body);
}

export const room: Room = {
  key: "phone-alerts",
  mount(router, kit) {
    kit.every(60000, async () => {
      await oldSiteKey(kit.db);
      await sample(kit.db, kit.activity.now());
    });

    router.get("/", (c) => c.redirect("/phone-alerts/activity"));

    // The master admin Activity page (old-style address /master_admin/activity).
    router.get("/activity", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      return activityPage(c, kit);
    });

    // The alerts as data, for the phone app. Only numbers and short sentences, no names.
    router.get("/feed", async (c) => {
      const after = Number(c.req.query("after") ?? "0");
      const r = kit.activity.now();
      const old = await oldSite(kit.db);
      const list = await events(kit.db, Number.isFinite(after) && after > 0 ? after : 0, 50);
      return c.json({
        now: { ...r, level: levelFor(r.people) },
        oldSite: { people: old.people, robots: old.robots, at: old.at },
        levels: LEVELS,
        alerts: list.reverse().map((e) => ({ ...e, n: Number(e.n) })),
      });
    });

    // The old site's checker reports here each minute, with its key.
    router.post("/old-site", async (c) => {
      const form = await c.req.parseBody();
      const key = typeof form["key"] === "string" ? form["key"] : "";
      if (key === "" || key !== (await oldSiteKey(kit.db))) return c.text("wrong key", 403);
      const count = (v: unknown): string => String(Math.max(0, Math.floor(Number(v) || 0)));
      await setState(kit.db, "old-site-people", count(form["people"]));
      await setState(kit.db, "old-site-robots", count(form["robots"]));
      await setState(kit.db, "old-site-at", new Date().toISOString());
      return c.text("ok");
    });
  },
};
