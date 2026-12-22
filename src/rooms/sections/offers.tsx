// Room 4: Post sections. Objectives, Interested Users and Related Content under a post,
// each a list people add to, reply to, and edit or delete their own entries in.
// The Thread display here is also used for a post's comments.
import type { Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { isId, makeRef, newId } from "../../core/ids/offers.ts";
import { actorOf, allowed } from "../../core/permissions/offers.ts";
import { Button, Hidden, Icon, TextArea } from "../../theme/offers.tsx";
import { speakingGroup } from "../groups/offers.tsx";
import { openPost } from "../posts/offers.tsx";

export const KINDS = ["objective", "interest", "related"] as const;
export type Kind = (typeof KINDS)[number];

export const KIND_TITLES: Record<Kind, string> = {
  objective: "Objectives",
  interest: "Interested Users",
  related: "Related Content",
};

const KIND_ADD: Record<Kind, string> = {
  objective: "Add Objective",
  interest: "Interest",
  related: "Add Related Content",
};

const KIND_SAYS: Record<Kind, string> = {
  objective: "added an objective to",
  interest: "said they are interested in",
  related: "added related content to",
};

// Long entries show this many letters, then a See more fold with the rest.
export const SHORT = 350;

export type Entry = {
  id: string;
  personId: string;
  groupId: string | null;
  parentId: string | null;
  body: string;
  at: Date;
  editedAt: Date | null;
  // Comments only: hidden or held by a group's mod aid, or reply when its mod aid wrote it.
  aid?: string;
};

type Row = {
  id: string;
  person_id: string;
  group_id: string | null;
  parent_id: string | null;
  body: string;
  at: Date;
  edited_at: Date | null;
  kind: string;
};

function fromRow(r: Row): Entry {
  return {
    id: r.id,
    personId: r.person_id,
    groupId: r.group_id,
    parentId: r.parent_id,
    body: r.body,
    at: r.at,
    editedAt: r.edited_at,
  };
}

// Every entry of every section of a post, newest first, by section.
export async function sectionsOf(db: Database, postId: string): Promise<Map<Kind, Entry[]>> {
  const out = new Map<Kind, Entry[]>(KINDS.map((k) => [k, []]));
  const rows = await db.sql<Row[]>`
    select id, person_id, group_id, parent_id, body, at, edited_at, kind from sections_entries
    where post_id = ${postId} and deleted_at is null order by at desc
  `;
  for (const r of rows) out.get(r.kind as Kind)?.push(fromRow(r));
  return out;
}

// How long ago, in plain words.
export function ago(at: Date): string {
  const s = Math.max(0, Math.round((Date.now() - at.getTime()) / 1000));
  const say = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"} ago`;
  if (s < 60) return "just now";
  if (s < 3600) return say(Math.floor(s / 60), "minute");
  if (s < 86400) return say(Math.floor(s / 3600), "hour");
  if (s < 86400 * 30) return say(Math.floor(s / 86400), "day");
  if (s < 86400 * 365) return say(Math.floor(s / (86400 * 30)), "month");
  return say(Math.floor(s / (86400 * 365)), "year");
}

// Text cut at a word near the limit, with the rest inside a See more fold.
export function Longer(props: { text: string; limit?: number }) {
  const limit = props.limit ?? SHORT;
  if (props.text.length <= limit) return <p class="entry-text">{props.text}</p>;
  const space = props.text.lastIndexOf(" ", limit);
  const cut = space > limit / 2 ? space : limit;
  return (
    <div class="entry-text">
      <span>{props.text.slice(0, cut)}</span>
      <details class="more">
        <summary>See more</summary>
        <span>{props.text.slice(cut)}</span>
      </details>
    </div>
  );
}

export type ThreadUrls = {
  add: string;
  edit: (id: string) => string;
  remove: (id: string) => string;
  flag?: (id: string) => string;
  unflag?: (id: string) => string;
  // Puts a comment a group's mod aid kept out back in the group's space.
  putBack?: (id: string) => string;
};

export type ThreadProps = {
  entries: Entry[];
  names: Map<string, string>;
  groupNames: Map<string, string>;
  me: string | null;
  urls: ThreadUrls;
  placeholder: string;
  canWrite: boolean;
  flagged?: Set<string>;
  // How many flags each entry has, shown beside its flag button as on the old site.
  flagCounts?: Map<string, number>;
  // When the page shows the box to write in somewhere else, as the old Problem page does.
  noAddBox?: boolean;
  // Comments kept out by a mod aid that this person may put back (they run the group).
  canPutBack?: Set<string>;
};

// A date as the old site wrote it: 05-12-2026.
export function dayMonthYear(d: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(d.getUTCDate())}-${two(d.getUTCMonth() + 1)}-${d.getUTCFullYear()}`;
}

// The box to write in and its Submit button beside it, as on the old site.
export function AddForm(props: { action: string; label: string; id: string; parent?: string }) {
  return (
    <form class="add-form" method="post" action={props.action}>
      {props.parent === undefined ? null : <Hidden name="parent" value={props.parent} />}
      <TextArea label={props.label} name="body" quiet id={props.id} />
      <Button label="Submit" />
    </form>
  );
}

function OneEntry(props: ThreadProps & { entry: Entry; replies: Entry[] }) {
  const e = props.entry;
  const who = props.names.get(e.personId) ?? "someone";
  const group = e.groupId === null ? undefined : props.groupNames.get(e.groupId);
  const mine = props.me !== null && props.me === e.personId;
  // As on the old site, only top entries show Edited and take replies; replies do not.
  const top = e.parentId === null;
  const flagUrl = props.urls.flag;
  const unflagUrl = props.urls.unflag;
  const out = e.aid === "hidden" || e.aid === "held";
  const putBack = props.urls.putBack;
  return (
    <div class={out ? "media-box aid-out" : "media-box"} id={`entry-${e.id}`}>
      <h5 class="media-heading">{who}</h5>
      {group === undefined ? null : (
        <span class="as-group">
          as a group (<a href={`/groups/${e.groupId}`}>{group}</a>)
        </span>
      )}
      {e.aid === "reply" ? <span class="aid-reply">written by the group's mod aid</span> : null}
      {out ? (
        <div class="aid-note">
          {e.aid === "held"
            ? "Waiting for the group's mod aid to read it. "
            : "Hidden by the group's mod aid. "}
          Only the writer and the group's admins see this.
          {putBack !== undefined && props.canPutBack?.has(e.id) === true ? (
            <form class="inline" method="post" action={putBack(e.id)}>
              <button class="as-link" type="submit">
                Put it back
              </button>
            </form>
          ) : null}
        </div>
      ) : null}
      <Longer text={e.body} />
      <ul class="media-detail">
        <li>
          <Icon name="calendar" /> {ago(e.at)}
        </li>
        {e.editedAt === null || !top ? null : (
          <li class="edited">Edited: {dayMonthYear(e.editedAt)}</li>
        )}
      </ul>
      {props.canWrite ? (
        <div class="entry-actions">
          {mine ? (
            <details class="inline">
              <summary>Edit</summary>
              <form class="add-form" method="post" action={props.urls.edit(e.id)}>
                <TextArea label="Edit" name="body" value={e.body} quiet id={`edit-${e.id}`} />
                <Button label="Update" />
              </form>
            </details>
          ) : null}
          {mine ? (
            <form method="post" action={props.urls.remove(e.id)}>
              <button class="as-link" type="submit">
                Delete
              </button>
            </form>
          ) : null}
          {top ? (
            <details class="inline">
              <summary>Reply</summary>
              <AddForm action={props.urls.add} label="Reply" id={`reply-${e.id}`} parent={e.id} />
            </details>
          ) : null}
          {!mine && flagUrl !== undefined ? (
            <>
              {props.flagged?.has(e.id) === true ? (
                unflagUrl === undefined ? (
                  <span class="icon-button chosen-flag" title="You flagged this">
                    <Icon name="flag" label="Flagged" />
                  </span>
                ) : (
                  <form class="inline" method="post" action={unflagUrl(e.id)}>
                    <button
                      class="icon-button chosen-flag"
                      type="submit"
                      title="Un-Flag this comment"
                    >
                      <Icon name="flag" label="Un-Flag" />
                    </button>
                  </form>
                )
              ) : (
                <details class="inline">
                  <summary class="icon-button" title="Flag this comment">
                    <Icon name="flag-checkered" label="Flag" />
                  </summary>
                  <form class="add-form" method="post" action={flagUrl(e.id)}>
                    <TextArea label="Reason" name="reason" quiet id={`flag-${e.id}`} />
                    <Button label="Create" />
                  </form>
                </details>
              )}
              {props.flagCounts === undefined ? null : (
                <span class="flag-count">{props.flagCounts.get(e.id) ?? 0}</span>
              )}
            </>
          ) : null}
        </div>
      ) : null}
      {props.replies.length === 0 ? null : (
        <div class="replies">
          {props.replies.map((r) => (
            <OneEntry {...props} entry={r} replies={[]} />
          ))}
        </div>
      )}
    </div>
  );
}

// A list of entries with replies under each, and a box to add one.
export function Thread(props: ThreadProps) {
  const top = props.entries.filter((e) => e.parentId === null);
  const repliesTo = (id: string) =>
    props.entries.filter((e) => e.parentId === id).sort((a, b) => a.at.getTime() - b.at.getTime());
  return (
    <div class="thread">
      {props.canWrite && props.noAddBox !== true ? (
        <AddForm action={props.urls.add} label={props.placeholder} id={`add-${props.urls.add}`} />
      ) : null}
      {top.map((e) => (
        <OneEntry {...props} entry={e} replies={repliesTo(e.id)} />
      ))}
    </div>
  );
}

// A section heading with the caret that shows whether it is open, as on the old site.
export function SectionTitle(props: { title: string }) {
  return (
    <h1 class="section-title">
      <span class="caret-closed">
        <Icon name="caret-right" />
      </span>
      <span class="caret-open">
        <Icon name="caret-down" />
      </span>{" "}
      {props.title}
    </h1>
  );
}

// One fold-open section of a post. It starts open when it has something in it.
export function SectionPanel(
  props: Omit<ThreadProps, "urls" | "placeholder"> & { postId: string; kind: Kind },
) {
  const base = `/sections/${props.postId}`;
  const urls: ThreadUrls = {
    add: `${base}/${props.kind}/add`,
    edit: (id) => `${base}/entry/${id}/edit`,
    remove: (id) => `${base}/entry/${id}/delete`,
  };
  return (
    <details class="section" id={props.kind} open={props.entries.length > 0}>
      <summary>
        <SectionTitle title={`${KIND_TITLES[props.kind]}:`} />
      </summary>
      <div class="section-body">
        <Thread {...props} urls={urls} placeholder={KIND_ADD[props.kind]} />
      </div>
    </details>
  );
}

function text(form: Record<string, unknown>, key: string): string {
  const v = form[key];
  return typeof v === "string" ? v : "";
}

// Where to send someone whose words had a blocked word in them.
export function blockedAt(postId: string, word: string | undefined, anchor: string): string {
  return `/posts/${postId}?blocked=${encodeURIComponent(word ?? "")}#${anchor}`;
}

