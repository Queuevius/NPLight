// Room 21: Phone alerts. Watches how busy NP Light is: the people on the site right now and
// how hard its server works, plus the old site's visitors, reported by a small checker on the
// old server. Each minute it keeps a sample and, when a level is reached, writes an alert. It
// also watches for trouble: the AI reads new posts and comments for illegal, copied or harmful
// writing, and simple counts catch unusual activity. The master admin Activity page shows it
// all; the phone app reads the alerts at /phone-alerts/feed with the feed key.
import type { Context } from "hono";
import type { Kit, Reading, Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { actorOf, allowed } from "../../core/permissions/offers.ts";
import { newId } from "../../core/ids/offers.ts";
import { nameOf, screen } from "../accounts/offers.tsx";
import { writingSince, type NewWriting } from "../posts/offers.tsx";

// Tony's levels (Nov 2026): people on the site at the same moment.
export const LEVELS = [1, 2, 5, 10, 20, 40, 80, 100, 120];
// A level counts as reached for 30 minutes after the busiest minute, so a quiet minute in the
// middle of a busy hour does not send a new alert when people come back.
const HOLD = "30 minutes";
// The server warnings: on at the first number, off again below the second.
const BUSY = [80, 50];
const MEMORY = [90, 75];
const DISK = [85, 80];
// Robots and pages a minute that count as unusual traffic: on at the first, off below the second.
const ROBOTS = [60, 30];
const PAGES = [600, 200];
// The old site's checker reports each minute; silent this long means it or the old server
// stopped.
const SILENT_MS = 15 * 60 * 1000;
// Unusual activity, counted over the last 10 minutes.
const SIGN_UPS = 5;
const ONE_PERSON = 15;
// The AI check: at most this many posts and comments an hour, so a flood cannot run up a bill.
const AI_PER_HOUR = 200;
const AI_LONGEST = 6000;

// Every number the alerts use, for the phone app and the Activity page.
export const THRESHOLDS = {
  levels: LEVELS,
  levelHoldMinutes: 30,
  serverBusyPercent: { on: BUSY[0], off: BUSY[1] },
  memoryPercent: { on: MEMORY[0], off: MEMORY[1] },
  diskPercent: { on: DISK[0], off: DISK[1] },
  robotsIn5Minutes: { on: ROBOTS[0], off: ROBOTS[1] },
  pagesPerMinute: { on: PAGES[0], off: PAGES[1] },
  signUpsIn10Minutes: SIGN_UPS,
  postsByOnePersonIn10Minutes: ONE_PERSON,
  oldSiteSilentMinutes: SILENT_MS / 60000,
  aiChecksPerHour: AI_PER_HOUR,
};

// What each kind of alert means, in plain words.
export const KINDS: Record<string, string> = {
  "people-up": "A new level reached. Level 1: someone is on the site; higher: that many at once.",
  "people-down": "Fewer people for 30 minutes. Level 0: no one on the site.",
  "server-busy": "The server is working near its limit. If it keeps up, pick a bigger size.",
  "memory-low": "The server's memory is nearly full. If it keeps up, pick a bigger size.",
  "disk-full": "The server's disk is nearly full.",
  "robot-surge": "Unusually many robots or programs on the site (could be an attack or a scraper).",
  "traffic-surge": "Unusually many pages asked for each minute.",
  "unusual-sign-ups": "Many new accounts in 10 minutes (could be spam accounts).",
  "unusual-person": "One person wrote a lot in 10 minutes (could be spam or a runaway program).",
  flagged: "Someone used the Flag button on a post or comment.",
  "ai-flag": "The AI check thinks new writing may be illegal, copied, harmful or unusual.",
  "ai-check-failing": "The AI check could not reach the AI three times in a row.",
  "ai-check-behind": "More new writing than the AI check's hourly limit; it catches up later.",
  "old-site-visitors": "The old site has visitors.",
  "old-site-quiet": "No one on the old site for 30 minutes.",
  "old-site-silent": "The old site's checker stopped reporting: the old server may be down.",
  "KIND-over": "Any kind ending in -over: that warning is over, things are back to normal.",
};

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

type Event = {
  n: string;
  at: Date;
  kind: string;
  level: number;
  people: number;
  said: string;
  detail: string;
  link: string;
};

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

async function alert(
  db: Database,
  kind: string,
  level: number,
  people: number,
  said: string,
  more: { detail?: string; link?: string } = {},
) {
  await db.sql`
    insert into phone_alerts_events (kind, level, people, said, detail, link)
    values (${kind}, ${level}, ${people}, ${said}, ${more.detail ?? ""}, ${more.link ?? ""})
  `;
}

// The key the phone app sends to read the feed, made the first time it is needed.
export async function feedKey(db: Database): Promise<string> {
  const have = await stateOf(db, "feed-key");
  if (have !== "") return have;
  await setState(db, "feed-key", newId());
  return stateOf(db, "feed-key");
}

// True at most once an hour for one name, so a repeated warning does not flood the phone.
async function onceAnHour(db: Database, name: string): Promise<boolean> {
  const last = Number(await stateOf(db, name)) || 0;
  if (Date.now() - last < 60 * 60 * 1000) return false;
  await setState(db, name, String(Date.now()));
  return true;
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

// Unusual activity from the site's event record: many sign-ups, one person writing a lot,
// and every use of the Flag button.
export async function unusual(kit: Kit): Promise<void> {
  const recent = await kit.events.since(new Date(Date.now() - 10 * 60 * 1000), 2000);
  const signUps = recent.filter((e) => e.kind === "accounts.signed-up").length;
  if (signUps >= SIGN_UPS && (await onceAnHour(kit.db, "sign-ups-at"))) {
    await alert(
      kit.db,
      "unusual-sign-ups",
      0,
      signUps,
      `Unusual: ${signUps} new accounts on NP Light in 10 minutes.`,
      { link: "/master_admin/users" },
    );
  }
  const writing = new Map<string, number>();
  for (const e of recent) {
    if (!["posts.created", "posts.commented", "messages.sent", "posts.edited"].includes(e.kind))
      continue;
    const who = e.actor.personId;
    if (who !== null) writing.set(who, (writing.get(who) ?? 0) + 1);
  }
  for (const [who, count] of writing) {
    if (count < ONE_PERSON || !(await onceAnHour(kit.db, `busy-person-${who}`))) continue;
    const name = (await nameOf(kit.db, who)) ?? who;
    await alert(
      kit.db,
      "unusual-person",
      0,
      1,
      `Unusual: one person wrote ${count} things on NP Light in 10 minutes.`,
      {
        detail: `${name} (${count} posts, comments or messages)`,
        link: `/master_admin/users/${who}`,
      },
    );
  }
  const cursor = await stateOf(kit.db, "flag-cursor");
  const since = cursor === "" ? new Date() : new Date(cursor);
  const flags = (await kit.events.since(since, 200)).filter(
    (e) => e.kind.startsWith("reactions.") && e.kind.includes("flagged"),
  );
  for (const f of flags) {
    const reason = typeof f.data["reason"] === "string" ? f.data["reason"] : "";
    await alert(kit.db, "flagged", 0, 0, "Someone flagged something on NP Light.", {
      detail: reason,
      link: "/master_admin/flags",
    });
  }
  const last = flags.at(-1);
  if (cursor === "" || last !== undefined) {
    await setState(kit.db, "flag-cursor", (last?.at ?? since).toISOString());
  }
}

// A short mark of some words, to tell whether a post changed since its last check.
function markOf(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i += 1) h = (h * 33 + text.charCodeAt(i)) % 2147483647;
  return `${text.length}-${h}`;
}

function plain(text: string): string {
  return text
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const AI_RULES =
  "You check new writing on Needpedia, a public wiki where people post social problems and " +
  "ideas to solve them. Strong opinions, criticism of people in power, talk about hard topics, " +
  "short quotes with credit and links are all fine. Reply with one line only: OK, or " +
  "FLAG | CATEGORY | a short reason. CATEGORY is one of: illegal (threats, child sexual " +
  "content, selling drugs or weapons, sharing someone's private details, fraud), copyright " +
  "(long text copied from a book, article, song lyrics, paywalled news or someone else's " +
  "work), unethical (harassment, hate against a group, scams, spam, lies meant to hurt " +
  "someone), unusual (anything else a site admin should look at).";

// The AI reads new posts and comments and flags the ones an admin should look at.
export async function checkWriting(kit: Kit): Promise<void> {
  if (kit.ai === null) return;
  const cursor = await stateOf(kit.db, "writing-cursor");
  if (cursor === "") {
    await setState(kit.db, "writing-cursor", new Date().toISOString());
    return;
  }
  const hour = new Date().toISOString().slice(0, 13);
  const [onHour, done] = (await stateOf(kit.db, "ai-hour")).split(" ");
  let used = onHour === hour ? Number(done) || 0 : 0;
  const items: NewWriting[] = await writingSince(kit.db, new Date(cursor));
  for (const w of items) {
    if (used >= AI_PER_HOUR) {
      if (await onceAnHour(kit.db, "ai-behind-at")) {
        await alert(
          kit.db,
          "ai-check-behind",
          0,
          0,
          "Lots of new writing on NP Light: the AI check is behind and catches up later.",
        );
      }
      break;
    }
    const text = plain(`${w.title}\n\n${w.body}`).slice(0, AI_LONGEST);
    const item = `${w.kind}-${w.id}`;
    const mark = markOf(text);
    const seen = await kit.db.sql<{ mark: string }[]>`
      select mark from phone_alerts_checked where item = ${item}
    `;
    if (text !== "" && seen[0]?.mark !== mark) {
      let answer = "";
      try {
        const r = await kit.ai.reply({ system: AI_RULES, messages: [{ role: "user", text }] });
        answer = r.text;
        const cost = Number(await stateOf(kit.db, "ai-cost")) || 0;
        await setState(kit.db, "ai-cost", String(cost + r.cost));
        await warning(kit.db, "ai-check-failing", 0, [3, 1], "", "The AI check works again.");
        await setState(kit.db, "ai-fails", "0");
      } catch {
        const fails = (Number(await stateOf(kit.db, "ai-fails")) || 0) + 1;
        await setState(kit.db, "ai-fails", String(fails));
        await warning(
          kit.db,
          "ai-check-failing",
          fails,
          [3, 1],
          "The AI check can't reach the AI: new writing is not being checked.",
          "",
        );
        return;
      }
      used += 1;
      await setState(kit.db, "ai-hour", `${hour} ${used}`);
      const checked = (Number(await stateOf(kit.db, "ai-checked")) || 0) + 1;
      await setState(kit.db, "ai-checked", String(checked));
      const changed = await kit.db.sql`
        update phone_alerts_checked set mark = ${mark}, at = now() where item = ${item}
      `;
      if (changed.count === 0) {
        await kit.db.sql`
          insert into phone_alerts_checked (item, mark) values (${item}, ${mark})
          on conflict do nothing
        `;
      }
      const flag = /\bFLAG\s*\|\s*([a-z]+)\s*\|\s*(.+)$/im.exec(answer);
      if (flag !== null) {
        const what = flag[1]?.toLowerCase() ?? "unusual";
        const name = (await nameOf(kit.db, w.personId)) ?? w.personId;
        await alert(
          kit.db,
          "ai-flag",
          0,
          0,
          `AI check: a new ${w.kind} may need a look (${what}).`,
          {
            detail: `${what}: ${(flag[2] ?? "").trim().slice(0, 300)} (by ${name})`,
            link: `/posts/${w.postNumber}`,
          },
        );
      }
    }
    await setState(kit.db, "writing-cursor", w.at.toISOString());
  }
}

async function events(db: Database, after: number, limit: number): Promise<Event[]> {
  return db.sql<Event[]>`
    select n::text as n, at, kind, level, people, said, detail, link from phone_alerts_events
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
      {e.detail === "" ? null : <div class="meta">{e.detail}</div>}
      {e.link === "" ? null : (
        <div class="meta">
          <a href={e.link}>Look</a>
        </div>
      )}
    </li>
  ));
  const feed = `${kit.home}/phone-alerts/feed?key=${await feedKey(kit.db)}`;
  const checked = Number(await stateOf(kit.db, "ai-checked")) || 0;
  const cost = Number(await stateOf(kit.db, "ai-cost")) || 0;
  const t = THRESHOLDS;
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
      <h2>Checks for trouble</h2>
      <p>
        {kit.ai === null
          ? "The AI check is off: this copy has no AI key."
          : `The AI reads every new post and comment, and every changed post, for illegal, ` +
            `copied, harmful or unusual writing. Checked so far: ${checked} ` +
            `(cost $${cost.toFixed(2)}).`}
      </p>
      <p>
        Unusual activity: {t.signUpsIn10Minutes} or more new accounts in 10 minutes, one person
        writing {t.postsByOnePersonIn10Minutes} or more things in 10 minutes,{" "}
        {t.robotsIn5Minutes.on} or more robots in 5 minutes, {t.pagesPerMinute.on} or more pages a
        minute, and every use of the Flag button.
      </p>
      <h2>Alerts</h2>
      {list.length === 0 ? <p>No alerts yet.</p> : <ul>{list}</ul>}
      <h2>For the phone app</h2>
      <p>
        The alerts as data (keep this address private, its key lets the app in): {feed} (add
        &after=NUMBER for only the alerts after that one). The feed also lists every number below
        and what each kind of alert means.
      </p>
      <ul>
        <li>People levels: {t.levels.join(", ")} people on the site at the same moment.</li>
        <li>
          Server busy: on at {t.serverBusyPercent.on}%, over under {t.serverBusyPercent.off}%.
        </li>
        <li>
          Memory: on at {t.memoryPercent.on}% full, over under {t.memoryPercent.off}%.
        </li>
        <li>
          Disk: on at {t.diskPercent.on}% full, over under {t.diskPercent.off}%.
        </li>
        <li>Old site checker silent for {t.oldSiteSilentMinutes} minutes.</li>
        <li>AI check: at most {t.aiChecksPerHour} posts and comments an hour.</li>
      </ul>
      <ul>
        {Object.entries(KINDS).map(([k, v]) => (
          <li>
            {k}: {v}
          </li>
        ))}
      </ul>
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
    kit.every(60000, async () => {
      await unusual(kit);
      await checkWriting(kit);
    });

    router.get("/", (c) => c.redirect("/phone-alerts/activity"));

    // The master admin Activity page (old-style address /master_admin/activity).
    router.get("/activity", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      return activityPage(c, kit);
    });

    // The alerts as data, for the phone app, with the feed key.
    router.get("/feed", async (c) => {
      if ((c.req.query("key") ?? "") !== (await feedKey(kit.db))) return c.text("wrong key", 403);
      const after = Number(c.req.query("after") ?? "0");
      const r = kit.activity.now();
      const old = await oldSite(kit.db);
      const list = await events(kit.db, Number.isFinite(after) && after > 0 ? after : 0, 50);
      return c.json({
        now: { ...r, level: levelFor(r.people) },
        oldSite: { people: old.people, robots: old.robots, at: old.at },
        levels: LEVELS,
        thresholds: THRESHOLDS,
        kinds: KINDS,
        aiCheck: kit.ai === null ? "off" : "on",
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
