// Room 19: Moderation. For now: the blocked-word list. Admins add or remove words here, and
// any writing that holds one is refused with a warning that names the word.
import type { Database } from "../../core/db/offers.ts";
import { isId, newId } from "../../core/ids/offers.ts";
import type { Room } from "../../core/room-kit/offers.ts";
import { actorOf, allowed } from "../../core/permissions/offers.ts";
import { Button, Field, Hidden } from "../../theme/offers.tsx";
import { screen } from "../accounts/offers.tsx";

// Blocked IP addresses, kept by this room for the admin Blocked IPs pages. The old site's
// admin pages read and wrote a BlockedIp row (an address and a note); the admin room calls
// these functions rather than reading this room's table itself.
export type BlockedIp = {
  id: string;
  ip: string;
  note: string;
  at: Date;
};

// Every blocked address, oldest first, as the old admin list showed them.
export async function blockedIps(db: Database): Promise<BlockedIp[]> {
  const rows = await db.sql<{ id: string; ip: string; note: string; at: Date }[]>`
    select id, ip, note, created_at as at from moderation_blocked_ips order by created_at, id
  `;
  return rows.map((r) => ({ id: r.id, ip: r.ip, note: r.note, at: r.at }));
}

// One blocked address, for the admin show and edit pages.
export async function blockedIp(db: Database, id: string): Promise<BlockedIp | null> {
  const rows = await db.sql<{ id: string; ip: string; note: string; at: Date }[]>`
    select id, ip, note, created_at as at from moderation_blocked_ips where id = ${id}
  `;
  const r = rows[0];
  if (r === undefined) return null;
  return { id: r.id, ip: r.ip, note: r.note, at: r.at };
}

// Change a blocked address, as the old admin edit form did. Returns false if it is gone.
export async function saveBlockedIp(
  db: Database,
  id: string,
  ip: string,
  note: string,
): Promise<boolean> {
  const rows = await db.sql<{ id: string }[]>`
    update moderation_blocked_ips set ip = ${ip}, note = ${note}
    where id = ${id} returning id
  `;
  return rows.length > 0;
}

// Removes one blocked IP record. True when a record was there to remove.
export async function removeBlockedIp(db: Database, id: string): Promise<boolean> {
  if (!isId(id)) return false;
  const rows = await db.sql<{ id: string }[]>`
    delete from moderation_blocked_ips where id = ${id} returning id
  `;
  return rows.length > 0;
}

export const room: Room = {
  key: "moderation",
  mount(router, kit) {
    router.get("/", (c) => c.redirect("/moderation/words", 303));

    router.get("/words", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "moderation.banned-words")) return c.notFound();
      const words = await kit.doorIn.banned();
      const body = (
        <>
          <p>
            <a href="/admin">Admin Area</a>
          </p>
          <h1>Banned Terms</h1>
          <p>
            Writing that holds one of these words is refused, and the writer sees a warning naming
            the word.
          </p>
          <form method="post" action="/moderation/words">
            <Field label="New banned term" name="word" />
            <Button label="Create Banned Term" />
          </form>
          {words.length === 0 ? <p>No banned terms yet.</p> : null}
          <ul class="post-list">
            {words.map((w) => (
              <li class="row">
                <span>{w}</span>
                <form method="post" action="/moderation/words">
                  <Hidden name="remove" value={w} />
                  <Button label="Remove" kind="danger" />
                </form>
              </li>
            ))}
          </ul>
        </>
      );
      return screen(c, kit, "Banned Terms", body);
    });

    router.post("/words", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "moderation.banned-words")) return c.notFound();
      const form = await c.req.parseBody();
      const add = typeof form["word"] === "string" ? form["word"] : "";
      const remove = typeof form["remove"] === "string" ? form["remove"] : "";
      const by = { personId: actor.personId, throughAssistant: false };
      if (add.trim() !== "" && (await kit.doorIn.ban(add)))
        await kit.events.emit("moderation.word-blocked", by, null, { word: add.trim() });
      if (remove !== "" && (await kit.doorIn.unban(remove)))
        await kit.events.emit("moderation.word-unblocked", by, null, { word: remove });
      return c.redirect("/moderation/words", 303);
    });
  },
};

// Adds a blocked address, as the old admin New Blocked IP form did. Returns its ID.
export async function addBlockedIp(db: Database, ip: string, note: string): Promise<string> {
  const id = newId();
  await db.sql`insert into moderation_blocked_ips (id, ip, note) values (${id}, ${ip}, ${note})`;
  return id;
}