export const room: Room = {
  key: "sections",
  mount(router, kit) {
    // Delete account: this room's share of what the person made goes.
    kit.events.on("accounts.deleted", async (event) => {
      const p = event.data["person"];
      if (typeof p !== "string") return;
      await kit.db.sql`delete from sections_entries where person_id = ${p} and kind = 'interest'`;
    });

    const by = (personId: string) => ({ personId, throughAssistant: false });

    router.post("/:postId/:kind/add", async (c) => {
      const actor = await actorOf(kit.db, c);
      const kind = c.req.param("kind") as Kind;
      if (!(KINDS as readonly string[]).includes(kind)) return c.notFound();
      const post = await openPost(kit.db, actor, c.req.param("postId"), true);
      if (post === null) return c.notFound();
      if (!allowed(actor, "sections.add") || actor.personId === null)
        return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody();
      const checked = await kit.doorIn.takeIn(text(form, "body"), "site");
      if (!checked.ok) {
        if (checked.why === "banned-word")
          return c.redirect(blockedAt(post.number, checked.word, kind), 303);
        return c.redirect(`/posts/${post.number}#${kind}`, 303);
      }
      const parentRaw = text(form, "parent");
      let parentId: string | null = null;
      if (isId(parentRaw)) {
        const found = await kit.db.sql<{ id: string }[]>`
          select id from sections_entries
          where id = ${parentRaw} and post_id = ${post.id} and kind = ${kind}
        `;
        parentId = found[0]?.id ?? null;
      }
      const groupId = await speakingGroup(kit.db, actor.personId, post.groupId);
      await kit.db.sql`
        insert into sections_entries (id, post_id, kind, person_id, group_id, parent_id, body)
        values (${newId()}, ${post.id}, ${kind}, ${actor.personId}, ${groupId}, ${parentId},
          ${checked.text})
      `;
      await kit.events.emit(
        `sections.${kind}-added`,
        by(actor.personId),
        makeRef(post.home, post.id),
        {
          title: post.title,
          what: KIND_SAYS[kind],
          link: `/posts/${post.number}#${kind}`,
        },
      );
      return c.redirect(`/posts/${post.number}#${kind}`, 303);
    });

    const ownEntry = async (personId: string | null, postId: string, id: string) => {
      if (personId === null || !isId(id)) return null;
      const rows = await kit.db.sql<{ id: string; kind: string; person_id: string }[]>`
        select id, kind, person_id from sections_entries
        where id = ${id} and post_id = ${postId} and deleted_at is null
      `;
      const row = rows[0];
      return row === undefined ? null : row;
    };

    router.post("/:postId/entry/:id/edit", async (c) => {
      const actor = await actorOf(kit.db, c);
      const post = await openPost(kit.db, actor, c.req.param("postId"), true);
      if (post === null) return c.notFound();
      const row = await ownEntry(actor.personId, post.id, c.req.param("id"));
      if (row === null) return c.notFound();
      const holder = { ownerId: row.person_id, members: [] };
      if (!allowed(actor, "sections.edit-own", holder))
        return c.redirect(`/posts/${post.number}`, 303);
      const form = await c.req.parseBody();
      const checked = await kit.doorIn.takeIn(text(form, "body"), "site");
      if (!checked.ok) {
        if (checked.why === "banned-word")
          return c.redirect(blockedAt(post.number, checked.word, row.kind), 303);
        return c.redirect(`/posts/${post.number}#${row.kind}`, 303);
      }
      await kit.db.sql`
        update sections_entries set body = ${checked.text}, edited_at = now() where id = ${row.id}
      `;
      return c.redirect(`/posts/${post.number}#${row.kind}`, 303);
    });

    router.post("/:postId/entry/:id/delete", async (c) => {
      const actor = await actorOf(kit.db, c);
      const post = await openPost(kit.db, actor, c.req.param("postId"), true);
      if (post === null) return c.notFound();
      const row = await ownEntry(actor.personId, post.id, c.req.param("id"));
      if (row === null) return c.notFound();
      const holder = { ownerId: row.person_id, members: [] };
      if (!allowed(actor, "sections.delete-own", holder))
        return c.redirect(`/posts/${post.number}`, 303);
      await kit.db.sql`update sections_entries set deleted_at = now() where id = ${row.id}`;
      return c.redirect(`/posts/${post.number}#${row.kind}`, 303);
    });
  },
};

