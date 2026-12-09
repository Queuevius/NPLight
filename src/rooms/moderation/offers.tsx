// Room 19: Moderation. For now: the blocked-word list. Admins add or remove words here, and
// any writing that holds one is refused with a warning that names the word.
import type { Database } from "../../core/db/offers.ts";
import { isId } from "../../core/ids/offers.ts";
import type { Room } from "../../core/room-kit/offers.ts";
import { actorOf, allowed } from "../../core/permissions/offers.ts";
import { Button, Field, Hidden } from "../../theme/offers.tsx";
import { screen } from "../accounts/offers.tsx";

// One blocked IP record, as the old site's admin Blocked IPs pages keep it.
export type BlockedIp = {
  id: string;
  ipAddress: string;
  reason: string;
  at: Date;
};

// The blocked IP record with this ID, or null when there is none.
export async function blockedIpById(db: Database, id: string): Promise<BlockedIp | null> {
  if (!isId(id)) return null;
  const rows = await db.sql<{ id: string; ip_address: string; reason: string; at: Date }[]>`
    select id, ip_address, reason, at from moderation_blocked_ips where id = ${id}
  `;
  const r = rows[0];
  return r === undefined ? null : { id: r.id, ipAddress: r.ip_address, reason: r.reason, at: r.at };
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
