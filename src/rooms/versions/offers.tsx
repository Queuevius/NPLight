// Room 3: Versions. Every saved state of a post is kept, so any edit can be undone.
// The posts room saves a version on each change; this room shows the history.
import type { Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { isId, newId } from "../../core/ids/offers.ts";
import { actorOf, allowed } from "../../core/permissions/offers.ts";
import { Button, Hidden, Icon, Modal, TextArea } from "../../theme/offers.tsx";
import { nameOf, screen } from "../accounts/offers.tsx";
import { openPost, postAddress, PostText } from "../posts/offers.tsx";

export type Version = {
  id: string;
  postId: string;
  title: string;
  body: string;
  byId: string;
  at: Date;
  restoredFrom: string | null;
};

type Row = {
  id: string;
  post_id: string;
  title: string;
  body: string;
  by_id: string;
  at: Date;
  restored_from: string | null;
};

function fromRow(r: Row): Version {
  return {
    id: r.id,
    postId: r.post_id,
    title: r.title,
    body: r.body,
    byId: r.by_id,
    at: r.at,
    restoredFrom: r.restored_from,
  };
}

// Delete account: a post that goes takes its old versions with it.
export async function forgetVersions(db: Database, postId: string): Promise<void> {
  await db.sql`delete from versions_versions where post_id = ${postId}`;
}

// Keeps one saved state of a post.
export async function saveVersion(
  db: Database,
  postId: string,
  title: string,
  body: string,
  byId: string,
  restoredFrom: string | null = null,
): Promise<string> {
  const id = newId();
  await db.sql`
    insert into versions_versions (id, post_id, title, body, by_id, restored_from)
    values (${id}, ${postId}, ${title}, ${body}, ${byId}, ${restoredFrom})
  `;
  return id;
}

// The newest edits on the whole site: each saved state of a post but its first, newest first,
// with its title and words and the title and words just before it.
export async function recentEdits(
  db: Database,
  limit: number,
): Promise<
  {
    postId: string;
    personId: string;
    at: Date;
    title: string;
    body: string;
    oldTitle: string;
    oldBody: string;
  }[]
> {
  const rows = await db.sql<
    {
      post_id: string;
      by_id: string;
      at: Date;
      title: string;
      body: string;
      old_title: string | null;
      old_body: string | null;
    }[]
  >`
    select * from (
      select post_id, by_id, at, title, body,
        lag(title) over (partition by post_id order by at) as old_title,
        lag(body) over (partition by post_id order by at) as old_body
      from versions_versions
    ) v where old_body is not null order by at desc limit ${limit}
  `;
  return rows.map((r) => ({
    postId: r.post_id,
    personId: r.by_id,
    at: r.at,
    title: r.title,
    body: r.body,
    oldTitle: r.old_title ?? "",
    oldBody: r.old_body ?? "",
  }));
}

// Every saved state of a post, newest first.
export async function versionsOf(db: Database, postId: string): Promise<Version[]> {
  if (!isId(postId)) return [];
  const rows = await db.sql<Row[]>`
    select id, post_id, title, body, by_id, at, restored_from from versions_versions
    where post_id = ${postId} and removed_at is null order by at desc
  `;
  return rows.map(fromRow);
}

// A person's edit history, as the old admin user_history page listed a person's activities:
// each saved state they wrote, newest first, with the post it belongs to. The old page read
// the public_activity table; this copy keeps no such table, so the closest record of what a
// person did is the versions they saved (see docs/rebuild/look-over.md).
export type HistoryItem = {
  id: string;
  postId: string;
  title: string;
  at: Date;
  restoredFrom: string | null;
};

export async function historyOf(db: Database, personId: string): Promise<HistoryItem[]> {
  if (!isId(personId)) return [];
  const rows = await db.sql<Row[]>`
    select id, post_id, title, body, by_id, at, restored_from from versions_versions
    where by_id = ${personId} and removed_at is null order by at desc
  `;
  return rows.map((r) => ({
    id: r.id,
    postId: r.post_id,
    title: r.title,
    at: r.at,
    restoredFrom: r.restored_from,
  }));
}

// One saved state by its ID, or null.
export async function versionById(db: Database, id: string): Promise<Version | null> {
  if (!isId(id)) return null;
  const rows = await db.sql<Row[]>`
    select id, post_id, title, body, by_id, at, restored_from from versions_versions
    where id = ${id} and removed_at is null
  `;
  const row = rows[0];
  return row === undefined ? null : fromRow(row);
}

function when(at: Date): string {
  return at.toISOString().slice(0, 16).replace("T", " ");
}

// The versions of a post this person asked to have deleted.
export async function myDeleteAsks(db: Database, postId: string, personId: string | null) {
  if (personId === null) return new Set<string>();
  const rows = await db.sql<{ version_id: string }[]>`
    select a.version_id from versions_delete_asks a
    join versions_versions v on v.id = a.version_id
    where v.post_id = ${postId} and a.person_id = ${personId}
  `;
  return new Set(rows.map((r) => r.version_id));
}

// Hides an old version for good, as the old admin Destroy did, and gives back the post's
// newest version left (the old site then showed that one on the post), or null if none is left.
export async function removeVersion(
  db: Database,
  id: string,
): Promise<{ postId: string; newest: Version | null } | null> {
  const v = await versionById(db, id);
  if (v === null) return null;
  await db.sql`update versions_versions set removed_at = now() where id = ${v.id}`;
  await db.sql`update versions_delete_asks set open = false where version_id = ${v.id}`;
  return { postId: v.postId, newest: (await versionsOf(db, v.postId))[0] ?? null };
}

export type DeleteAsk = {
  id: string;
  personId: string;
  reason: string;
  at: Date;
  version: Version;
};

// The asks to delete an old version that are still waiting, oldest first, for the admins.
export async function deleteAsks(db: Database): Promise<DeleteAsk[]> {
  const rows = await db.sql<
    { id: string; version_id: string; person_id: string; reason: string; at: Date }[]
  >`
    select a.id, a.version_id, a.person_id, a.reason, a.at from versions_delete_asks a
    join versions_versions v on v.id = a.version_id
    where a.open and v.removed_at is null order by a.at, a.id
  `;
  const out: DeleteAsk[] = [];
  for (const r of rows) {
    const version = await versionById(db, r.version_id);
    if (version === null) continue;
    out.push({ id: r.id, personId: r.person_id, reason: r.reason, at: r.at, version });
  }
  return out;
}

// One waiting ask by its ID, or null.
export async function deleteAskById(db: Database, id: string): Promise<DeleteAsk | null> {
  if (!isId(id)) return null;
  return (await deleteAsks(db)).find((a) => a.id === id) ?? null;
}

// The "Revert to Previous Editions" drop-down on a post, as on the old site: each version
// with its date and writer, and buttons to preview it, bring it back, flag it, or ask the
// admins to delete it. The pop-up boxes sit outside the drop-down so they can open.
export function PreviousEditions(props: {
  versions: Version[];
  names: Map<string, string>;
  flagged: Set<string>;
  asked: Set<string>;
  back: string;
}) {
  if (props.versions.length === 0) return null;
  return (
    <>
      <details class="drop editions">
        <summary class="button button-border">
          Revert to Previous Editions <span class="caret">&#9660;</span>
        </summary>
        <ul class="drop-menu edition-list">
          {props.versions.map((v, i) => (
            <li>
              <span class="edition-name">
                {v.at.toISOString().slice(0, 10)} &amp; {props.names.get(v.byId) ?? "someone"}
              </span>
              <span class="edition-buttons">
                <a class="button button-plain" href={`#preview-${v.id}`} title="Preview">
                  <Icon name="eye" label="Preview" />
                </a>
                {i === 0 ? (
                  <span class="button button-plain disabled" title="Current version">
                    <Icon name="history" label="Current version" />
                  </span>
                ) : (
                  <form
                    method="post"
                    action={`${props.back}/restore/${v.id}`}
                    onsubmit="return confirm('Are you sure you want to restore this version?')"
                  >
                    <button class="button button-plain" type="submit" title="restore post version">
                      <Icon name="history" label="restore post version" />
                    </button>
                  </form>
                )}
                {props.flagged.has(v.id) ? (
                  <span class="button button-main" title="You flagged this version">
                    <Icon name="flag" label="Flagged" />
                  </span>
                ) : (
                  <a class="button button-plain" href={`#flag-${v.id}`} title="Report this version">
                    <Icon name="flag-checkered" label="Report this version" />
                  </a>
                )}
                {props.asked.has(v.id) ? (
                  <span class="button button-plain disabled" title="Delete request sent">
                    <Icon name="trash" label="Delete request sent" />
                  </span>
                ) : (
                  <a class="button button-plain" href={`#delete-${v.id}`} title="Delete Request">
                    <Icon name="trash" label="Delete Request" />
                  </a>
                )}
              </span>
            </li>
          ))}
        </ul>
      </details>
      {props.versions.map((v) => (
        <>
          <Modal id={`preview-${v.id}`} title="Preview">
            {v.restoredFrom === null ? null : (
              <h5 class="restored">restored by {props.names.get(v.byId) ?? "someone"}</h5>
            )}
            <h5>{v.title}</h5>
            <PostText html={v.body} />
          </Modal>
          <Modal id={`flag-${v.id}`} title="Report this version">
            <form method="post" action={`/reactions/${v.postId}/item/version/${v.id}`}>
              <Hidden name="back" value={props.back} />
              <TextArea label="Reason" name="reason" quiet id={`flag-reason-${v.id}`} />
              <Button label="Create" />
            </form>
          </Modal>
          <Modal id={`delete-${v.id}`} title="Delete Request">
            <form method="post" action={`/versions/${v.id}/ask-delete`}>
              <TextArea label="Reason" name="reason" quiet id={`delete-reason-${v.id}`} />
              <Button label="Submit Request" />
            </form>
          </Modal>
        </>
      ))}
    </>
  );
}

export const room: Room = {
  key: "versions",
  mount(router, kit) {
    // Delete account: this room's share of what the person made goes.
    kit.events.on("accounts.deleted", async (event) => {
      const p = event.data["person"];
      if (typeof p !== "string") return;
      await kit.db.sql`delete from versions_delete_asks where person_id = ${p}`;
    });

    router.get("/of/:postId", async (c) => {
      const actor = await actorOf(kit.db, c);
      const post = await openPost(kit.db, actor, c.req.param("postId"), false);
      if (post === null) return c.notFound();
      const list = await versionsOf(kit.db, post.id);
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
              <form method="post" action={`/posts/${post.number}/restore/${v.id}`}>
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
            <a href={`/posts/${post.number}`}>Back to the post</a>
          </p>
          <ul class="post-list">{rows}</ul>
        </>
      );
      return screen(c, kit, "History", body);
    });

    router.post("/:id/ask-delete", async (c) => {
      const actor = await actorOf(kit.db, c);
      const v = await versionById(kit.db, c.req.param("id"));
      if (v === null) return c.notFound();
      if (actor.personId === null || !allowed(actor, "versions.ask-delete"))
        return c.redirect("/accounts/sign-in", 303);
      if ((await openPost(kit.db, actor, v.postId, false)) === null) return c.notFound();
      const form = await c.req.parseBody();
      const raw = typeof form["reason"] === "string" ? form["reason"] : "";
      const checked = await kit.doorIn.takeIn(raw === "" ? "No reason given" : raw, "site");
      const reason = checked.ok ? checked.text.slice(0, 2000) : "No reason given";
      await kit.db.sql`
        insert into versions_delete_asks (id, version_id, person_id, reason)
        values (${newId()}, ${v.id}, ${actor.personId}, ${reason})
        on conflict (version_id, person_id) do nothing
      `;
      const by = { personId: actor.personId, throughAssistant: false };
      await kit.events.emit("versions.delete-asked", by, null, { versionId: v.id, reason });
      return c.redirect(await postAddress(kit.db, v.postId), 303);
    });

    router.get("/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      const v = await versionById(kit.db, c.req.param("id"));
      if (v === null) return c.notFound();
      if ((await openPost(kit.db, actor, v.postId, false)) === null) return c.notFound();
      const by = (await nameOf(kit.db, v.byId)) ?? "someone";
      const restorer = v.restoredFrom === null ? null : <p class="notice">Restored by {by}.</p>;
      const body = (
        <article>
          <p class="meta">
            Saved {when(v.at)} by {by}. <a href={`/versions/of/${v.postId}`}>All versions</a>
          </p>
          <h1>Preview: {v.title}</h1>
          {restorer}
          <PostText html={v.body} />
        </article>
      );
      return screen(c, kit, v.title, body);
    });
  },
};

