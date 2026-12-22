// Room: the bridge to the old Needpedia (o.needpedia.org).
// The old site (Rails) cannot federate by itself, so it gets a bridge, as Bridgy Fed gives web
// sites: a small program on the old server reads its public posts and comments (it only
// reads) and sends the new and changed ones here each minute, with a key. They are shown here
// as posts of another Needpedia instance (home o.needpedia.org, the same numbers as there), and
// shared with the fediverse by one group account, @o.needpedia.org@ this copy's address, the way
// Lemmy groups share forum threads. Private posts, messages, emails and passwords never come.
import type { Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import type { GroupInfo, GroupItem } from "../../core/federation/offers.ts";
import { newId, oldSiteId } from "../../core/ids/offers.ts";
import { OLD_SITE } from "../../core/adapters/offers.ts";
import {
  farPosts,
  keepFarComment,
  keepFarPost,
  markFarHome,
  markOldComments,
  onPostsChange,
  ownComments,
  ownWiki,
  postIdByNumber,
  postWords,
  tellFarComment,
  typeFromOld,
  type PostType,
} from "../posts/offers.tsx";
import { oldSiteOn } from "../network/offers.tsx";
import { personForElsewhere, personFromAfar } from "../accounts/offers.tsx";

export const OLD_HOME = OLD_SITE;
export const OLD_GROUP = "o.needpedia.org";
// The most posts and comments one report may bring.
export const MOST = 500;

async function stateOf(db: Database, name: string): Promise<string> {
  const rows = await db.sql<
    { value: string }[]
  >`select value from bridge_state where name = ${name}`;
  return rows[0]?.value ?? "";
}

async function setState(db: Database, name: string, value: string): Promise<void> {
  const changed = await db.sql`update bridge_state set value = ${value} where name = ${name}`;
  if (changed.count === 0)
    await db.sql`insert into bridge_state (name, value) values (${name}, ${value}) on conflict do nothing`;
}

// The key the old server's program sends; made once.
export async function bridgeKey(db: Database): Promise<string> {
  const have = await stateOf(db, "key");
  if (have !== "") return have;
  await db.sql`insert into bridge_state (name, value) values ('key', ${newId() + newId()})
    on conflict (name) do nothing`;
  return stateOf(db, "key");
}

// The group account the fediverse sees for the old site.
export const oldSiteGroup = (db: Database, home: string) => ({
  find(identifier: string): GroupInfo | null {
    if (identifier !== OLD_GROUP) return null;
    return {
      name: "Needpedia (original site)",
      summary:
        "The original Needpedia at o.needpedia.org: its public Subjects, Problems and Ideas, " +
        "shared through a bridge, since that site cannot join the fediverse by itself.",
      url: OLD_HOME,
    };
  },
  async items(identifier: string, limit: number): Promise<GroupItem[]> {
    if (identifier !== OLD_GROUP) return [];
    return (await farPosts(db, OLD_HOME, limit)).map((p) => itemOf(home, p));
  },
});

function itemOf(
  home: string,
  p: {
    number: string;
    title: string;
    body: string;
    ownerName: string;
    createdAt: Date;
    updatedAt: Date;
  },
): GroupItem {
  return {
    id: `${home}/posts/${p.number}`,
    title: p.title,
    html: p.body,
    url: `${OLD_HOME}/posts/${p.number}`,
    author: p.ownerName,
    published: p.createdAt,
    updated: p.updatedAt,
  };
}

// What the old server's program sends.
type OldPerson = { id: number; uuid?: string | null; name?: string | null };
type OldPost = {
  id: number;
  post_type: string;
  title?: string | null;
  html?: string | null;
  subject_id?: number | null;
  problem_id?: number | null;
  post_id?: number | null;
  private?: boolean | null;
  deleted_at?: string | null;
  created_at: string;
  updated_at: string;
  user: OldPerson;
};
// A comment on one of this copy's posts kept there has POST_URL (that post's address here) and,
// when it answers a comment made here, PARENT_LNP (that comment's ID here).
type OldComment = {
  id: number;
  post_id: number;
  post_url?: string | null;
  parent_id?: number | null;
  parent_lnp?: string | null;
  body?: string | null;
  created_at: string;
  gone?: boolean | null;
  user: OldPerson;
};

const when = (v: string | null | undefined): Date => {
  const d = new Date(v ?? "");
  return Number.isNaN(d.getTime()) ? new Date() : d;
};
const oldId = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};
// Old tokens were links to the old site's token pages; here they are dropped from the words.
const withoutOldTokens = (html: string): string =>
  html.replace(/<a[^>]*href="\/post_tokens\/[^"]*"[^>]*>[\s\S]*?<\/a>/gi, "");

async function personOf(db: Database, u: OldPerson): Promise<string | null> {
  const id = oldId(u.id);
  if (id === null) return null;
  return personFromAfar(db, {
    uuid: String(u.uuid ?? ""),
    id: oldSiteId("user", id),
    name: String(u.name ?? ""),
  });
}

