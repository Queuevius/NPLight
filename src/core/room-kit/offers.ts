// What every room gets, and how rooms plug in. A room is a folder in src/rooms/ whose offers.ts
// exports a Room. The list of rooms lives in src/rooms.ts (protected), and createApp mounts
// each room under its own address, /KEY, so a room can never answer for another room's pages
// or for the core's. Rooms never read settings: the kit hands them what they need.
import { Hono, type MiddlewareHandler } from "hono";
import { createHash } from "node:crypto";
import { readFileSync, statfsSync } from "node:fs";
import { cpus, freemem, loadavg, totalmem } from "node:os";
import type { Look } from "../settings/offers.ts";
import type { Database } from "../db/offers.ts";
import type { Auth } from "../auth/offers.ts";
import type { DoorIn } from "../door-in/offers.ts";
import type { Events } from "../events/offers.ts";
import type { AdminRecord } from "../admin-record/offers.ts";
import type { AiService, Email, FileStore, OwnAi, PageReader, Texts } from "../adapters/offers.ts";
import type { Fediverse } from "../federation/offers.ts";
import type { Servers } from "../adapters/servers.ts";
import type { Payments } from "../adapters/payments.ts";
import type { Social } from "../adapters/social.ts";

// The things only core can make. Plain functions (whoIs, allowed, out) rooms import from
// those pieces' offers files instead.
export type Kit = {
  home: string;
  look: Look;
  db: Database;
  auth: Auth;
  doorIn: DoorIn;
  events: Events;
  adminRecord: AdminRecord;
  // Where pictures are kept, and the AI service (null when this copy has none).
  files: FileStore;
  ai: AiService | null;
  // The AI reached with a person's own key from one of the companies in KEY_COMPANIES, with the
  // model they picked, and a check of that key (LNP41); null for an unknown company. A stand-in
  // on the test rig.
  ownAi(company: string, key: string, model: string): OwnAi | null;
  // Sends emails (through Mailjet on a copy with a mail key).
  email: Email;
  // Texts a one-time code to a phone and checks it (Twilio Verify on a copy with a text key).
  texts: Texts;
  // Runs a job again and again, this many milliseconds apart (at least one second). A run
  // never starts while the last one is still going, and a failed run is noted, not fatal.
  every(ms: number, job: () => Promise<void>): void;
  // Following people on other servers (Mastodon and other Needpedia copies).
  fediverse: Fediverse;
  // An outside AI helper's address, for signed-in people and for visitors; empty for this
  // copy's own helper (the assistants room).
  chatbot: { member: string; guest: string };
  // Reads a public web page someone linked (a BCB reading links, LNP34); a stand-in on the rig.
  pages: PageReader;
  // Runs a command on a person's own server over a remote login, with the key Needpedia made
  // for it (LNP42); only after they press Run. A stand-in on the rig.
  servers: Servers;
  // Monthly payments through PayPal (LNP44); not ready on a copy without PayPal keys. A stand-in
  // on the rig.
  payments: Payments;
  // Posting a post on social media too (LNP47): Mastodon and Bluesky from here, others waiting
  // for a night program. A stand-in on the rig.
  social: Social;
  // How busy this copy is right now: people on the site and how hard the machine works.
  activity: Activity;
};

// One look at how busy the copy is. People are browsers seen in the last five minutes;
// robots are programs and search engines. Percents are of the whole machine.
export type Reading = {
  people: number;
  robots: number;
  pagesLastMinute: number;
  busy: number;
  memory: number;
  swap: number;
  disk: number;
};
export type Activity = { now(): Reading };

const WINDOW = 5 * 60 * 1000;
const ROBOT =
  /bot|crawl|spider|slurp|curl|wget|python|http|monitor|preview|headless|java|axios|go-/i;
// Addresses that are not a person reading a page: files the page loads, checks, and the feed
// the phone app reads (counting it would make the phone app a visitor).
const NOT_A_VISIT = /^\/(?:health|theme\/|browser\/|assets\/|files\/|favicon|admin-record\/)/;
const QUIET_ROOM = /^\/phone-alerts\/(?:feed|old-site)/;

function percent(part: number, whole: number): number {
  return whole <= 0 ? 0 : Math.max(0, Math.min(100, Math.round((part / whole) * 100)));
}

