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
import type { AiService, FileStore } from "../adapters/offers.ts";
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
  // Following people on other servers (Mastodon and other Needpedia copies).
  fediverse: Fediverse;
  // An outside AI helper's address, for signed-in people and for visitors; empty for this
  // copy's own helper (the assistants room).
  chatbot: { member: string; guest: string };
};

export type Room = { key: string; mount(router: Hono, kit: Kit): void };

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