function parentOf(type: PostType, p: OldPost): string | null {
  const pick =
    type === "problem"
      ? oldId(p.subject_id)
      : type === "idea"
        ? (oldId(p.problem_id) ?? oldId(p.subject_id))
        : type === "layer"
          ? oldId(p.post_id)
          : null;
  return pick === null ? null : oldSiteId("post", pick);
}

export type Report = {
  new: number;
  changed: number;
  same: number;
  comments: number;
  shared: number;
};

// Keeps one report from the old site. SHARE sends a new or changed post to the group's
// followers (a change goes as a change, so servers that have the post update it).
export async function takeReport(
  db: Database,
  body: { posts?: unknown; comments?: unknown },
  share: (item: GroupItem, isNew: boolean) => Promise<number>,
  home: string,
  tell: (commentId: string) => Promise<void> = async () => {},
): Promise<Report> {
  const out: Report = { new: 0, changed: 0, same: 0, comments: 0, shared: 0 };
  await markFarHome(db, OLD_HOME);
  const posts = (Array.isArray(body.posts) ? body.posts : []).slice(0, MOST) as OldPost[];
  // Parents first, so a Problem finds its Subject even when both come in one report.
  const order: Record<string, number> = { subject: 0, area: 0, problem: 1, idea: 2, layer: 3 };
  posts.sort((a, b) => (order[a.post_type] ?? 4) - (order[b.post_type] ?? 4));
  for (const p of posts) {
    const n = oldId(p.id);
    const type = typeFromOld(p.post_type === "area" ? "subject" : String(p.post_type ?? ""));
    if (n === null || type === null) continue;
    const owner = await personOf(db, p.user ?? { id: 0 });
    if (owner === null) continue;
    const done = await keepFarPost(db, {
      id: oldSiteId("post", n),
      home: OLD_HOME,
      number: String(n),
      ownerId: owner,
      type,
      parentId: parentOf(type, p),
      title: String(p.title ?? ""),
      html: withoutOldTokens(String(p.html ?? "")),
      createdAt: when(p.created_at),
      updatedAt: when(p.updated_at),
      gone: p.deleted_at !== null && p.deleted_at !== undefined,
      private: p.private === true,
    });
    out[done] += 1;
    const shown = p.private !== true && (p.deleted_at ?? null) === null && type !== "layer";
    if (done !== "same" && shown) {
      out.shared += await share(
        itemOf(home, {
          number: String(n),
          title: String(p.title ?? ""),
          body: withoutOldTokens(String(p.html ?? "")),
          ownerName: String(p.user?.name ?? "someone"),
          createdAt: when(p.created_at),
          updatedAt: when(p.updated_at),
        }),
        done === "new",
      );
    }
  }
  const comments = (Array.isArray(body.comments) ? body.comments : []).slice(
    0,
    MOST,
  ) as OldComment[];
  const mine = `${home}/posts/`;
  for (const c of comments) {
    const n = oldId(c.id);
    if (n === null) continue;
    const url = typeof c.post_url === "string" ? c.post_url : "";
    const oldPost = oldId(c.post_id);
    const post = url.startsWith(mine)
      ? await postIdByNumber(db, url.slice(mine.length))
      : oldPost === null
        ? null
        : oldSiteId("post", oldPost);
    if (post === null) continue;
    const by = await personOf(db, c.user ?? { id: 0 });
    if (by === null) continue;
    const parent = oldId(c.parent_id);
    const lnp = typeof c.parent_lnp === "string" && c.parent_lnp !== "" ? c.parent_lnp : null;
    const kept = await keepFarComment(db, {
      id: oldSiteId("comment", n),
      postId: post,
      personId: by,
      parentId: lnp ?? (parent === null ? null : oldSiteId("comment", parent)),
      text: String(c.body ?? ""),
      at: when(c.created_at),
      gone: c.gone === true,
      from: OLD_HOME,
    });
    if (kept !== null) out.comments += 1;
    if (kept === "new") await tell(oldSiteId("comment", n));
  }
  await setState(db, "last-report", new Date().toISOString());
  return out;
}

// The line the old site holds open (LNP53b). Every change here to posts or comments adds one
// to the count and answers every waiting line at once; the old server then copies it. A line
// that brings an older count (or none) is answered at once, so nothing is missed between
// lines; one with the current count waits about WAIT_MS, then is answered "no change".
export const WAIT_MS = 45000;
let changeCount = 0;
const waiting = new Map<(woke: boolean) => void, number>();
function changed(): void {
  changeCount += 1;
  for (const wake of [...waiting.keys()]) wake(true);
}
// Lines held past WAIT_MS are answered "no change" (checked every 5 seconds).
function expire(now: number): void {
  for (const [wake, until] of [...waiting]) if (until <= now) wake(false);
}
const WAKE_ON = [
  "posts.created",
  "posts.edited",
  "posts.deleted",
  "posts.restored",
  "posts.commented",
  "posts.layer-added",
  "posts.child-added",
  "posts.translated",
];

// Old-site comments that came before comments were marked get their mark once (LNP53), before
// this copy's own comments are first given out.
export const OLD_COMMENTS_UP_TO = 100000;
async function commentsMarked(db: Database): Promise<void> {
  if ((await stateOf(db, "comments-marked")) === "1") return;
  await markOldComments(db, OLD_COMMENTS_UP_TO);
  await setState(db, "comments-marked", "1");
}

