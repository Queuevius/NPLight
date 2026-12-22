// Room 14: Topics. Talk threads inside a group, shown on the group's page as on the old site:
// a box to write a topic, the five newest topics (page=2 for older ones), replies under each.
import type { Context } from "hono";
import type { Kit, Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { isId, newId } from "../../core/ids/offers.ts";
import { actorOf, allowed, type Actor } from "../../core/permissions/offers.ts";
import { BlockedWord } from "../../theme/offers.tsx";
import { nameOf } from "../accounts/offers.tsx";
import { maySeeGroup } from "../groups/offers.tsx";
import { Thread, type Entry } from "../sections/offers.tsx";

export type GroupInfo = { id: string; name: string; ownerId: string };

// The old site showed five topics at a time, newest first.
const PER_PAGE = 5;

type Row = {
  id: string;
  person_id: string;
  parent_id: string | null;
  body: string;
  at: Date;
  edited_at: Date | null;
};

function toEntry(r: Row): Entry {
  return {
    id: r.id,
    personId: r.person_id,
    groupId: null,
    parentId: r.parent_id,
    body: r.body === "" ? "No details provided" : r.body,
    at: r.at,
    editedAt: r.edited_at,
  };
}

async function topicsOf(db: Database, groupId: string, page: number): Promise<Entry[]> {
  const top = await db.sql<Row[]>`
    select id, person_id, parent_id, body, at, edited_at from topics_topics
    where group_id = ${groupId} and parent_id is null
    order by at desc, id desc limit ${PER_PAGE} offset ${(page - 1) * PER_PAGE}
  `;
  if (top.length === 0) return [];
  const replies = await db.sql<Row[]>`
    select id, person_id, parent_id, body, at, edited_at from topics_topics
    where parent_id in ${db.sql(top.map((t) => t.id))} order by at, id
  `;
  return [...top, ...replies].map(toEntry);
}

// The newest topics and replies of a group, newest first, for its Overview and its AI helper.
export async function latestTopics(
  db: Database,
  groupId: string,
  n: number,
): Promise<{ id: string; personId: string; reply: boolean; body: string; at: Date }[]> {
  const rows = await db.sql<
    { id: string; person_id: string; parent_id: string | null; body: string; at: Date }[]
  >`
    select id, person_id, parent_id, body, at from topics_topics
    where group_id = ${groupId} order by at desc, id desc limit ${n}
  `;
  return rows.map((r) => ({
    id: r.id,
    personId: r.person_id,
    reply: r.parent_id !== null,
    body: r.body,
    at: r.at,
  }));
}

// How many topics (not replies) a group has.
export async function topicCount(db: Database, groupId: string): Promise<number> {
  const rows = await db.sql<{ n: number }[]>`
    select count(*)::int as n from topics_topics where group_id = ${groupId} and parent_id is null
  `;
  return rows[0]?.n ?? 0;
}

function pageOf(c: Context): number {
  const n = Number(c.req.query("page") ?? "1");
  return Number.isInteger(n) && n > 0 && n < 100000 ? n : 1;
}

// The Topics part of a group's page: a heading that opens and closes the list. It starts open
// when the group has topics.
export async function topicsSection(c: Context, kit: Kit, actor: Actor, group: GroupInfo) {
  const entries = await topicsOf(kit.db, group.id, pageOf(c));
  const names = new Map<string, string>();
  for (const e of entries)
    if (!names.has(e.personId)) names.set(e.personId, (await nameOf(kit.db, e.personId)) ?? "?");
  const blocked = c.req.query("blocked");
  const base = `/topics/${group.id}`;
  return (
    <details class="card section group-section" id="topics" open={entries.length > 0}>
      <summary>
        <h1 class="section-title">Topics:</h1>
      </summary>
      <div class="section-body">
        {blocked === undefined ? null : <BlockedWord word={blocked} feedback="/survey" />}
        <Thread
          entries={entries}
          names={names}
          groupNames={new Map()}
          me={actor.personId}
          urls={{
            add: `${base}/add`,
            edit: (id) => `${base}/${id}/edit`,
            remove: (id) => `${base}/${id}/delete`,
          }}
          placeholder="Topic"
          canWrite={actor.personId !== null && allowed(actor, "topics.write")}
        />
      </div>
    </details>
  );
}

function text(form: Record<string, unknown>, key: string): string {
  const v = form[key];
  return typeof v === "string" ? v : "";
}

export const room: Room = {
  key: "topics",
  mount(router, kit) {
    const back = (groupId: string, blocked?: string) =>
      `/groups/${groupId}${blocked === undefined ? "" : `?blocked=${encodeURIComponent(blocked)}`}#topics`;

    // A private group's Talk is for who may see the group (LNP54c).
    router.use("/:groupId/*", async (c, next) => {
      const actor = await actorOf(kit.db, c);
      if (!(await maySeeGroup(kit.db, actor, c.req.param("groupId") ?? ""))) return c.notFound();
      await next();
      return;
    });

    // Writes a topic, or a reply when the form names the topic it answers.
    router.post("/:groupId/add", async (c) => {
      const groupId = c.req.param("groupId");
      if (!isId(groupId)) return c.notFound();
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null || !allowed(actor, "topics.write"))
        return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody();
      const checked = await kit.doorIn.takeIn(text(form, "body"), "site");
      if (!checked.ok)
        return c.redirect(
          back(groupId, checked.why === "banned-word" ? (checked.word ?? "") : undefined),
          303,
        );
      const parentRaw = text(form, "parent");
      let parentId: string | null = null;
      if (isId(parentRaw)) {
        const found = await kit.db.sql<{ id: string; parent_id: string | null }[]>`
          select id, parent_id from topics_topics where id = ${parentRaw} and group_id = ${groupId}
        `;
        parentId = found[0] === undefined ? null : (found[0].parent_id ?? found[0].id);
      }
      await kit.db.sql`
        insert into topics_topics (id, group_id, person_id, parent_id, body)
        values (${newId()}, ${groupId}, ${actor.personId}, ${parentId}, ${checked.text})
      `;
      return c.redirect(back(groupId), 303);
    });

    const own = async (personId: string | null, groupId: string, id: string) => {
      if (personId === null || !isId(id)) return null;
      const rows = await kit.db.sql<{ id: string; person_id: string }[]>`
        select id, person_id from topics_topics
        where id = ${id} and group_id = ${groupId} and person_id = ${personId}
      `;
      return rows[0] ?? null;
    };

    router.post("/:groupId/:id/edit", async (c) => {
      const groupId = c.req.param("groupId");
      const actor = await actorOf(kit.db, c);
      const row = await own(actor.personId, groupId, c.req.param("id"));
      if (row === null) return c.notFound();
      if (!allowed(actor, "topics.edit-own", { ownerId: row.person_id, members: [] }))
        return c.redirect(back(groupId), 303);
      const checked = await kit.doorIn.takeIn(text(await c.req.parseBody(), "body"), "site");
      if (!checked.ok)
        return c.redirect(
          back(groupId, checked.why === "banned-word" ? (checked.word ?? "") : undefined),
          303,
        );
      await kit.db.sql`
        update topics_topics set body = ${checked.text}, edited_at = now() where id = ${row.id}
      `;
      return c.redirect(
        `/groups/${groupId}?note=${encodeURIComponent("Topic was successfully updated.")}#topics`,
        303,
      );
    });

    // Deletes a topic (with its replies) or a reply. Only the person who wrote it may.
    router.post("/:groupId/:id/delete", async (c) => {
      const groupId = c.req.param("groupId");
      const actor = await actorOf(kit.db, c);
      const row = await own(actor.personId, groupId, c.req.param("id"));
      if (row === null) return c.notFound();
      if (!allowed(actor, "topics.edit-own", { ownerId: row.person_id, members: [] }))
        return c.redirect(back(groupId), 303);
      await kit.db.sql`delete from topics_topics where id = ${row.id}`;
      return c.redirect(
        `/groups/${groupId}?note=${encodeURIComponent("Topic successfully deleted.")}#topics`,
        303,
      );
    });
  },
};

// What was said in groups' Talk since a time, for the AI check (phone-alerts).
export async function talkSince(db: Database, after: Date) {
  const rows = await db.sql<
    { id: string; group_id: string; person_id: string; body: string; at: Date }[]
  >`
    select id, group_id, person_id, body, greatest(at, coalesce(edited_at, at)) as at
    from topics_topics where greatest(at, coalesce(edited_at, at)) > ${after}
    order by 5, id limit 100`;
  return rows.map((r) => ({
    id: `talk-${r.id}`,
    personId: r.person_id,
    text: r.body,
    link: `/groups/${r.group_id}#topics`,
    groupId: r.group_id,
    at: r.at,
  }));
}