// The newest entries on the whole site (objectives, interested users, related content), newest
// first, for the Recent page: which post, who, what kind, a reply or not, the words and when.
export async function recentEntries(
  db: Database,
  limit: number,
): Promise<
  {
    id: string;
    postId: string;
    personId: string;
    kind: Kind;
    reply: boolean;
    body: string;
    at: Date;
  }[]
> {
  const rows = await db.sql<
    {
      id: string;
      post_id: string;
      person_id: string;
      kind: Kind;
      parent_id: string | null;
      body: string;
      at: Date;
    }[]
  >`
    select id, post_id, person_id, kind, parent_id, body, at from sections_entries
    where deleted_at is null order by at desc limit ${limit}
  `;
  return rows.map((r) => ({
    id: r.id,
    postId: r.post_id,
    personId: r.person_id,
    kind: r.kind,
    reply: r.parent_id !== null,
    body: r.body,
    at: r.at,
  }));
}

// Objectives, interest and related content written since a time, for the AI check.
export async function entriesSince(db: Database, after: Date) {
  const rows = await db.sql<
    { id: string; post_id: string; person_id: string; body: string; at: Date }[]
  >`
    select id, post_id, person_id, body, greatest(at, coalesce(edited_at, at)) as at
    from sections_entries
    where greatest(at, coalesce(edited_at, at)) > ${after} and deleted_at is null
    order by 5, id limit 100`;
  return rows.map((r) => ({
    id: `entry-${r.id}`,
    personId: r.person_id,
    text: r.body,
    link: `/posts/${r.post_id}#entry-${r.id}`,
    postId: r.post_id,
    at: r.at,
  }));
}
