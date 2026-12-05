// Room 4: Post sections. Objectives, Interested Users and Related Content under a post,
// each a list people add to, reply to, and edit or delete their own entries in.
// The Thread display here is also used for a post's comments.
import type { Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { isId, makeRef, newId } from "../../core/ids/offers.ts";
import { actorOf, allowed } from "../../core/permissions/offers.ts";
import { Button, Hidden, Select, TextArea } from "../../theme/offers.tsx";
import { groupsOf } from "../groups/offers.tsx";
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
export const SHORT = 400;

export type Entry = {
  id: string;
  personId: string;
  groupId: string | null;
  parentId: string | null;
  body: string;
  at: Date;
  editedAt: Date | null;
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
};

export type ThreadProps = {
  entries: Entry[];
  names: Map<string, string>;
  groupNames: Map<string, string>;
  me: string | null;
  myGroups: { id: string; name: string }[];
  urls: ThreadUrls;
  placeholder: string;
  canWrite: boolean;
  flagged?: Set<string>;
};

// Who to post as: yourself, or a group you are in.
export function PostAs(props: { groups: { id: string; name: string }[]; me: string }) {
  if (props.groups.length === 0) return null;
  const choices = [
    { value: "", label: `${props.me} (as yourself)` },
    ...props.groups.map((g) => ({ value: g.id, label: `${g.name} (as a group)` })),
  ];
  return <Select label="Post as" name="as" choices={choices} value="" />;
}

function OneEntry(props: ThreadProps & { entry: Entry; replies: Entry[] }) {
  const e = props.entry;
  const who = props.names.get(e.personId) ?? "someone";
  const group = e.groupId === null ? undefined : props.groupNames.get(e.groupId);
  const mine = props.me !== null && props.me === e.personId;
  const myName = props.me === null ? "" : (props.names.get(props.me) ?? "you");
  return (
    <li class="entry">
      <div class="entry-head">
        <a href={`/posts/by/${who}`}>{who}</a>
        {group === undefined ? null : (
          <span class="meta">
            {" "}
            as a group (<a href={`/groups/${e.groupId}`}>{group}</a>)
          </span>
        )}
      </div>
      <Longer text={e.body} />
      <div class="meta entry-foot">
        <span>{ago(e.at)}</span>
        {e.editedAt === null ? null : (
          <span class="edited">Edited: {e.editedAt.toISOString().slice(0, 10)}</span>
        )}
      </div>
      {props.canWrite ? (
        <div class="row entry-actions">
          <details>
            <summary>Reply</summary>
            <form method="post" action={props.urls.add}>
              <Hidden name="parent" value={e.parentId ?? e.id} />
              <TextArea label="Your reply" name="body" />
              <PostAs groups={props.myGroups} me={myName} />
              <Button label="Reply" />
            </form>
          </details>
          {mine ? (
            <details>
              <summary>Edit</summary>
              <form method="post" action={props.urls.edit(e.id)}>
                <TextArea label="Change it" name="body" value={e.body} />
                <Button label="Save" />
              </form>
            </details>
          ) : null}
          {mine ? (
            <form method="post" action={props.urls.remove(e.id)}>
              <Button label="Delete" kind="danger" />
            </form>
          ) : null}
          {!mine && props.urls.flag !== undefined ? (
            props.flagged?.has(e.id) === true ? (
              <span class="meta">You flagged this</span>
            ) : (
              <details>
                <summary>Flag</summary>
                <form method="post" action={props.urls.flag(e.id)}>
                  <TextArea label="What is wrong?" name="reason" />
                  <Button label="Send to admins" kind="danger" />
                </form>
              </details>
            )
          ) : null}
        </div>
      ) : null}
      {props.replies.length === 0 ? null : (
        <ul class="replies">
          {props.replies.map((r) => (
            <OneEntry {...props} entry={r} replies={[]} />
          ))}
        </ul>
      )}
    </li>
  );
}

// A list of entries with replies under each, and a box to add one.
export function Thread(props: ThreadProps) {
  const top = props.entries.filter((e) => e.parentId === null);
  const repliesTo = (id: string) =>
    props.entries.filter((e) => e.parentId === id).sort((a, b) => a.at.getTime() - b.at.getTime());
  const myName = props.me === null ? "" : (props.names.get(props.me) ?? "you");
  return (
    <div class="thread">
      {props.canWrite ? (
        <form method="post" action={props.urls.add}>
          <TextArea label={props.placeholder} name="body" />
          <PostAs groups={props.myGroups} me={myName} />
          <Button label="Submit" />
        </form>
      ) : null}
      {top.length === 0 ? <p class="meta">Nothing here yet.</p> : null}
      <ul class="entries">
        {top.map((e) => (
          <OneEntry {...props} entry={e} replies={repliesTo(e.id)} />
        ))}
      </ul>
    </div>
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
    <details class="fold" id={props.kind} open={props.entries.length > 0}>
      <summary>
        <h2>{KIND_TITLES[props.kind]}:</h2>
      </summary>
      <Thread {...props} urls={urls} placeholder={KIND_ADD[props.kind]} />
    </details>
  );
}

function text(form: Record<string, unknown>, key: string): string {
  const v = form[key];
  return typeof v === "string" ? v : "";
}

// The group a person may speak for, or null for themselves.
export async function speakingFor(
  db: Database,
  personId: string,
  groupId: string,
): Promise<string | null> {
  if (groupId === "" || !isId(groupId)) return null;
  const mine = await groupsOf(db, personId);
  return mine.some((g) => g.id === groupId) ? groupId : null;
}

// Where to send someone whose words had a blocked word in them.
export function blockedAt(postId: string, word: string | undefined, anchor: string): string {
  return `/posts/${postId}?blocked=${encodeURIComponent(word ?? "")}#${anchor}`;
}

export const room: Room = {
  key: "sections",
  mount(router, kit) {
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
          return c.redirect(blockedAt(post.id, checked.word, kind), 303);
        return c.redirect(`/posts/${post.id}#${kind}`, 303);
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
      const groupId = await speakingFor(kit.db, actor.personId, text(form, "as"));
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
          link: `/posts/${post.id}#${kind}`,
        },
      );
      return c.redirect(`/posts/${post.id}#${kind}`, 303);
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
      if (!allowed(actor, "sections.edit-own", holder)) return c.redirect(`/posts/${post.id}`, 303);
      const form = await c.req.parseBody();
      const checked = await kit.doorIn.takeIn(text(form, "body"), "site");
      if (!checked.ok) {
        if (checked.why === "banned-word")
          return c.redirect(blockedAt(post.id, checked.word, row.kind), 303);
        return c.redirect(`/posts/${post.id}#${row.kind}`, 303);
      }
      await kit.db.sql`
        update sections_entries set body = ${checked.text}, edited_at = now() where id = ${row.id}
      `;
      return c.redirect(`/posts/${post.id}#${row.kind}`, 303);
    });

    router.post("/:postId/entry/:id/delete", async (c) => {
      const actor = await actorOf(kit.db, c);
      const post = await openPost(kit.db, actor, c.req.param("postId"), true);
      if (post === null) return c.notFound();
      const row = await ownEntry(actor.personId, post.id, c.req.param("id"));
      if (row === null) return c.notFound();
      const holder = { ownerId: row.person_id, members: [] };
      if (!allowed(actor, "sections.delete-own", holder))
        return c.redirect(`/posts/${post.id}`, 303);
      await kit.db.sql`update sections_entries set deleted_at = now() where id = ${row.id}`;
      return c.redirect(`/posts/${post.id}#${row.kind}`, 303);
    });
  },
};