// Memory in use, as the machine itself counts it (cache it can free does not count).
function memoryAndSwap(): { memory: number; swap: number } {
  try {
    const info = readFileSync("/proc/meminfo", "utf8");
    const kb = (name: string): number =>
      Number(new RegExp(`^${name}:\\s+(\\d+)`, "m").exec(info)?.[1] ?? 0);
    const total = kb("MemTotal");
    const swapTotal = kb("SwapTotal");
    return {
      memory: percent(total - kb("MemAvailable"), total),
      swap: percent(swapTotal - kb("SwapFree"), swapTotal),
    };
  } catch {
    return { memory: percent(totalmem() - freemem(), totalmem()), swap: 0 };
  }
}

function diskUsed(): number {
  try {
    const s = statfsSync(".");
    return percent((s.blocks - s.bavail) * s.bsize, s.blocks * s.bsize);
  } catch {
    return 0;
  }
}

// Counts visitors as requests come in, and reads the machine's load when asked.
export function createActivity(): { activity: Activity; middleware: MiddlewareHandler } {
  const people = new Map<string, number>();
  const robots = new Map<string, number>();
  let minute = Math.floor(Date.now() / 60000);
  let thisMinute = 0;
  let lastMinute = 0;
  const tick = (at: number): void => {
    const m = Math.floor(at / 60000);
    if (m === minute) return;
    lastMinute = m === minute + 1 ? thisMinute : 0;
    thisMinute = 0;
    minute = m;
  };
  const prune = (seen: Map<string, number>, at: number): number => {
    for (const [k, t] of seen) if (at - t > WINDOW) seen.delete(k);
    return seen.size;
  };
  const middleware: MiddlewareHandler = async (c, next) => {
    const path = new URL(c.req.url).pathname;
    if (!NOT_A_VISIT.test(path) && !QUIET_ROOM.test(path)) {
      const at = Date.now();
      tick(at);
      thisMinute += 1;
      const from = c.req.header("cf-connecting-ip") ?? c.req.header("x-forwarded-for") ?? "here";
      const agent = c.req.header("user-agent") ?? "";
      const who = createHash("sha256").update(`${from} ${agent}`).digest("hex").slice(0, 16);
      const seen = agent === "" || ROBOT.test(agent) ? robots : people;
      seen.set(who, at);
      if (seen.size > 20000) prune(seen, at);
    }
    await next();
  };
  const activity: Activity = {
    now() {
      const at = Date.now();
      tick(at);
      const cores = Math.max(1, cpus().length);
      return {
        people: prune(people, at),
        robots: prune(robots, at),
        pagesLastMinute: lastMinute,
        busy: percent(loadavg()[1] ?? 0, cores),
        ...memoryAndSwap(),
        disk: diskUsed(),
      };
    },
  };
  return { activity, middleware };
}

export type Room = { key: string; mount(router: Hono, kit: Kit): void };

// The timer behind kit.every. It never keeps a stopping copy running.
export function every(ms: number, job: () => Promise<void>): void {
  let busy = false;
  const run = async () => {
    if (busy) return;
    busy = true;
    try {
      await job();
    } catch (e) {
      console.log(`A timed job failed: ${String(e)}`);
    } finally {
      busy = false;
    }
  };
  setInterval(() => void run(), Math.max(1000, ms)).unref();
}

const KEY = /^[a-z][a-z0-9-]*$/;

// Mounts each room at /KEY. A room missing from rooms.json, a bad or repeated key, or a room
// that fails while mounting stops the copy from starting, so no mistake goes unnoticed.
export function mountRooms(app: Hono, rooms: Room[], kit: Kit, known: string[]): string[] {
  const seen = new Set<string>();
  for (const room of rooms) {
    if (!KEY.test(room.key)) throw new Error(`bad room key: ${room.key}`);
    if (!known.includes(room.key)) throw new Error(`room ${room.key} is not in rooms.json`);
    if (seen.has(room.key)) throw new Error(`room ${room.key} is listed twice`);
    seen.add(room.key);
  }
  for (const room of rooms) {
    const router = new Hono();
    room.mount(router, kit);
    app.route(`/${room.key}`, router);
  }
  return [...seen];
}
