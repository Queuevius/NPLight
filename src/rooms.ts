// The list of rooms this copy runs. Protected: only a core card changes it, together with
// rooms.json. Adding a room means adding its folder in src/rooms/ and one line here.
import type { Room } from "./core/room-kit/offers.ts";

export const ROOMS: Room[] = [];
