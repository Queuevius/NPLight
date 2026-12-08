// What every room gets, and how rooms plug in. A room is a folder in src/rooms/ whose offers.ts
// exports a Room. The list of rooms lives in src/rooms.ts (protected), and createApp mounts
// each room under its own address, /KEY, so a room can never answer for another room's pages
// or for the core's. Rooms never read settings: the kit hands them what they need.
import { Hono } from "hono";
import type { Look } from "../settings/offers.ts";
import type { Database } from "../db/offers.ts";
import type { Auth } from "../auth/offers.ts";
import type { DoorIn } from "../door-in/offers.ts";
import type { Events } from "../events/offers.ts";
import type { AdminRecord } from "../admin-record/offers.ts";
import type { AiService, Email, FileStore, Texts } from "../adapters/offers.ts";
import type { Fediverse } from "../federation/offers.ts";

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
};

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
