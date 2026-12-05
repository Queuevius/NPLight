// Room 19: Moderation. For now: the blocked-word list. Admins add or remove words here, and
// any writing that holds one is refused with a warning that names the word.
import type { Room } from "../../core/room-kit/offers.ts";
import { actorOf, allowed } from "../../core/permissions/offers.ts";
import { Button, Field, Hidden } from "../../theme/offers.tsx";
import { screen } from "../accounts/offers.tsx";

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
          <h1>Blocked words</h1>
          <p>
            Writing that holds one of these words is refused, and the writer sees a warning naming
            the word.
          </p>
          <form method="post" action="/moderation/words">
            <Field label="Add a blocked word" name="word" />
            <Button label="Add" />
          </form>
          {words.length === 0 ? <p>No blocked words yet.</p> : null}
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
      return screen(c, kit, "Blocked words", body);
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