// A saved version as the admin Post Versions list (the old dashboards/post_version) shows it.
// Active is true for the newest version of its post that has not been removed.
export type AdminVersion = Version & { active: boolean; removed: boolean };

// Every version, newest first (or just one by its ID). At most 100000.
export async function adminVersions(
  db: Database,
  id: string | null = null,
): Promise<AdminVersion[]> {
  if (id !== null && !isId(id)) return [];
  const one = id === null ? db.sql`` : db.sql`where v.id = ${id}`;
  const rows = await db.sql<
    {
      id: string;
      post_id: string;
      title: string;
      body: string;
      by_id: string;
      at: Date;
      restored_from: string | null;
      removed: boolean;
      active: boolean;
    }[]
  >`
    select v.id, v.post_id, v.title, v.body, v.by_id, v.at, v.restored_from,
      v.removed_at is not null as removed,
      (v.removed_at is null and not exists (
        select 1 from versions_versions n where n.post_id = v.post_id and n.removed_at is null
          and (n.at > v.at or (n.at = v.at and n.id > v.id)))) as active
    from versions_versions v ${one}
    order by v.at desc, v.id limit 100000
  `;
  return rows.map((r) => ({
    id: r.id,
    postId: r.post_id,
    title: r.title,
    body: r.body,
    byId: r.by_id,
    at: r.at,
    restoredFrom: r.restored_from,
    active: r.active,
    removed: r.removed,
  }));
}