// What the old server's programs hear while a captain has the old site turned off (LNP54, the
// Servers page). They keep their place, so everything missed crosses when it is on again.
const OFF = { ok: false, problem: "the old site is turned off here" };

export const room: Room = {
  key: "bridge",
  mount(router, kit) {
    for (const kind of WAKE_ON) kit.events.on(kind, () => changed());
    onPostsChange(changed);
    kit.every(5000, async () => expire(Date.now()));
    kit.every(60000, async () => {
      await bridgeKey(kit.db);
      await commentsMarked(kit.db);
    });
    // The old server's program reports here: a JSON body with its key, posts and comments.
    router.post("/old-site", async (c) => {
      let body: { key?: unknown; posts?: unknown; comments?: unknown };
      try {
        body = (await c.req.json()) as typeof body;
      } catch {
        return c.json({ ok: false, problem: "not JSON" }, 400);
      }
      const key = typeof body.key === "string" ? body.key : "";
      if (key === "" || key !== (await bridgeKey(kit.db))) return c.json({ ok: false }, 403);
      if (!(await oldSiteOn(kit.db))) return c.json(OFF, 503);
      const report = await takeReport(
        kit.db,
        body,
        (item, isNew) => kit.fediverse.share(OLD_GROUP, item, isNew),
        kit.home,
        (id) => tellFarComment(kit, id),
      );
      return c.json({ ok: true, ...report });
    });
    // The return trip (LNP52): the old server's second program asks, with the same key, for
    // this copy's own wiki posts changed since a time, and for one post's words to send home.
    const keyOk = async (given: string | undefined) =>
      (given ?? "") !== "" && given === (await bridgeKey(kit.db));
    router.get("/own-wiki", async (c) => {
      if (!(await keyOk(c.req.header("x-bridge-key")))) return c.json({ ok: false }, 403);
      if (!(await oldSiteOn(kit.db))) return c.json(OFF, 503);
      const posts = await ownWiki(kit.db, kit.home, c.req.query("since") ?? "", MOST);
      const people = new Map<string, { name: string; uuid: string | null }>();
      const out = [];
      for (const p of posts) {
        const who = people.get(p.ownerId) ?? (await personForElsewhere(kit.db, p.ownerId));
        people.set(p.ownerId, who);
        out.push({ ...p, owner: { id: p.ownerId, ...who } });
      }
      return c.json({ ok: true, home: kit.home, posts: out });
    });
    // Comments made here on the posts the old site keeps (LNP53), changed since a time, for
    // the second program to keep there. Ones that came from the old site never go back.
    router.get("/own-comments", async (c) => {
      if (!(await keyOk(c.req.header("x-bridge-key")))) return c.json({ ok: false }, 403);
      if (!(await oldSiteOn(kit.db))) return c.json(OFF, 503);
      await commentsMarked(kit.db);
      const since = c.req.query("since") ?? "";
      const list = await ownComments(kit.db, kit.home, OLD_HOME, since, MOST);
      const people = new Map<string, { name: string; uuid: string | null }>();
      const out = [];
      for (const k of list) {
        const who = people.get(k.personId) ?? (await personForElsewhere(kit.db, k.personId));
        people.set(k.personId, who);
        out.push({ ...k, person: { id: k.personId, ...who } });
      }
      return c.json({ ok: true, home: kit.home, comments: out });
    });
    // Held open by the old server's always-running program (LNP53b): answers the moment a
    // post or comment changes here, so the old site copies it within seconds.
    router.get("/wait", async (c) => {
      if (!(await keyOk(c.req.header("x-bridge-key")))) return c.json({ ok: false }, 403);
      if (!(await oldSiteOn(kit.db))) return c.json(OFF, 503);
      const seen = c.req.query("count") ?? "";
      if (seen !== String(changeCount))
        return c.json({ ok: true, changed: true, count: String(changeCount) });
      const woke = await new Promise<boolean>((done) => {
        const wake = (yes: boolean) => {
          waiting.delete(wake);
          done(yes);
        };
        waiting.set(wake, Date.now() + WAIT_MS);
      });
      return c.json({ ok: true, changed: woke, count: String(changeCount) });
    });
    router.get("/post-words", async (c) => {
      if (!(await keyOk(c.req.header("x-bridge-key")))) return c.json({ ok: false }, 403);
      if (!(await oldSiteOn(kit.db))) return c.json(OFF, 503);
      const w = await postWords(kit.db, kit.home, c.req.query("number") ?? "");
      if (w === null) return c.json({ ok: false, problem: "no such post" }, 404);
      const editor = w.editorId === null ? null : await personForElsewhere(kit.db, w.editorId);
      return c.json({ ok: true, title: w.title, html: w.html, editor });
    });
    // When the old site last reported, for a quick look.
    router.get("/old-site", async (c) =>
      c.json({
        group: `@${OLD_GROUP}@${new URL(kit.home).host}`,
        lastReport: await stateOf(kit.db, "last-report"),
      }),
    );
  },
};
