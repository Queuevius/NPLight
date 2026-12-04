// Room 6: Notifications. People track posts; when a tracked post is edited or gets a reply,
// a layer, a problem or an idea, everyone tracking it hears about it here.
// Writers track their own posts from the start.
import type { Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import type { HubEvent } from "../../core/events/offers.ts";
import { isId, newId } from "../../core/ids/offers.ts";
import { actorOf, allowed } from "../../core/permissions/offers.ts";
import { Button } from "../../theme/offers.tsx";
import { nameOf, screen } from "../accounts/offers.tsx";

// True when this person tracks this post.
export async function isTracking(db: Database, personId: string, postId: string): Promise<boolean> {
  const rows = await db.sql<{ post_id: string }[]>`
    select post_id from notifications_tracks where person_id = ${personId} and post_id = ${postId}
  `;
  return rows.length > 0;
}

// How many notices this person has not opened.
export async function unreadCount(db: Database, personId: string): Promise<number> {
  const rows = await db.sql<{ n: string }[]>`
    select count(*)::text as n from notifications_items where person_id = ${personId} and not seen
  `;
  return Number(rows[0]?.n ?? 0);
}

// The track or stop-tracking button shown on a post.
export function TrackButton(props: { postId: string; tracking: boolean }) {
  return (
    <form method="post" action={`/notifications/track/${props.postId}`}>
      <Button
        label={props.tracking ? "Stop tracking" : "Track this post"}
        kind={props.tracking ? "main" : "plain"}
      />
    </form>
  );
}

// What each event kind says in a notice.
const SAYS: Record<string, string> = {
  "posts.edited": "edited",
  "posts.layer-added": "added a layer to",
  "posts.child-added": "added to",
  "posts.commented": "commented on",
  "posts.restored": "restored an old version of",
};

export const room: Room = {
  key: "notifications",
  mount(router, kit) {
    const tell = async (event: HubEvent): Promise<void> => {
      const postId = event.ref?.id;
      if (postId === undefined) return;
      const fixed = SAYS[event.kind];
      if (fixed === undefined) return;
      const says = typeof event.data["what"] === "string" ? event.data["what"] : fixed;
      const actorId = event.actor.personId;
      const who = actorId === null ? "Someone" : ((await nameOf(kit.db, actorId)) ?? "Someone");
      const title = typeof event.data["title"] === "string" ? event.data["title"] : "a post";
      const link = typeof event.data["link"] === "string" ? event.data["link"] : `/posts/${postId}`;
      const text = `${who} ${says} ${title}`;
      const trackers = await kit.db.sql<{ person_id: string }[]>`
        select person_id from notifications_tracks where post_id = ${postId}
      `;
      for (const t of trackers) {
        if (t.person_id === actorId) continue;
        await kit.db.sql`
          insert into notifications_items (id, person_id, text, link)
          values (${newId()}, ${t.person_id}, ${text}, ${link})
        `;
      }
    };
    for (const kind of Object.keys(SAYS)) kit.events.on(kind, tell);
    kit.events.on("posts.created", async (event) => {
      const postId = event.ref?.id;
      const personId = event.actor.personId;
      if (postId === undefined || personId === null) return;
      await kit.db.sql`
        insert into notifications_tracks (person_id, post_id) values (${personId}, ${postId})
        on conflict do nothing
      `;
    });

    router.get("/", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (
        actor.personId === null ||
        !allowed(actor, "notifications.read", { ownerId: actor.personId, members: [] })
      )
        return c.redirect("/accounts/sign-in", 303);
      const items = await kit.db.sql<
        { id: string; text: string; link: string; seen: boolean; at: Date }[]
      >`
        select id, text, link, seen, at from notifications_items
        where person_id = ${actor.personId} order by at desc limit 200
      `;
      await kit.db.sql`
        update notifications_items set seen = true where person_id = ${actor.personId} and not seen
      `;
      const body = (
        <>
          <h1>Notifications</h1>
          {items.length === 0 ? (
            <p>Nothing yet. Track a post to hear when it changes.</p>
          ) : (
            <ul class="post-list">
              {items.map((i) => (
                <li class={i.seen ? "" : "unread"}>
                  <a href={i.link}>{i.text}</a>
                  <div class="meta">{i.at.toISOString().slice(0, 16).replace("T", " ")}</div>
                </li>
              ))}
            </ul>
          )}
        </>
      );
      return screen(c, kit, "Notifications", body);
    });

    router.post("/track/:postId", async (c) => {
      const postId = c.req.param("postId");
      if (!isId(postId)) return c.notFound();
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null || !allowed(actor, "notifications.follow"))
        return c.redirect("/accounts/sign-in", 303);
      if (await isTracking(kit.db, actor.personId, postId)) {
        await kit.db.sql`
          delete from notifications_tracks
          where person_id = ${actor.personId} and post_id = ${postId}
        `;
      } else {
        await kit.db.sql`
          insert into notifications_tracks (person_id, post_id)
          values (${actor.personId}, ${postId}) on conflict do nothing
        `;
      }
      return c.redirect(`/posts/${postId}`, 303);
    });
  },
};
