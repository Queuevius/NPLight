// Room 3: Versions. Every saved state of a post is kept, so any edit can be undone.
// The posts room saves a version on each change; this room shows the history.
import type { Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { isId, newId } from "../../core/ids/offers.ts";
import { actorOf, allowed } from "../../core/permissions/offers.ts";
import { Button } from "../../theme/offers.tsx";
import { nameOf, screen } from "../accounts/offers.tsx";

export type Version = {
  id: string;
  postId: string;
  title: string;
  body: string;
  byId: string;
  at: Date;
};

type Row = { id: string; post_id: string; title: string; body: string; by_id: string; at: Date };

function fromRow(r: Row): Version {
  return { id: r.id, postId: r.post_id, title: r.title, body: r.body, byId: r.by_id, at: r.at };
}

// Keeps one saved state of a post.
export async function saveVersion(
  db: Database,
  postId: string,
  title: string,
  body: string,
  byId: string,
): Promise<string> {
  const id = newId();
  await db.sql`
    insert into versions_versions (id, post_id, title, body, by_id)
    values (${id}, ${postId}, ${title}, ${body}, ${byId})
  `;
  return id;
}

// Every saved state of a post, newest first.
export async function versionsOf(db: Database, postId: string): Promise<Version[]> {
  if (!isId(postId)) return [];
  const rows = await db.sql<Row[]>`
    select id, post_id, title, body, by_id, at from versions_versions
    where post_id = ${postId} order by at desc
  `;
  return rows.map(fromRow);
}

// One saved state by its ID, or null.
export async function versionById(db: Database, id: string): Promise<Version | null> {
  if (!isId(id)) return null;
  const rows = await db.sql<Row[]>`
    select id, post_id, title, body, by_id, at from versions_versions where id = ${id}
  `;
  const row = rows[0];
  return row === undefined ? null : fromRow(row);
}

function when(at: Date): string {
  return at.toISOString().slice(0, 16).replace("T", " ");
}

export const room: Room = {
  key: "versions",
  mount(router, kit) {
    router.get("/of/:postId", async (c) => {
      const actor = await actorOf(kit.db, c);
      const list = await versionsOf(kit.db, c.req.param("postId"));
      if (list.length === 0) return c.notFound();
      const canRestore = allowed(actor, "versions.restore");
      const rows = [];
      for (const [i, v] of list.entries()) {
        const by = (await nameOf(kit.db, v.byId)) ?? "someone";
        rows.push(
          <li>
            <a href={`/versions/${v.id}`}>{v.title}</a>
            <div class="meta">
              {when(v.at)} by {by}
              {i === 0 ? " (current)" : ""}
            </div>
            {canRestore && i > 0 ? (
              <form method="post" action={`/posts/${v.postId}/restore/${v.id}`}>
                <Button label="Restore this version" kind="plain" />
              </form>
            ) : null}
          </li>,
        );
      }
      const body = (
        <>
          <h1>History</h1>
          <p>
            <a href={`/posts/${list[0]?.postId ?? ""}`}>Back to the post</a>
          </p>
          <ul class="post-list">{rows}</ul>
        </>
      );
      return screen(c, kit, "History", body);
    });

    router.get("/:id", async (c) => {
      const v = await versionById(kit.db, c.req.param("id"));
      if (v === null) return c.notFound();
      const by = (await nameOf(kit.db, v.byId)) ?? "someone";
      const body = (
        <article>
          <p class="meta">
            Saved {when(v.at)} by {by}. <a href={`/versions/of/${v.postId}`}>All versions</a>
          </p>
          <h1>{v.title}</h1>
          {v.body.split(/\n\s*\n/).map((part) => (
            <p>{part}</p>
          ))}
        </article>
      );
      return screen(c, kit, v.title, body);
    });
  },
};
