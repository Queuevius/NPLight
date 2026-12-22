// Room 2: Posts. Subjects hold problems, problems hold ideas, and any post can carry layers
// (discussions, expert notes, lived experience). Quick shares stand alone. Like a wiki,
// signed-in people can edit any public post; every saved state is kept by the versions room.
// Subjects can be private (only chosen people see them) or curated (only chosen people edit).
import type { Context } from "hono";
import type { Child } from "hono/jsx";
import type { Kit, Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { actorOf, allowed, levelOf, type Actor } from "../../core/permissions/offers.ts";
import { isId, makeRef, newId, oldSiteId } from "../../core/ids/offers.ts";
import { mapWords, textOf, toPostHtml, topPieces } from "../../core/post-text/offers.ts";
import { MAPS, OLD_SITE } from "../../core/adapters/offers.ts";
import { MAX_POST_TEXT } from "../../core/door-in/offers.ts";
import {
  BlockedWord,
  Button,
  Field,
  Hidden,
  Icon,
  Letter,
  NoPicture,
  STAMP,
  SendBox,
} from "../../theme/offers.tsx";
import { shortId, type PostItem, type ReplyNews } from "../../core/federation/offers.ts";
import { farPostTools } from "../fediverse/offers.tsx";
import {
  ShareOutBox,
  lastPicks,
  markNight,
  nightPictureKey,
  SharedOutLine,
  waitingForNight,
  pickedPlatforms,
  shareOut,
  sharedOutOf,
} from "./share-out.tsx";
import type { Place } from "../../core/adapters/offers.ts";
import {
  fediverseName,
  personFromAfar,
  needsCheck,
  nameOf,
  peopleMatching,
  personNamed,
  PersonPicture,
  screen,
} from "../accounts/offers.tsx";
import { blockedIds, profileSidebar } from "../messages/offers.tsx";
import {
  PreviousEditions,
  myDeleteAsks,
  forgetVersions,
  recentEdits,
  saveVersion,
  versionById,
  versionsOf,
} from "../versions/offers.tsx";
import {
  RatingModal,
  ReportShare,
  averagesOf,
  itemFlagCounts,
  likedBy,
  myItemFlags,
  pointsOf,
  recentShares,
  scoreCounts,
  sharedBy,
  sharesOf,
  summaryOf,
  VYYBE_GROUPS,
  vyybeMark,
  vyybeMeter,
  vyybeTotals,
  type Summary,
} from "../reactions/offers.tsx";
import { TrackButton, trackChoices } from "../notifications/offers.tsx";
import {
  actingGroup,
  aidHolds,
  closedGroups,
  groupNames,
  groupsOf,
  runsGroup,
  speakingGroup,
} from "../groups/offers.tsx";
import {
  KINDS,
  SectionPanel,
  SectionTitle,
  Thread,
  AddForm,
  blockedAt,
  recentEntries,
  sectionsOf,
  type Entry,
} from "../sections/offers.tsx";
import { mountJolty } from "./jolty.tsx";
import { TOKEN_KINDS, TOKEN_NAMES, newToken, tokensOf, type Token } from "../tokens/offers.tsx";
import { TASK_POST_TYPES, postTasksSection } from "../task-cards/offers.tsx";

export const MAX_TITLE = 200;

// Bodies longer than this many letters show the rest under See more.
export const MAX_BODY_SHOWN = 2000;

// Comments shown at a time; Load more shows this many more.
const COMMENT_PAGE = 5;

// Posts on one Have or Want page, as on the old site.
const HAVE_PAGE = 10;

// A list address a form may send people back to: a Have, Want, Wall or Feed page.
function listBack(back: string): string | null {
  return /^\/posts\/(have|want|wall|feed)(\?[a-zA-Z0-9=&_.%+-]*)?$/.test(back) ? back : null;
}

// A day as the old post list writes it: 06-12-2026.
function dayMonthYear(at: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(at.getDate())}-${two(at.getMonth() + 1)}-${at.getFullYear()}`;
}

// Pictures: at most this many per post, each at most this big, JPEG or PNG only.
export const MAX_PICTURES = 20;
export const MAX_PICTURE_BYTES = 5 * 1024 * 1024;

// The kinds of post, and which kind each must sit under (null means it stands alone).
// Have and Want posts stand alone too: things a person has to offer or is looking for. So do
// Social media posts, the ones on a person's Wall, and Geomaxing posts, each about a place on
// the map.
export const TYPES = [
  "subject",
  "problem",
  "idea",
  "quick",
  "layer",
  "have",
  "want",
  "social",
  "geomaxing",
] as const;
export type PostType = (typeof TYPES)[number];
const NEEDS: Record<PostType, PostType | "any" | null> = {
  subject: null,
  problem: "subject",
  idea: "problem",
  quick: null,
  layer: "any",
  have: null,
  want: null,
  social: null,
  geomaxing: null,
};
// Posts people write for themselves, not the wiki: each gets the Tokens row. Wiki posts
// (Subjects, Problems, Ideas) have the rating and the layers. Every post has the Vyybe Meter
// (LNP54b; Tony: "vyybe meters should appear on wiki posts and time bank too").
export const USER_TYPES: readonly PostType[] = ["quick", "have", "want", "social", "geomaxing"];

// What other servers (Mastodon and friends) gave a post made here: likes, with how many of each
// emoji the ones that send one gave, and boosts. Nothing when there are none.
async function fediverseCounts(kit: Kit, post: Post): Promise<Child> {
  if (post.home !== kit.home) return null;
  const id = `${kit.home}/posts/${post.number}`;
  const got = (await kit.fediverse.reactionsOn([id])).get(id);
  if (got === undefined || got.likes + got.boosts === 0) return null;
  const star = String.fromCodePoint(9733);
  const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
  return (
    <p class="fedi-reactions" title="Likes and boosts from Mastodon and other Fediverse sites">
      <span>From the Fediverse:</span>
      {got.likes === 0 ? null : (
        <span>
          {star} {plural(got.likes, "like")}
        </span>
      )}
      {Object.entries(got.emoji).map(([e, n]) => (
        <span>
          {e} {String(n)}
        </span>
      ))}
      {got.boosts === 0 ? null : <span>{plural(got.boosts, "boost")}</span>}
    </p>
  );
}

// A reply from another server, kept as a comment on the post it answers. Its writer is a
// stand-in person here named by their fediverse address (no sign-in: their account lives on
// their own server). It counts as new when it arrives, so the group mod aid reads it.
async function keepFediverseReply(kit: Kit, r: ReplyNews): Promise<void> {
  const post = (
    await kit.db.sql<
      { id: string; number: string; title: string; owner_id: string; group_id: string | null }[]
    >`
      select id, number, title, owner_id, group_id from posts_posts
      where number = ${r.post} and deleted_at is null and purged_at is null`
  )[0];
  if (post === undefined) return;
  const id = shortId(`fediverse-reply:${r.object}`);
  const words = textOf(r.html).trim();
  const pictures = [...r.html.matchAll(/<img src="([^"]+)"/g)].map((m) => `Picture: ${m[1] ?? ""}`);
  const body = [words, ...pictures]
    .filter((w) => w !== "")
    .join("\n\n")
    .slice(0, 20000);
  const was = await kit.db.sql<{ id: string }[]>`select id from posts_comments where id = ${id}`;
  if (was.length > 0) {
    await kit.db.sql`
      update posts_comments set body = ${body}, edited_at = now()
      where id = ${id} and body <> ${body}`;
    return;
  }
  const checked = await kit.doorIn.takeIn(body, "federation");
  if (!checked.ok) return;
  const personId = await personFromAfar(kit.db, {
    uuid: "",
    id: shortId(`fediverse-person:${r.actor}`),
    name: `@${r.handle}`,
  });
  // A reply to a reply sits under that reply's top comment, as only top comments take replies.
  let parentId: string | null = null;
  let parentGroup: string | null = null;
  let parentWriter: string | null = null;
  if (r.parent !== null) {
    const above = (
      await kit.db.sql<
        { id: string; parent_id: string | null; group_id: string | null; person_id: string }[]
      >`
        select id, parent_id, group_id, person_id from posts_comments
        where id = ${shortId(`fediverse-reply:${r.parent}`)} and post_id = ${post.id}`
    )[0];
    if (above !== undefined) {
      parentId = above.parent_id ?? above.id;
      parentGroup = above.group_id;
      parentWriter = above.person_id;
    }
  }
  const writer: Actor = { personId, level: "person", throughAssistant: false };
  const holder =
    kit.ai === null ? null : await aidHolds(kit.db, [post.group_id, parentGroup], writer);
  await kit.db.sql`
    insert into posts_comments (id, post_id, person_id, body, parent_id, aid, aid_group)
    values (${id}, ${post.id}, ${personId}, ${checked.text}, ${parentId},
      ${holder === null ? "" : "held"}, ${holder})
    on conflict (id) do nothing`;
  const to = [post.owner_id, ...(parentWriter === null || holder !== null ? [] : [parentWriter])];
  const says = `@${r.handle} replied from the Fediverse on ${post.title}`;
  for (const person of [...new Set(to)].filter((p) => p !== personId)) {
    await kit.events.emit("posts.notice", { personId, throughAssistant: false }, null, {
      to: person,
      says,
      link: `/posts/${post.number}#comments`,
    });
  }
}

// The Vyybe Meter under a post. back is where a tap returns to; after goes at the
// end of the meter's row.
async function userPostBar(
  kit: Kit,
  post: Post,
  personId: string | null,
  back: string,
  after: Child = null,
) {
  return (
    <div class="user-post-bar">
      {await vyybeMeter(kit.db, "post", post.id, personId, back, after)}
    </div>
  );
}

const TYPE_NAMES: Record<PostType, string> = {
  subject: "Subject",
  problem: "Problem",
  idea: "Idea",
  quick: "Quick share",
  layer: "Layer",
  have: "Have",
  want: "Want",
  social: "Social Media",
  geomaxing: "Geomaxing",
};
export const LAYER_KINDS = ["discussion", "expert", "lived", "identity", "nvc"] as const;
const LAYER_NAMES: Record<string, string> = {
  discussion: "Discussion",
  expert: "Expert",
  lived: "Lived experience",
  identity: "Identity",
  nvc: "NVC",
};

// The languages a page can be translated to, as on the old site.
export const LANGUAGES: Record<string, string> = {
  es: "Spanish",
  fr: "French",
  de: "German",
  pt: "Portuguese",
  it: "Italian",
  nl: "Dutch",
  ru: "Russian",
  zh: "Chinese",
  ja: "Japanese",
  ko: "Korean",
  ar: "Arabic",
  hi: "Hindi",
  tr: "Turkish",
  pl: "Polish",
  sv: "Swedish",
  da: "Danish",
  fi: "Finnish",
  nb: "Norwegian",
  uk: "Ukrainian",
  cs: "Czech",
  el: "Greek",
  he: "Hebrew",
  th: "Thai",
  vi: "Vietnamese",
  id: "Indonesian",
  ur: "Urdu",
};

// A layer kind is one of the kinds above, or a group's own layer: "group-" then its ID.
function isLayerKind(kind: string): boolean {
  return (LAYER_KINDS as readonly string[]).includes(kind) || /^group-[0-9a-z]{26}$/.test(kind);
}

export type Post = {
  id: string;
  // The number in the post's address (48, or l12 for a post this copy made on its own).
  number: string;
  home: string;
  ownerId: string;
  type: PostType;
  parentId: string | null;
  layerKind: string | null;
  title: string;
  body: string;
  createdAt: Date;
  updatedAt: Date;
  private: boolean;
  curated: boolean;
  groupId: string | null;
  switchedOff: boolean;
  editingOff: boolean;
  layersOff: boolean;
  // Where a Geomaxing post is on the map, or null.
  lat: number | null;
  long: number | null;
};

type Row = {
  id: string;
  number: string | null;
  home: string;
  owner_id: string;
  post_type: string;
  parent_id: string | null;
  layer_kind: string | null;
  title: string;
  body: string;
  created_at: Date;
  updated_at: Date;
  private: boolean;
  curated: boolean;
  group_id: string | null;
  switched_off: boolean;
  editing_off: boolean;
  layers_off: boolean;
  lat?: number | null;
  long?: number | null;
};

function asType(value: string): PostType {
  return (TYPES as readonly string[]).includes(value) ? (value as PostType) : "quick";
}

function fromRow(row: Row): Post {
  return {
    id: row.id,
    number: row.number ?? row.id,
    home: row.home,
    ownerId: row.owner_id,
    type: asType(row.post_type),
    parentId: row.parent_id,
    layerKind: row.layer_kind,
    title: row.title,
    body: row.body,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    private: row.private,
    curated: row.curated,
    groupId: row.group_id,
    switchedOff: row.switched_off,
    editingOff: row.editing_off,
    layersOff: row.layers_off,
    lat: row.lat ?? null,
    long: row.long ?? null,
  };
}

// Who is looking at a list: their ID ("" for nobody) and whether they are an admin.
// closed: the private groups they aren't in (LNP54c), asked for each time so it is never stale.
type Viewer = { me: string; admin: boolean; closed: string[] };

async function viewerOf(db: Database, actor: Actor): Promise<Viewer> {
  const admin =
    actor.personId !== null && (actor.level === "admin" || actor.level === "master_admin");
  return {
    me: actor.personId ?? "",
    admin,
    closed: admin ? [] : await closedGroups(db, actor.personId),
  };
}
// Someone who isn't signed in: what everyone may see.
async function anyViewer(db: Database): Promise<Viewer> {
  return { me: "", admin: false, closed: await closedGroups(db, null) };
}

// Leaves out posts that are private to other people, or in a private group the viewer isn't in:
// the post itself, the post it sits under, or the one above that. Admins see everything.
function seeable(db: Database, v: Viewer) {
  if (v.admin) return db.sql`true`;
  return db.sql`not exists (
    select 1 from posts_posts m
    where (m.group_id = any(${v.closed}) or (m.private and m.owner_id <> ${v.me}
      and not exists (select 1 from posts_people pp
        where pp.post_id = m.id and pp.person_id = ${v.me})))
      and (m.id = p.id or m.id = p.parent_id
        or m.id = (select g.parent_id from posts_posts g where g.id = p.parent_id))
  )`;
}

// A post number: digits shared by the network, or a copy's mark and digits (l12).
const NUMBER = /^[a-z]{0,4}[0-9]{1,15}$/;

// One post by its number or its long ID, or null. Deleted posts are hidden. Does not check
// who may see it.
export async function postById(db: Database, id: string): Promise<Post | null> {
  const byId = isId(id);
  if (!byId && !NUMBER.test(id)) return null;
  const rows = byId
    ? await db.sql<Row[]>`select * from posts_posts where id = ${id} and deleted_at is null`
    : await db.sql<Row[]>`select * from posts_posts where number = ${id} and deleted_at is null`;
  const row = rows[0];
  return row === undefined ? null : fromRow(row);
}

// The address of a post from its long ID: its number when it has one.
export async function postAddress(db: Database, id: string): Promise<string> {
  const rows = await db.sql<{ number: string | null }[]>`
    select number from posts_posts where id = ${id}
  `;
  return `/posts/${rows[0]?.number ?? id}`;
}

// The long ID of a post given its number or its long ID, or null.
export async function postIdFor(db: Database, idOrNumber: string): Promise<string | null> {
  return (await postById(db, idOrNumber))?.id ?? null;
}

// True when this person may see this post.
async function canSee(db: Database, actor: Actor, id: string): Promise<boolean> {
  const rows = await db.sql<{ id: string }[]>`
    select p.id from posts_posts p where p.id = ${id} and ${seeable(db, await viewerOf(db, actor))}
  `;
  return rows.length > 0;
}

// A post this person may see, or null. For activity (writing, rating, replying), a post
// the admins switched off counts as closed too.
export async function openPost(
  db: Database,
  actor: Actor,
  id: string,
  forActivity: boolean,
): Promise<Post | null> {
  const post = await postById(db, id);
  if (post === null || !(await canSee(db, actor, post.id))) return null;
  if (forActivity && post.switchedOff) return null;
  return post;
}

// Posts for the Admin Area, newest first, whose titles hold the words (all when empty).
export async function postsForAdmin(db: Database, words: string): Promise<Post[]> {
  const like = `%${words.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
  const rows = await db.sql<Row[]>`
    select * from posts_posts where deleted_at is null and title ilike ${like}
    order by updated_at desc limit 200
  `;
  return rows.map(fromRow);
}

// Whether a person may see a post, by their ID (LNP54b): for what is sent to them later, such
// as a notice about a post they track that has since been made private.
export async function personMaySee(db: Database, personId: string, id: string): Promise<boolean> {
  const level = await levelOf(db, personId);
  return canSee(db, { personId, level, throughAssistant: false }, id);
}

// Whether everyone may see a post, signed in or not (LNP54c): the AI check reads only those.
export async function anyoneMaySee(db: Database, id: string): Promise<boolean> {
  return canSee(db, { personId: null, level: "visitor", throughAssistant: false }, id);
}

// A group was made private or public, or is about to go (LNP54c). Its posts count as changed,
// so other servers and the old site hear they are gone (or back). Posts of a private group that
// goes become private to their writers, never public.
export async function groupPostsChanged(
  db: Database,
  groupIds: string[],
  goingPrivate: boolean,
): Promise<void> {
  if (groupIds.length === 0) return;
  if (goingPrivate)
    await db.sql`update posts_posts set private = true where group_id in ${db.sql(groupIds)}`;
  await db.sql`
    update posts_posts set updated_at = now()
    where group_id in ${db.sql(groupIds)}
      or parent_id in (select a.id from posts_posts a where a.group_id in ${db.sql(groupIds)})
      or parent_id in (select b.id from posts_posts b where b.parent_id in
        (select a.id from posts_posts a where a.group_id in ${db.sql(groupIds)}))`;
}

// The posts made for a group that this person may see, oldest first, as the old group page's
// Posts list shows them.
export async function postsOfGroup(db: Database, actor: Actor, groupId: string): Promise<Post[]> {
  const rows = await db.sql<Row[]>`
    select p.* from posts_posts p
    where p.group_id = ${groupId} and p.deleted_at is null and ${seeable(db, await viewerOf(db, actor))}
    order by p.created_at, p.id limit 1000
  `;
  return rows.map(fromRow);
}

// Sets a post's admin switches: turned off, editing off, adding layers off.
export async function setSwitches(
  db: Database,
  id: string,
  to: { off: boolean; editing: boolean; layers: boolean },
): Promise<void> {
  await db.sql`
    update posts_posts
    set switched_off = ${to.off}, editing_off = ${to.editing}, layers_off = ${to.layers}
    where id = ${id}
  `;
}

// The posts directly under a post, of one type.
async function childrenOf(db: Database, v: Viewer, id: string, type: PostType): Promise<Post[]> {
  const rows = await db.sql<Row[]>`
    select * from posts_posts p
    where parent_id = ${id} and post_type = ${type} and deleted_at is null and ${seeable(db, v)}
    order by created_at
  `;
  return rows.map(fromRow);
}

// A tag is # then letters, numbers or _, such as #PDX. Tags are kept lowercase.
const TAG = /#([\p{L}\p{N}_]{1,50})/gu;

export function tagsIn(text: string): string[] {
  const found = new Set<string>();
  for (const m of text.matchAll(TAG)) found.add((m[1] ?? "").toLowerCase());
  return [...found];
}

// Tags typed in the form's Tags box, separated by commas, as on the old site.
async function saveTags(db: Database, id: string, typed: string): Promise<void> {
  await db.sql`delete from posts_tags where post_id = ${id}`;
  for (const tag of resourceTagsIn(typed)) {
    await db.sql`insert into posts_tags (post_id, tag) values (${id}, ${tag}) on conflict do nothing`;
  }
}

async function saveResourceTags(db: Database, id: string, typed: string): Promise<void> {
  await db.sql`delete from posts_resource_tags where post_id = ${id}`;
  for (const tag of resourceTagsIn(typed)) {
    await db.sql`
      insert into posts_resource_tags (post_id, tag) values (${id}, ${tag}) on conflict do nothing
    `;
  }
}

// The Subjects and Problems anyone may see, for the new post form's pickers.
async function wikiChoices(db: Database): Promise<{
  subjects: { id: string; title: string }[];
  problems: { id: string; title: string }[];
}> {
  const rows = await db.sql<{ id: string; title: string; post_type: string }[]>`
    select id, title, post_type from posts_posts p
    where post_type in ('subject', 'problem') and deleted_at is null
      and group_id is null and not switched_off and ${seeable(db, await anyViewer(db))}
    order by lower(title) limit 2000
  `;
  return {
    subjects: rows
      .filter((r) => r.post_type === "subject")
      .map((r) => ({ id: r.id, title: r.title })),
    problems: rows
      .filter((r) => r.post_type === "problem")
      .map((r) => ({ id: r.id, title: r.title })),
  };
}

async function tagsOf(db: Database, id: string): Promise<string[]> {
  const rows = await db.sql<{ tag: string }[]>`
    select tag from posts_tags where post_id = ${id} order by tag
  `;
  return rows.map((r) => r.tag);
}

async function resourceTagsOf(db: Database, id: string): Promise<string[]> {
  const rows = await db.sql<{ tag: string }[]>`
    select tag from posts_resource_tags where post_id = ${id} order by tag
  `;
  return rows.map((r) => r.tag);
}

// Resource tags typed as words separated by commas, with or without #.
function resourceTagsIn(text: string): string[] {
  const out = new Set<string>();
  for (const part of text.split(",")) {
    const t = part.trim().replace(/^#/, "").toLowerCase().replace(/\s+/g, "_");
    if (/^[\p{L}\p{N}_]{1,50}$/u.test(t)) out.add(t);
  }
  return [...out].slice(0, 50);
}

// The posts carrying a tag or resource tag, whatever its capitals, as on the old tag page.
async function postsTagged(db: Database, v: Viewer, tag: string, limit = 1000): Promise<Post[]> {
  const rows = await db.sql<Row[]>`
    select p.* from posts_posts p
    where p.id in (
      select post_id from posts_tags where lower(tag) = ${tag.toLowerCase()}
      union select post_id from posts_resource_tags where lower(tag) = ${tag.toLowerCase()}
    ) and p.deleted_at is null and ${seeable(db, v)}
    order by p.updated_at desc limit ${limit}
  `;
  return rows.map(fromRow);
}

// The newest posts carrying a resource tag.
async function postsWithResource(db: Database, v: Viewer, tag: string): Promise<Post[]> {
  const rows = await db.sql<Row[]>`
    select p.* from posts_posts p join posts_resource_tags t on t.post_id = p.id
    where lower(t.tag) = ${tag.toLowerCase()} and p.deleted_at is null and ${seeable(db, v)}
    order by p.updated_at desc limit 1000
  `;
  return rows.map(fromRow);
}

// Posts by their IDs, in the order given, leaving out ones this viewer may not see.
async function postsByIds(db: Database, v: Viewer, ids: string[]): Promise<Post[]> {
  if (ids.length === 0) return [];
  const rows = await db.sql<Row[]>`
    select * from posts_posts p where id in ${db.sql(ids)} and deleted_at is null
      and ${seeable(db, v)}
  `;
  const byId = new Map(rows.map((r) => [r.id, fromRow(r)]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

// The people the owner chose for a post, by role.
async function peopleOf(db: Database, postId: string): Promise<{ see: string[]; edit: string[] }> {
  const rows = await db.sql<{ person_id: string; role: string }[]>`
    select person_id, role from posts_people where post_id = ${postId}
  `;
  return {
    see: rows.filter((r) => r.role === "see").map((r) => r.person_id),
    edit: rows.filter((r) => r.role === "edit").map((r) => r.person_id),
  };
}

// Names typed with commas, turned into people. Names nobody goes by are given back.
async function peopleNamed(
  db: Database,
  text: string,
): Promise<{ ids: string[]; unknown: string[] }> {
  const ids: string[] = [];
  const unknown: string[] = [];
  for (const raw of text.split(",")) {
    const name = raw.trim().replace(/^@/, "");
    if (name === "") continue;
    const p = (await personNamed(db, name)) ?? (await personNamed(db, name.toLowerCase()));
    if (p === null) unknown.push(name);
    else if (!ids.includes(p.personId)) ids.push(p.personId);
  }
  return { ids, unknown };
}

async function setPeople(db: Database, postId: string, role: string, ids: string[]) {
  await db.sql`delete from posts_people where post_id = ${postId} and role = ${role}`;
  for (const id of ids) {
    await db.sql`
      insert into posts_people (post_id, person_id, role) values (${postId}, ${id}, ${role})
      on conflict do nothing
    `;
  }
}

// What this person may do to a post's words.
// What people call another Needpedia instance: the old site by its name, any other by its
// address (LNP52).
function homeName(home: string): string {
  return home === OLD_SITE ? "Needpedia Original" : new URL(home).host;
}

function editRight(actor: Actor, post: Post, editors: string[]): boolean {
  if (post.editingOff) return allowed(actor, "posts.admin-edit");
  if (post.type === "have" || post.type === "want" || post.type === "social")
    return allowed(actor, "posts.edit-own", { ownerId: post.ownerId, members: [] });
  if (post.curated)
    return allowed(actor, "posts.edit-curated", { ownerId: post.ownerId, members: editors });
  if (post.private) return allowed(actor, "posts.edit-own", { ownerId: post.ownerId, members: [] });
  return allowed(actor, "posts.edit-public", { ownerId: post.ownerId, members: [] });
}

function text(form: Record<string, unknown>, key: string): string {
  const v = form[key];
  return typeof v === "string" ? v : "";
}

function kindLabel(post: Post): string {
  if (post.type === "layer") {
    if ((post.layerKind ?? "").startsWith("group-")) return "Group layer";
    if (post.layerKind === null) return "Layer";
    return `${LAYER_NAMES[post.layerKind] ?? "Discussion"} layer`;
  }
  return TYPE_NAMES[post.type] + (post.private ? " (private)" : "");
}

// Where a token sits in a post's text: [[token:]] then its ID. Pressing N, ? or D while editing
// first puts [[note]], [[question]] or [[debate]] at the cursor; saving turns those into tokens.
const TOKEN_SPOT = /\[\[token:([0-9a-z]{26})\]\]/g;
const NEW_TOKEN = /\[\[(note|question|debate)\]\]/g;

const LETTERS: Record<string, string> = { note: "N", question: "?", debate: "D" };

// Post text as shown on a page: tokens become their icons and #tags become links. The text
// was cleaned when it was saved, so only its words are changed here, never its tags.
function shownHtml(html: string, tokens?: Token[] | undefined): string {
  const byId = new Map((tokens ?? []).map((t) => [t.id, t]));
  return mapWords(html, (words, inLink) => {
    let s = words
      .replace(TOKEN_SPOT, (_m, id: string) => {
        const t = byId.get(id);
        if (t === undefined) return "";
        const letter = `<span class="letter">${LETTERS[t.kind] ?? "N"}</span>`;
        if (inLink) return letter;
        const name = `${TOKEN_NAMES[t.kind]} Token`;
        return `<a class="token-icon" href="/tokens/${t.id}" title="${name}">${letter}</a>`;
      })
      .replace(NEW_TOKEN, "");
    if (!inLink)
      s = s.replace(TAG, (_m, tag: string) => {
        const href = `/posts?tag=${encodeURIComponent(tag.toLowerCase())}`;
        return `<a class="tag" href="${href}">#${tag}</a>`;
      });
    return s;
  });
}

// The words of post text with no tags or token marks, for search, previews and the like.
export function withoutTokens(html: string): string {
  return textOf(html).replace(TOKEN_SPOT, "").replace(NEW_TOKEN, "");
}

// Post text on a page.
export function PostText(props: { html: string; tokens?: Token[] | undefined }) {
  return (
    <div
      class="post-text"
      dangerouslySetInnerHTML={{ __html: shownHtml(props.html, props.tokens) }}
    />
  );
}

// Post text that folds after about MAX_BODY_SHOWN letters, at the end of a paragraph or list.
function Body(props: { body: string; tokens?: Token[] | undefined }) {
  const pieces = topPieces(props.body);
  let letters = 0;
  let cut = pieces.length;
  for (const [i, piece] of pieces.entries()) {
    letters += textOf(piece).length;
    if (letters > MAX_BODY_SHOWN && i > 0) {
      cut = i;
      break;
    }
  }
  if (cut === pieces.length) return <PostText html={props.body} tokens={props.tokens} />;
  return (
    <>
      <PostText html={pieces.slice(0, cut).join("")} tokens={props.tokens} />
      <details class="more">
        <summary>See more</summary>
        <PostText html={pieces.slice(cut).join("")} tokens={props.tokens} />
      </details>
    </>
  );
}

async function namesFor(db: Database, ids: string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  for (const id of new Set(ids)) {
    const name = await nameOf(db, id);
    if (name !== null) names.set(id, name);
  }
  return names;
}

// How many posts of each level the map shows before saying how many more there are.
const MAP_LIMIT = 8;

type MapView = {
  subject: Post | null;
  problems: Post[];
  moreProblems: number;
  problem: Post | null;
  ideas: Post[];
  moreIdeas: number;
};

// The part of the Subject, Problem and Idea tree around a post.
async function mapAround(
  db: Database,
  v: Viewer,
  post: Post,
  trail: Post[],
): Promise<MapView | null> {
  const chain = [...trail, post];
  const subject = chain.find((p) => p.type === "subject") ?? null;
  const problem = chain.find((p) => p.type === "problem") ?? null;
  if (subject === null && problem === null) return null;
  const allProblems = subject === null ? [] : await childrenOf(db, v, subject.id, "problem");
  const shownProblems = allProblems.slice(0, MAP_LIMIT);
  if (problem !== null && !shownProblems.some((p) => p.id === problem.id)) {
    shownProblems.push(problem);
  }
  let ideas = problem === null ? [] : await childrenOf(db, v, problem.id, "idea");
  const scores = await averagesOf(
    db,
    ideas.map((p) => p.id),
  );
  ideas = [...ideas].sort((a, b) => (scores.get(b.id) ?? -1) - (scores.get(a.id) ?? -1));
  const idea = chain.find((p) => p.type === "idea") ?? null;
  const shownIdeas = ideas.slice(0, MAP_LIMIT);
  if (idea !== null && !shownIdeas.some((p) => p.id === idea.id)) shownIdeas.push(idea);
  return {
    subject,
    problems: shownProblems,
    moreProblems: Math.max(0, allProblems.length - shownProblems.length),
    problem,
    ideas: shownIdeas,
    moreIdeas: Math.max(0, ideas.length - shownIdeas.length),
  };
}

function MapLink(props: { post: Post; here: string }) {
  return props.post.id === props.here ? (
    <span class="chosen">{props.post.title}</span>
  ) : (
    <a href={`/posts/${props.post.number}`}>{props.post.title}</a>
  );
}

// The chain map: the subject, its problems, and the ideas under the problem on the chain.
function ChainMap(props: { view: MapView; here: string }) {
  const v = props.view;
  const ideas = (
    <ul>
      {v.ideas.map((i) => (
        <li>
          <span class="kind">Idea</span> <MapLink post={i} here={props.here} />
        </li>
      ))}
      {v.moreIdeas > 0 ? <li class="meta">and {v.moreIdeas} more ideas</li> : null}
    </ul>
  );
  const problems = (
    <ul>
      {v.problems.map((p) => (
        <li>
          <span class="kind">Problem</span> <MapLink post={p} here={props.here} />
          {v.problem !== null && p.id === v.problem.id ? ideas : null}
        </li>
      ))}
      {v.moreProblems > 0 ? <li class="meta">and {v.moreProblems} more problems</li> : null}
    </ul>
  );
  return (
    <nav class="map" aria-label="Where this post sits">
      {v.subject === null ? (
        problems
      ) : (
        <ul>
          <li>
            <span class="kind">Subject</span> <MapLink post={v.subject} here={props.here} />
            {problems}
          </li>
        </ul>
      )}
    </nav>
  );
}

// Old-site titles: each word starts with a capital letter.
// Text cut to at most this many letters with ... at the end, as the old site's truncate.
function cut(text: string, most: number): string {
  return text.length <= most ? text : `${text.slice(0, most - 3)}...`;
}

function titleize(text: string): string {
  return text.replace(
    /(^|\s)(\p{Ll})/gu,
    (_m, space: string, letter: string) => space + letter.toUpperCase(),
  );
}

// The Layers drop-down, as on the old site: back to the main post (when on a layer), Add Layer,
// then each layer by its title.
function LayerMenu(props: {
  main: Post;
  onLayer: boolean;
  layers: { number: string; title: string }[];
}) {
  if (props.main.layersOff) {
    return (
      <span class="button button-plain small disabled" title="Adding Layers disabled by Admins">
        Layers
      </span>
    );
  }
  return (
    <details class="drop">
      <summary class="button button-plain small">
        Layers <span class="caret">&#9660;</span>
      </summary>
      <div class="drop-menu end">
        {props.onLayer ? (
          <a class={`kind-${props.main.type}`} href={`/posts/${props.main.number}`}>
            Public / Main Layer
          </a>
        ) : null}
        <a href={`/posts/new?type=layer&parent=${props.main.number}`}>Add Layer</a>
        {props.layers.map((l) => (
          <a href={`/posts/${l.number}`}>{l.title}</a>
        ))}
      </div>
    </details>
  );
}

// The kinds a new post can be, as in the old site's "This post is about:" list.
const NEW_CHOICES: { value: PostType; label: string }[] = [
  { value: "subject", label: "Subject" },
  { value: "problem", label: "Problem" },
  { value: "idea", label: "Idea" },
  { value: "quick", label: "Quick Share" },
  { value: "geomaxing", label: "Geomaxing" },
];

type FormValues = {
  title: string;
  body: string;
  tags?: string | undefined;
  resourceTags?: string | undefined;
  subjectId?: string | undefined;
  problemId?: string | undefined;
  isPrivate?: boolean | undefined;
  isCurated?: boolean | undefined;
  seeNames?: string | undefined;
  editNames?: string | undefined;
  // A Social media post put on someone else's Wall: that person's ID.
  wallOf?: string | undefined;
  // A new Geomaxing post: the place picked on the map, as typed numbers ("" for none yet).
  lat?: string | undefined;
  long?: string | undefined;
  // Social media platforms ticked under Also post to (LNP47).
  alsoTo?: string[] | undefined;
};

// Post text made ready for the editor: each token shows as its round letter.
function editorHtml(html: string, tokens: Token[]): string {
  const byId = new Map(tokens.map((t) => [t.id, t]));
  return mapWords(html, (words) =>
    words
      .replace(TOKEN_SPOT, (_m, id: string) => {
        const t = byId.get(id);
        const letter = LETTERS[t?.kind ?? "note"] ?? "N";
        return `<span class="letter" contenteditable="false" data-token="${id}">${letter}</span>`;
      })
      .replace(NEW_TOKEN, (_m, kind: string) => {
        const letter = LETTERS[kind] ?? "N";
        return `<span class="letter" contenteditable="false" data-new="${kind}">${letter}</span>`;
      }),
  );
}

// One row of the old form: a label on the left (two of twelve parts), the box beside it (six).
function FormRow(props: { label: string; show?: string; id?: string; children?: unknown }) {
  return (
    <div class="form-row" data-show={props.show} id={props.id}>
      <span class="form-row-label">{props.label}</span>
      <div class="form-row-box">{props.children}</div>
    </div>
  );
}

// The old site's tick box: a small box with a dark frame, its words beside it.
function FramedTick(props: { label: string; name: string; checked?: boolean | undefined }) {
  const id = "field-" + props.name;
  return (
    <div class="framed-tick">
      <span class="tick-frame">
        <input id={id} type="checkbox" name={props.name} value="yes" checked={props.checked} />
      </span>
      <label for={id}>{props.label}</label>
    </div>
  );
}

// The old site's picture for someone with no picture of their own: a grey square, a white head.
function Face() {
  return (
    <svg class="face" viewBox="0 0 400 400" role="presentation" aria-hidden="true">
      <rect class="face-back" width="400" height="400" />
      <ellipse class="face-front" cx="200" cy="540" rx="185" ry="240" />
      <circle class="face-back" cx="200" cy="172" r="128" />
      <circle class="face-front" cx="200" cy="172" r="116" />
    </svg>
  );
}

// Who can see or edit a post, as the old site's private_users_list: each person with their
// picture, then Add User with a search box. The names travel in one box, separated by commas.
function PeopleList(props: {
  heading: string;
  field: string;
  names: string;
  removable: boolean;
  show?: string | undefined;
  when?: string | undefined;
}) {
  const names = props.names
    .split(",")
    .map((n) => n.trim())
    .filter((n) => n !== "");
  return (
    <div class="people-box" data-show={props.show} data-when={props.when}>
      <h5>{props.heading}</h5>
      <div class="people-list">
        {names.map((n) => (
          <div class="people-person" data-name={n}>
            <Face />
            <div>
              <h6>{n}</h6>
              {props.removable ? (
                <button class="people-remove" type="button">
                  Remove
                </button>
              ) : null}
            </div>
          </div>
        ))}
      </div>
      <div class="people-add">
        <span class="people-add-label">Add User:</span>
        <input
          class="form-box people-names"
          type="text"
          name={props.field}
          value={names.join(", ")}
          placeholder="Search"
          aria-label={props.heading}
          data-people
        />
      </div>
    </div>
  );
}

// The old site's post form (posts/_form), for new posts and for editing.
function PostForm(props: {
  action: string;
  heading: string;
  values: FormValues;
  type?: PostType | undefined;
  parent?: Post | null | undefined;
  problem?: string | undefined;
  blocked?: string | undefined;
  owner?: boolean | undefined;
  me?: string | undefined;
  postId?: string | undefined;
  tokens?: Token[] | undefined;
  subjects?: { id: string; title: string }[] | undefined;
  problems?: { id: string; title: string }[] | undefined;
  pictures?: { id: string }[] | undefined;
  // Where the post may also go on social media (LNP47); none for most people.
  places?: Place[] | undefined;
}) {
  const parent = props.parent ?? null;
  const type = props.type ?? "subject";
  const v = props.values;
  const isNew = props.postId === undefined;
  const subjectBox = type === "subject" && (isNew || (props.owner ?? false));
  // Have and Want posts: no type picker, no private or curated ticks, no Resources (old form).
  const solo = type === "have" || type === "want";
  // Social media posts (from a Wall): no type picker or ticks, but Resources (old form).
  const pickType = isNew && type !== "layer" && !solo && type !== "social";
  // On a new post the writer starts in both lists, as on the old site.
  const withMe = (names: string | undefined) =>
    isNew && (names ?? "").trim() === "" ? (props.me ?? "") : (names ?? "");
  // Resources: on a new post only for Ideas and Quick Shares; when editing, every kind but Problems.
  const resources =
    !solo &&
    (isNew
      ? pickType || type === "idea" || type === "quick" || type === "social"
      : type !== "problem" && type !== "geomaxing");
  const option = (p: { id: string; title: string }, chosen: string | undefined) => (
    <option value={p.id} selected={p.id === chosen}>
      {p.title}
    </option>
  );
  return (
    <div class="post-form-card">
      <h1 class="center">{props.heading}</h1>
      {props.blocked === undefined ? null : <BlockedWord word={props.blocked} feedback="/survey" />}
      {props.problem === undefined ? null : <p class="notice">{props.problem}</p>}
      <form class="post-form" method="post" action={props.action} enctype="multipart/form-data">
        {type === "layer" && parent !== null ? <Hidden name="parent" value={parent.id} /> : null}
        <input
          class="form-box"
          type="text"
          name="title"
          value={v.title}
          placeholder="Title"
          aria-label="Title"
          autofocus
        />
        {pickType ? (
          <>
            <FormRow label="This post is about:">
              <select class="form-box" name="type" aria-label="This post is about">
                {NEW_CHOICES.map((c) => (
                  <option value={c.value} selected={c.value === type}>
                    {c.label}
                  </option>
                ))}
              </select>
            </FormRow>
            <FormRow label="Problem:" show="idea">
              <select
                class="form-box"
                name="problem_id"
                aria-label="Problem"
                data-picker="Select Problem"
              >
                <option value="">Select Subject</option>
                {(props.problems ?? []).map((p) => option(p, v.problemId))}
              </select>
            </FormRow>
            <FormRow label="Subject:" show="problem idea">
              <select
                class="form-box"
                name="subject_id"
                aria-label="Subject"
                data-picker="Select Subject"
              >
                <option value="">Select Subject</option>
                {(props.subjects ?? []).map((p) => option(p, v.subjectId))}
              </select>
            </FormRow>
          </>
        ) : (
          <Hidden name="type" value={type} />
        )}
        {type === "social" && isNew && (v.wallOf ?? "") !== "" ? (
          <Hidden name="uuid" value={v.wallOf ?? ""} />
        ) : null}
        <textarea
          class="form-box post-text-box"
          name="body"
          rows={20}
          placeholder="Body"
          aria-label="Body"
          data-editor={isNew ? "short" : "full"}
          data-tokens="yes"
          data-post={props.postId}
        >
          {editorHtml(v.body, props.tokens ?? [])}
        </textarea>
        <div class={pickType ? "form-row-wrap form-row-gap" : "form-row-wrap"}>
          <div class="form-part-files">
            <input
              type="file"
              name="pictures"
              multiple
              accept="image/jpeg, image/png"
              aria-label="Pictures"
            />
          </div>
          {pickType ? (
            <>
              <div class="form-part-tick" data-show="subject problem idea">
                <FramedTick
                  label="Make this subject private?"
                  name="private"
                  checked={v.isPrivate}
                />
              </div>
              <div class="form-part-tick" data-show="subject problem idea">
                <FramedTick
                  label="Make this subject curated?"
                  name="curated"
                  checked={v.isCurated}
                />
              </div>
            </>
          ) : null}
        </div>
        {pickType ? (
          <div class="map-pick" data-show="geomaxing">
            <Hidden name="lat" value={v.lat ?? ""} />
            <Hidden name="long" value={v.long ?? ""} />
            <div
              class="map-box map-box-pick"
              data-map="pick"
              data-tiles={MAPS.tiles}
              data-credit={MAPS.credit}
            ></div>
          </div>
        ) : null}
        {(props.pictures ?? []).length === 0 ? null : (
          <div class="pictures">
            {(props.pictures ?? []).map((p, i) => (
              <div class="picture-edit">
                <button
                  class="picture-remove"
                  type="submit"
                  title="Remove Image"
                  formaction={`/posts/${props.postId}/picture/${p.id}/delete`}
                  formnovalidate
                  onclick="return confirm('Are you sure to remove this image?')"
                >
                  &times;
                </button>
                <img src={`/posts/picture/${p.id}`} alt={`Picture ${i + 1}`} loading="lazy" />
              </div>
            ))}
          </div>
        )}
        <input
          class="form-box"
          type="text"
          name="tags"
          value={v.tags ?? ""}
          placeholder="Tags (separated by commas)"
          aria-label="Tags"
        />
        {resources ? (
          <details class="resources-box" data-show={isNew ? "idea quick" : undefined}>
            <summary>
              <span class="res-caret">
                <Icon name="caret-right" />
              </span>{" "}
              Resources:
            </summary>
            <div class="resources-body">
              <input
                class="form-box"
                type="text"
                name="resource_tags"
                value={v.resourceTags ?? ""}
                placeholder="Resource Tags (separated by commas)"
                aria-label="Resource Tags"
              />
            </div>
          </details>
        ) : null}
        {subjectBox && (isNew || v.isPrivate === true) ? (
          <PeopleList
            heading="Who can see this post:"
            field="see"
            names={withMe(v.seeNames)}
            removable={!isNew}
            show={isNew ? "subject" : undefined}
            when={isNew ? "private" : undefined}
          />
        ) : null}
        {subjectBox && (isNew || v.isCurated === true) ? (
          <PeopleList
            heading="Who can edit this curated post:"
            field="editors"
            names={withMe(v.editNames)}
            removable={!isNew}
            show={isNew ? "subject" : undefined}
            when={isNew ? "curated" : undefined}
          />
        ) : null}
        {isNew && type !== "layer" ? (
          <ShareOutBox places={props.places ?? []} picked={v.alsoTo} />
        ) : null}
        <div class="form-buttons">
          <button class="button button-main" type="submit">
            {isNew ? "Create Post" : "Update Post"}
          </button>
          <a
            class="button-link"
            data-back
            href={
              isNew
                ? parent === null
                  ? "/posts"
                  : `/posts/${parent.number}`
                : `/posts/${props.postId}`
            }
          >
            Cancel
          </a>
          {!isNew && props.owner === true ? (
            <button
              class="trash-plain"
              type="submit"
              title="Delete this post"
              formaction={`/posts/${props.postId}/delete`}
              formnovalidate
              onclick="return confirm('All comments and other activity related to this post will be deleted')"
            >
              <Icon name="trash-alt" />
            </button>
          ) : null}
        </div>
      </form>
      <script src={`/browser/editor.js?v=${STAMP}`} defer></script>
      {pickType ? <MapScripts /> : null}
    </div>
  );
}

// The map library the old site loads (Leaflet 1.7.1, the same files and checks), then this
// copy's map code. Where they come from is kept with the other outside services.
export function MapScripts() {
  return (
    <>
      <link rel="stylesheet" href={MAPS.look} integrity={MAPS.lookCheck} crossorigin="" />
      <script src={MAPS.library} integrity={MAPS.libraryCheck} crossorigin="" defer></script>
      <script src={`/browser/map.js?v=${STAMP}`} defer></script>
    </>
  );
}

// A pin on a map: where it is, the post's title and words as the old map shows them (title cut
// to 20 letters, words to 40, "Body missing" when there are none), and the post's address.
type Pin = { lat: number; long: number; title: string; words: string; href: string; open: boolean };

function pinOf(post: Post, open: boolean): Pin | null {
  if (post.lat === null || post.long === null) return null;
  const words = textOf(post.body).replace(TOKEN_SPOT, "").replace(/\s+/g, " ").trim();
  return {
    lat: post.lat,
    long: post.long,
    title: cut(post.title, 20),
    words: words === "" ? "Body missing" : cut(words.replace(/["\\]/g, ""), 40),
    href: `/posts/${post.number}`,
    open,
  };
}

// The old site's map pages (posts/map and posts/geo_maxing_posts): a map 600 high with a pin for
// every Geomaxing post; pressing a pin shows its title and words, linked to the post. Centered
// on one post (its pin open) or on the whole world.
function MapPage(props: { pins: Pin[]; at?: { lat: number; long: number } }) {
  const at = props.at ?? { lat: 32.1656, long: -82.9001 };
  return (
    <>
      <div
        class="map-box map-box-all"
        data-map="view"
        data-tiles={MAPS.tiles}
        data-credit={MAPS.credit}
        data-lat={String(at.lat)}
        data-long={String(at.long)}
        data-zoom={props.at === undefined ? "1" : "5"}
        data-pins={JSON.stringify(props.pins)}
      ></div>
      <MapScripts />
    </>
  );
}

// A place picked on the map, or null when there is none or it is not on the map.
function placeOf(lat: string, long: string): { lat: number; long: number } | null {
  if (lat === "" || long === "") return null;
  const y = Number(lat);
  const x = Number(long);
  if (!Number.isFinite(y) || !Number.isFinite(x) || Math.abs(y) > 90 || Math.abs(x) > 540)
    return null;
  return { lat: y, long: x };
}

// Checks a title and body through the one door for incoming text.
async function checkText(
  kit: Kit,
  title: string,
  body: string,
): Promise<
  { ok: true; title: string; body: string } | { ok: false; problem: string; blocked?: string }
> {
  const t = await kit.doorIn.takeIn(title, "site");
  if (!t.ok) {
    if (t.why === "empty") return { ok: false, problem: "Please give the post a title." };
    if (t.why === "banned-word") return { ok: false, problem: "", blocked: t.word ?? "" };
    return { ok: false, problem: "That title is not allowed." };
  }
  if (t.text.length > MAX_TITLE)
    return { ok: false, problem: `Titles can be ${MAX_TITLE} letters at most.` };
  const html = toPostHtml(body);
  if (withoutTokens(html) === "" && !html.includes("<img") && !/\[\[/.test(html))
    return { ok: false, problem: "The post is empty." };
  const b = await kit.doorIn.takeIn(html, "site", MAX_POST_TEXT);
  if (!b.ok) {
    if (b.why === "empty") return { ok: false, problem: "The post is empty." };
    if (b.why === "too-long") return { ok: false, problem: "The post is too long." };
    if (b.why === "banned-word") return { ok: false, problem: "", blocked: b.word ?? "" };
    return { ok: false, problem: "Something in the post is not allowed." };
  }
  return { ok: true, title: t.text, body: b.text };
}

// The chain above a post, top first, such as Subject then Problem.
async function trailOf(db: Database, post: Post): Promise<Post[]> {
  const out: Post[] = [];
  let at = post.parentId;
  while (at !== null && out.length < 10) {
    const up = await postById(db, at);
    if (up === null) break;
    out.unshift(up);
    at = up.parentId;
  }
  return out;
}

function by(actor: Actor): { personId: string | null; throughAssistant: boolean } {
  return { personId: actor.personId, throughAssistant: false };
}

// The kind of picture file, read from its first bytes, or null when it is not JPEG or PNG.
function pictureType(bytes: Uint8Array): string | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47)
    return "image/png";
  return null;
}

async function picturesOf(db: Database, postId: string): Promise<{ id: string }[]> {
  return db.sql<{ id: string }[]>`
    select id from posts_pictures where post_id = ${postId} and not in_text order by at
  `;
}

// Pictures in a row; more than four become a strip to slide through. Pressing one makes it big.
function Pictures(props: { pictures: { id: string }[] }) {
  if (props.pictures.length === 0) return null;
  const many = props.pictures.length > 4;
  return (
    <>
      <div class={many ? "pictures pictures-slide" : "pictures"}>
        {props.pictures.map((p, i) => (
          <>
            <a class="picture" href={`#picture-${p.id}`}>
              <img src={`/posts/picture/${p.id}`} alt={`Picture ${i + 1}`} loading="lazy" />
            </a>
            <a class="lightbox" id={`picture-${p.id}`} href="#close" title="Press to close">
              <img src={`/posts/picture/${p.id}`} alt={`Picture ${i + 1}, large`} loading="lazy" />
            </a>
          </>
        ))}
      </div>
    </>
  );
}

type Translation = {
  lang: string;
  title: string;
  body: string;
  saved: boolean;
  askedBy: string;
  madeAt: Date;
};

async function translationOf(
  db: Database,
  postId: string,
  lang: string,
): Promise<Translation | null> {
  const rows = await db.sql<
    { lang: string; title: string; body: string; saved: boolean; asked_by: string; made_at: Date }[]
  >`
    select lang, title, body, saved, asked_by, made_at from posts_translations
    where post_id = ${postId} and lang = ${lang}
  `;
  const r = rows[0];
  return r === undefined
    ? null
    : {
        lang: r.lang,
        title: r.title,
        body: r.body,
        saved: r.saved,
        askedBy: r.asked_by,
        madeAt: r.made_at,
      };
}

async function savedLanguages(db: Database, postId: string): Promise<Set<string>> {
  const rows = await db.sql<{ lang: string }[]>`
    select lang from posts_translations where post_id = ${postId} and saved
  `;
  return new Set(rows.map((r) => r.lang));
}

// The Translate page to... picker. Languages with a saved translation load at once, free.
// The notice above a translated page, with its buttons, or the note that there is none yet.
function TranslatedNotice(props: {
  postId: string;
  updatedAt: Date;
  shown: Translation | null;
  me: string | null;
  lang: string;
  noAi: boolean;
}) {
  return (
    <>
      {props.shown === null ? null : (
        <div class="notice translated">
          <span>
            <strong>Page temporarily edited for you.</strong> Translated to{" "}
            {LANGUAGES[props.shown.lang]}. The original content is unchanged.
            {props.shown.madeAt < props.updatedAt
              ? " The post was changed after this translation was made."
              : ""}
          </span>
          <span class="row">
            {!props.shown.saved && props.shown.askedBy === props.me ? (
              <form
                method="post"
                action={`/posts/${props.postId}/translation/${props.shown.lang}/save`}
              >
                <Button label="Confirm & Save" />
              </form>
            ) : null}
            {props.me !== null ? (
              <form method="post" action={`/posts/${props.postId}/translate`}>
                <Hidden name="lang" value={props.shown.lang} />
                <Hidden name="again" value="yes" />
                <Button label="Retranslate" kind="plain" />
              </form>
            ) : null}
            <a class="button button-danger" href={`/posts/${props.postId}`}>
              Restore original
            </a>
          </span>
        </div>
      )}
      {props.lang !== "" && props.shown === null ? (
        <p class="notice">
          {props.noAi
            ? "Translation is not switched on for this copy of Needpedia yet."
            : `There is no saved ${LANGUAGES[props.lang] ?? ""} translation yet.`}
        </p>
      ) : null}
    </>
  );
}

function TranslatePicker(props: { postId: string; saved: Set<string>; current: string }) {
  return (
    <form class="translate-row" method="post" action={`/posts/${props.postId}/translate`}>
      <select name="lang" aria-label="Translate page to">
        <option value="" disabled selected={props.current === ""}>
          Translate page to...
        </option>
        {Object.entries(LANGUAGES).map(([code, name]) => (
          <option value={code} selected={code === props.current}>
            {props.saved.has(code) ? `${name} (saved)` : name}
          </option>
        ))}
      </select>
      <button class="button button-outline small" type="submit">
        <Icon name="language" /> Translate
      </button>
    </form>
  );
}

// Asks the AI service for a translation of a post, title on the first line.
async function translate(
  kit: Kit,
  post: Post,
  lang: string,
): Promise<{ title: string; body: string; cost: number } | null> {
  if (kit.ai === null) return null;
  const language = LANGUAGES[lang] ?? lang;
  const system =
    `Translate the user's text into ${language}. The text after the title is HTML: keep every ` +
    "tag, #tag and [[...]] mark exactly as it is and translate only the words. Reply with the " +
    "translated title on the first line, then a blank line, then the translated HTML. Write " +
    "nothing else.";
  try {
    const r = await kit.ai.reply({
      system,
      messages: [{ role: "user", text: `${post.title}\n\n${post.body}` }],
    });
    const lines = r.text.trim().split("\n");
    const title = (lines[0] ?? "").trim().slice(0, MAX_TITLE);
    const body = lines.slice(1).join("\n").trim();
    if (title === "") return null;
    return { title, body: body === "" ? post.body : toPostHtml(body), cost: r.cost };
  } catch {
    return null;
  }
}

type CommentRow = {
  id: string;
  person_id: string;
  body: string;
  at: Date;
  parent_id: string | null;
  group_id: string | null;
  edited_at: Date | null;
  aid: string;
  aid_group: string | null;
};

// A post's comments, newest first: the first few top comments and every reply to them. A
// comment a group's mod aid kept out is seen only by its writer and the people who run the
// group, who may put it back (canPutBack).
async function commentsOf(
  db: Database,
  postId: string,
  shown: number,
  actor: Actor,
): Promise<{ entries: Entry[]; total: number; all: number; canPutBack: Set<string> }> {
  const all = await db.sql<CommentRow[]>`
    select id, person_id, body, at, parent_id, group_id, edited_at, aid, aid_group
    from posts_comments
    where post_id = ${postId} and deleted_at is null order by at desc
  `;
  const runs = new Map<string, boolean>();
  const canPutBack = new Set<string>();
  const rows: CommentRow[] = [];
  for (const r of all) {
    if (r.aid === "hidden" || r.aid === "held") {
      const g = r.aid_group ?? "";
      if (!runs.has(g)) runs.set(g, await runsGroup(db, actor, g));
      if (runs.get(g) === true) canPutBack.add(r.id);
      else if (actor.personId !== r.person_id) continue;
    }
    rows.push(r);
  }
  const top = rows.filter((r) => r.parent_id === null);
  const keep = new Set(top.slice(0, shown).map((r) => r.id));
  const entries = rows
    .filter((r) => keep.has(r.id) || (r.parent_id !== null && keep.has(r.parent_id)))
    .map((r) => ({
      id: r.id,
      personId: r.person_id,
      groupId: r.group_id,
      parentId: r.parent_id,
      body: r.body,
      at: r.at,
      editedAt: r.edited_at,
      aid: r.aid,
    }));
  return { entries, total: top.length, all: rows.length, canPutBack };
}

// What an edit changed, for the Recent page: the words between the part the old and new text
// share at the start and the part they share at the end (punctuation set aside when matching),
// or, when words were only taken out, those, or the new title; with which of these it was.
function changedWords(
  oldTitle: string,
  title: string,
  oldBody: string,
  body: string,
): { label: string; words: string } {
  const before = textOf(oldBody)
    .split(/\s+/)
    .filter((x) => x !== "");
  const after = textOf(body)
    .split(/\s+/)
    .filter((x) => x !== "");
  const same = (x: string | undefined, y: string | undefined) =>
    (x ?? "").replace(/[^\p{L}\p{N}]/gu, "") === (y ?? "").replace(/[^\p{L}\p{N}]/gu, "");
  let start = 0;
  while (start < before.length && start < after.length && same(before[start], after[start]))
    start += 1;
  let end = 0;
  while (
    end < before.length - start &&
    end < after.length - start &&
    same(before[before.length - 1 - end], after[after.length - 1 - end])
  )
    end += 1;
  const added = after.slice(start, after.length - end);
  if (added.length > 0) return { label: "Added", words: added.join(" ") };
  const taken = before.slice(start, before.length - end);
  if (taken.length > 0) return { label: "Took out", words: taken.join(" ") };
  if (oldTitle !== title) return { label: "New title", words: title };
  return { label: "", words: "" };
}

// A time as the old Activities page wrote it: 12/08/2026  3:05 PM.
function activityTime(at: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  const h = at.getUTCHours();
  const hour = String(h % 12 === 0 ? 12 : h % 12).padStart(2, " ");
  const day = `${two(at.getUTCMonth() + 1)}/${two(at.getUTCDate())}/${at.getUTCFullYear()}`;
  return `${day} ${hour}:${two(at.getUTCMinutes())} ${h < 12 ? "AM" : "PM"}`;
}

// Posts as the old site's post list shows them: heading link, author and day, tags, text,
// pictures, the writer's Edit and delete, flag, a comment box and the first comments. Forms
// sent from them come back to the page at here.
async function listCards(kit: Kit, actor: Actor, posts: Post[], here: string) {
  const me = actor.personId;
  const canWrite = allowed(actor, "posts.create") && me !== null;
  const cards = [];
  for (const p of posts) {
    const comments = await commentsOf(kit.db, p.id, COMMENT_PAGE, actor);
    const names = await namesFor(kit.db, [
      p.ownerId,
      ...comments.entries.map((x) => x.personId),
      ...(me === null ? [] : [me]),
    ]);
    const gNames = await groupNames(
      kit.db,
      comments.entries.flatMap((x) => (x.groupId === null ? [] : [x.groupId])),
      actor,
    );
    const summary = await summaryOf(kit.db, p.id, me);
    const tags = await tagsOf(kit.db, p.id);
    const pictures = await picturesOf(kit.db, p.id);
    const mine = me !== null && p.ownerId === me;
    const user = USER_TYPES.includes(p.type);
    const tagLine =
      tags.length === 0 ? null : (
        <p class="list-post-tags">
          Tags:{" "}
          {tags.map((tag, i) => (
            <>
              {i === 0 ? "" : ", "}
              <a href={`/posts?tag=${encodeURIComponent(tag)}`}>#{tag}</a>
            </>
          ))}
        </p>
      );
    const flag = (
      <span class="list-post-flag">
        {summary.mine.flagged ? (
          <form method="post" action={`/reactions/${p.id}/unflag`}>
            <button class="button button-main" type="submit" title="Un-Flag this post">
              <Icon name="flag" label="Un-Flag this post" />
            </button>
          </form>
        ) : (
          <a
            class="button button-plain"
            href={`/posts/${p.number}#flag-post`}
            title="Flag this post"
          >
            <Icon name="flag-checkered" label="Flag this post" />
          </a>
        )}
        <span>{summary.flags}</span>
      </span>
    );
    cards.push(
      <div class="card list-post" id={`post-${p.id}`}>
        <div class="list-post-top">
          <a class="list-post-link" href={`/posts/${p.number}`}>
            <h2>
              <span class={`kind-${p.type}`}>{TYPE_NAMES[p.type]}: </span>
              <span class="list-post-title">{cut(p.title, 25)}</span>
            </h2>
            {p.type === "social" ? null : (
              <>
                <em>Author: {names.get(p.ownerId) ?? "someone"}</em>
                <br />
                <em>{dayMonthYear(p.createdAt)}</em>
              </>
            )}
          </a>
          {p.type === "subject" ? (
            <a
              class="icon-button"
              href={`/posts/${p.number}/problems`}
              title="See Problems in this Subject"
            >
              <Icon name="lightbulb" label="See Problems in this Subject" />
            </a>
          ) : null}
          {mine ? (
            <div class="list-post-tools">
              {p.editingOff ? null : (
                <a class="icon-button" href={`/posts/${p.number}/edit`} title="Edit this post">
                  <Icon name="pen" label="Edit this post" />
                </a>
              )}
              <form method="post" action={`/posts/${p.number}/delete`}>
                <Hidden name="back" value={here} />
                <button
                  class="trash-plain"
                  type="submit"
                  title="Delete this post"
                  onclick="return confirm('All comments and other activity related to this post will be deleted')"
                >
                  <Icon name="trash-alt" label="Delete this post" />
                </button>
              </form>
            </div>
          ) : null}
        </div>
        {user ? null : tagLine}
        <Body body={p.body} tokens={await tokensOf(kit.db, p.id)} />
        <div class="list-post-pictures">
          {pictures.map((x, i) => (
            <img src={`/posts/picture/${x.id}`} alt={`Picture ${i + 1}`} loading="lazy" />
          ))}
        </div>
        {await userPostBar(kit, p, me, here, flag)}
        {user ? tagLine : null}
        {canWrite ? (
          <form class="add-form comment-box" method="post" action={`/posts/${p.number}/comment`}>
            <Hidden name="back" value={here} />
            <SendBox label="Add Comment" name="body" id={`add-comment-${p.number}`} />
          </form>
        ) : null}
        <Thread
          names={names}
          groupNames={gNames}
          me={me}
          canWrite={canWrite}
          entries={comments.entries}
          placeholder="Add Comment"
          flagged={await myItemFlags(kit.db, p.id, me)}
          flagCounts={await itemFlagCounts(kit.db, p.id)}
          canPutBack={comments.canPutBack}
          noAddBox
          urls={{
            add: `/posts/${p.number}/comment`,
            // Edit and Delete come back here, as Add does (LNP51). Tony: "when I hit delete on
            // my last test comment to a Jolty post, it took me to a totally random page"
            edit: (id) => `/posts/${p.number}/comment/${id}/edit?back=${encodeURIComponent(here)}`,
            remove: (id) =>
              `/posts/${p.number}/comment/${id}/delete?back=${encodeURIComponent(here)}`,
            flag: (id) => `/reactions/${p.id}/item/comment/${id}`,
            unflag: (id) => `/reactions/${p.id}/item/comment/${id}/unflag`,
            putBack: (id) => `/groups/comments/${id}/put-back`,
          }}
        />
        {comments.total > COMMENT_PAGE ? (
          <a class="load-more" href={`/posts/${p.number}?comments=2#comments`}>
            Load more
          </a>
        ) : null}
      </div>,
    );
  }
  return cards;
}

// What a person wants in their Friends Feed (posts_feed_choices).
type FeedChoices = {
  longest: number;
  pictures: "all" | "with" | "without";
  onlyTags: string[];
  hideTags: string[];
  hideVyybes: string[];
  hideAt: number;
};
const NO_CHOICES: FeedChoices = {
  longest: 0,
  pictures: "all",
  onlyTags: [],
  hideTags: [],
  hideVyybes: [],
  hideAt: 3,
};
// The lengths offered: 280 letters is about what a Twitter post holds.
const LONGEST_CHOICES: [number, string][] = [
  [0, "Any length"],
  [280, "Short, up to 280 letters (like Twitter)"],
  [500, "Up to 500 letters"],
  [1000, "Up to 1,000 letters"],
  [3000, "Up to 3,000 letters"],
];

function listOf(raw: string): string[] {
  return raw
    .split(",")
    .map((t) => t.trim().replace(/^#/, "").toLowerCase())
    .filter((t) => t !== "")
    .slice(0, 50);
}

async function feedChoicesOf(db: Database, personId: string | null): Promise<FeedChoices> {
  if (personId === null) return NO_CHOICES;
  const rows = await db.sql<
    {
      longest: number;
      pictures: string;
      only_tags: string;
      hide_tags: string;
      hide_vyybes: string;
      hide_at: number;
    }[]
  >`
    select longest, pictures, only_tags, hide_tags, hide_vyybes, hide_at
    from posts_feed_choices where person_id = ${personId}
  `;
  const r = rows[0];
  if (r === undefined) return NO_CHOICES;
  return {
    longest: r.longest,
    pictures: r.pictures === "with" || r.pictures === "without" ? r.pictures : "all",
    onlyTags: listOf(r.only_tags),
    hideTags: listOf(r.hide_tags),
    hideVyybes: listOf(r.hide_vyybes),
    hideAt: Math.max(1, r.hide_at),
  };
}

function choicesOn(f: FeedChoices): boolean {
  return (
    f.longest > 0 ||
    f.pictures !== "all" ||
    f.onlyTags.length > 0 ||
    f.hideTags.length > 0 ||
    f.hideVyybes.length > 0
  );
}

const VYYBE_KEYS = new Set(VYYBE_GROUPS.flatMap((g) => g.vyybes.map((x) => x.key)));

// Changes some of a person's feed choices and keeps the rest. Each change is a field name with
// its value as the form sends it: longest, pictures, only_tags, hide_tags, hide_vyybes,
// hide_at; clear=yes goes back to showing everything. Yvonne uses it too.
export async function setFeedChoices(
  db: Database,
  personId: string,
  changes: Record<string, string>,
): Promise<void> {
  const f = { ...(await feedChoicesOf(db, personId)) };
  if (changes["clear"] === "yes") Object.assign(f, NO_CHOICES);
  const has = (k: string) => changes[k] !== undefined;
  const get = (k: string) => (changes[k] ?? "").trim();
  // The first whole number in a value, so "200 letters" or "1,000" reads as 200 or 1000.
  const numberIn = (k: string) => Number((get(k).replace(/,/g, "").match(/\d+/) ?? ["NaN"])[0]);
  if (has("longest")) f.longest = Math.max(0, Math.min(100000, numberIn("longest") || 0));
  if (has("pictures")) {
    const p = get("pictures");
    f.pictures = p === "with" || p === "without" ? p : "all";
  }
  if (has("only_tags")) f.onlyTags = listOf(get("only_tags"));
  if (has("hide_tags")) f.hideTags = listOf(get("hide_tags"));
  if (has("hide_vyybes"))
    f.hideVyybes = listOf(get("hide_vyybes")).filter((k) => VYYBE_KEYS.has(k));
  if (has("hide_at")) f.hideAt = Math.max(1, Math.min(1000, numberIn("hide_at") || 3));
  await db.sql`delete from posts_feed_choices where person_id = ${personId}`;
  if (!choicesOn(f)) return;
  await db.sql`
    insert into posts_feed_choices
      (person_id, longest, pictures, only_tags, hide_tags, hide_vyybes, hide_at)
    values (${personId}, ${f.longest}, ${f.pictures}, ${f.onlyTags.join(",")},
      ${f.hideTags.join(",")}, ${f.hideVyybes.join(",")}, ${f.hideAt})
  `;
}

// A person's feed choices in words, for Yvonne.
export async function feedChoicesForYvonne(db: Database, personId: string): Promise<string> {
  const f = await feedChoicesOf(db, personId);
  const none = "none";
  return (
    `Their feed choices now: longest=${f.longest} (0 is any length); pictures=${f.pictures}; ` +
    `only_tags=${f.onlyTags.join(",") || none}; hide_tags=${f.hideTags.join(",") || none}; ` +
    `hide_vyybes=${f.hideVyybes.join(",") || none}; hide_at=${f.hideAt}.`
  );
}

// The posts that pass a person's feed choices, in the same order.
async function byFeedChoices(db: Database, posts: Post[], f: FeedChoices): Promise<Post[]> {
  if (!choicesOn(f) || posts.length === 0) return posts;
  const ids = posts.map((p) => p.id);
  const pictured = new Set(
    (
      await db.sql<{ post_id: string }[]>`
        select distinct post_id from posts_pictures where post_id in ${db.sql(ids)}
      `
    ).map((r) => r.post_id),
  );
  const tags = new Map<string, Set<string>>();
  const tagRows = await db.sql<{ post_id: string; tag: string }[]>`
    select post_id, tag from posts_tags where post_id in ${db.sql(ids)}
  `;
  for (const r of tagRows) {
    const set = tags.get(r.post_id) ?? new Set<string>();
    set.add(r.tag.toLowerCase());
    tags.set(r.post_id, set);
  }
  const vyybes = f.hideVyybes.length === 0 ? new Map() : await vyybeTotals(db, "post", ids);
  return posts.filter((p) => {
    // A post's length is its text, as on Twitter; a post with no text counts its title.
    const words = withoutTokens(p.body).trim();
    const letters = words === "" ? p.title.length : words.length;
    if (f.longest > 0 && letters > f.longest) return false;
    const hasPicture = pictured.has(p.id) || /<img\b/i.test(p.body);
    if (f.pictures === "with" && !hasPicture) return false;
    if (f.pictures === "without" && hasPicture) return false;
    const mine = tags.get(p.id) ?? new Set<string>();
    if (f.onlyTags.length > 0 && !f.onlyTags.some((t) => mine.has(t))) return false;
    if (f.hideTags.some((t) => mine.has(t))) return false;
    const got = vyybes.get(p.id);
    if (got !== undefined && f.hideVyybes.some((k) => (got.get(k) ?? 0) >= f.hideAt)) return false;
    return true;
  });
}

// Posts on one Wall page, as on the old site.
const WALL_PAGE = 20;

// Page links under a list, as the old site's pager writes them.
function Pager(props: { page: number; pages: number; link: (n: number) => string }) {
  const { page, pages, link } = props;
  if (pages <= 1) return null;
  return (
    <nav class="pager">
      {page > 1 ? (
        <>
          <a href={link(1)}>&laquo; First</a> <a href={link(page - 1)}>&lsaquo; Prev</a>
        </>
      ) : null}
      {Array.from({ length: pages }, (_, i) => i + 1).map((n) =>
        n === page ? <span class="pager-here">{n}</span> : <a href={link(n)}>{n}</a>,
      )}
      {page < pages ? (
        <>
          <a href={link(page + 1)}>Next &rsaquo;</a> <a href={link(pages)}>Last &raquo;</a>
        </>
      ) : null}
    </nav>
  );
}

// The tab bar on top of the old Feed and Wall pages.
function SocialTabs(props: { on: "feed" | "fediverse" | "wall"; uuid: string }) {
  const at = (path: string, tab?: string) => {
    const s = new URLSearchParams();
    if (props.uuid !== "") s.set("uuid", props.uuid);
    if (tab !== undefined) s.set("tab", tab);
    const t = s.toString();
    return `${path}${t === "" ? "" : `?${t}`}`;
  };
  const onWall = props.on === "wall";
  const tab = (key: string, href: string, icon: string, label: string) => (
    <li>
      <a class={key === props.on ? "social-tab on" : "social-tab"} href={href}>
        <Icon name={icon} /> <b>{label}</b>
      </a>
    </li>
  );
  return (
    <ul class="social-tabs">
      {tab(
        "feed",
        at("/posts/feed"),
        onWall ? "stream" : "users",
        onWall ? "Feed" : "Friends Feed",
      )}
      {tab("fediverse", at("/posts/feed", "fediverse"), "globe", "Fediverse")}
      {tab("wall", at("/posts/wall"), "th-list", "Wall")}
    </ul>
  );
}

// The Search page's choices, as the old site lists them. Kinds this copy does not have yet
// (task cards) are left out.
const SEARCH_TYPES: [string, string][] = [
  ["All Wiki Posts", "All Wiki Posts"],
  ["Geomaxing", "geomaxing"],
  ["Subject", "subject"],
  ["Problem", "problem"],
  ["Idea", "idea"],
  ["Layer", "layer"],
  ["Social Media", "social"],
  ["Have", "have"],
  ["Want", "want"],
  ["Quick Share", "quick"],
  ["All", "All"],
];
const SORTS = ["Highest-Rated", "Highest-Rated/View", "New", "Random"];
const ACCESS = ["Public", "All", "Curated"];
const SEARCH_PAGE = 10;

// The kind of post as the search results name it, such as Idea or Quick Share.
function kindName(type: PostType): string {
  return type === "quick" ? "Quick Share" : TYPE_NAMES[type];
}

// The old site's Search page: a Posts tab with a keyword, a sort and Advanced Features, and a
// People tab to find people by name. Reached from the top bar and from the Problems and Ideas
// buttons, which open it already set to the posts under one post.
async function searchPage(c: Context, kit: Kit, actor: Actor) {
  const v = await viewerOf(kit.db, actor);
  const canRead = allowed(actor, "posts.read-public");
  const signedIn = actor.personId !== null;
  const ask = (name: string) => (c.req.query(name) ?? "").trim().slice(0, 200);
  const keyword = ask("q");
  const sortedBy = SORTS.includes(ask("sorted_by")) ? ask("sorted_by") : "";
  const oldType = ask("type");
  const postType = SEARCH_TYPES.some(([, value]) => value === ask("post_type"))
    ? ask("post_type")
    : SEARCH_TYPES.some(([, value]) => value === oldType)
      ? oldType
      : "";
  const access = ACCESS.includes(ask("access_type")) ? ask("access_type") : "";
  const author = ask("author");
  const resourceTags = ask("resource_tags");
  const treeUrl = ask("tree_url");
  const underId = ask("problem_id") || ask("subject_id");
  const personWords = ask("name");
  const page = Math.max(1, Math.min(1000, Number(ask("posts")) || 1));
  const filtered =
    postType !== "" || access !== "" || author !== "" || resourceTags !== "" || treeUrl !== "";
  let posts: Post[] = [];
  if (canRead) {
    const rows = await kit.db.sql<Row[]>`
      select * from posts_posts p where deleted_at is null and ${seeable(kit.db, v)}
      order by updated_at desc limit 5000
    `;
    posts = rows.map(fromRow);
  }
  // Post type: All Wiki Posts (the default) is subjects, problems, ideas, quick shares and
  // Geomaxing posts.
  const wiki: string[] = ["subject", "problem", "idea", "quick", "geomaxing"];
  if (postType === "" || postType === "All Wiki Posts") {
    posts = posts.filter((p) => wiki.includes(p.type));
  } else if (postType !== "All") {
    posts = posts.filter((p) => p.type === postType);
  }
  if (keyword !== "") {
    const k = keyword.toLowerCase();
    posts = posts.filter((p) => p.title.toLowerCase().includes(k));
  }
  if (access === "Public") posts = posts.filter((p) => !p.private);
  if (access === "Curated") posts = posts.filter((p) => p.curated);
  if (underId !== "") {
    const under = (await postById(kit.db, underId))?.id ?? "";
    posts = posts.filter((p) => p.parentId === under);
  }
  if (author !== "") {
    const ids = new Set((await peopleMatching(kit.db, author)).map((x) => x.personId));
    posts = posts.filter((p) => ids.has(p.ownerId));
  }
  if (resourceTags !== "") {
    const wanted = resourceTagsIn(resourceTags);
    const rows = await kit.db.sql<{ post_id: string }[]>`
      select distinct post_id from posts_resource_tags where tag in ${kit.db.sql(wanted.length === 0 ? [""] : wanted)}
    `;
    const ids = new Set(rows.map((r) => r.post_id));
    posts = posts.filter((p) => ids.has(p.id));
  }
  // Data Tree: a post's address, then every post in the tree it belongs to.
  if (treeUrl !== "") {
    const id = /\/posts\/([0-9a-z]+)/.exec(treeUrl)?.[1] ?? "";
    const start = await postById(kit.db, id);
    const root = start === null ? null : ((await trailOf(kit.db, start))[0] ?? start);
    const inTree = new Set<string>(root === null ? [] : [root.id]);
    for (let grew = true; grew;) {
      grew = false;
      for (const p of posts) {
        if (!inTree.has(p.id) && p.parentId !== null && inTree.has(p.parentId)) {
          inTree.add(p.id);
          grew = true;
        }
      }
    }
    posts = posts.filter((p) => inTree.has(p.id));
  }
  const points = await pointsOf(
    kit.db,
    posts.map((p) => p.id),
  );
  if (sortedBy === "Highest-Rated" || sortedBy === "Highest-Rated/View") {
    posts = [...posts].sort((a, b) => (points.get(b.id) ?? 0) - (points.get(a.id) ?? 0));
  } else if (sortedBy === "New") {
    posts = [...posts].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  } else if (sortedBy === "Random") {
    posts = [...posts].sort(() => Math.random() - 0.5);
  }
  // People: searched by name from the People tab, or with the keyword when nothing else is set.
  const personSearch = personWords !== "" ? personWords : !filtered ? keyword : "";
  const people = personSearch === "" ? [] : await peopleMatching(kit.db, personSearch);
  const tab =
    ask("tab") === "people" || personWords !== ""
      ? "people"
      : ask("tab") === "posts" || filtered
        ? "posts"
        : people.length > posts.length
          ? "people"
          : "posts";
  const pages = Math.max(1, Math.ceil(posts.length / SEARCH_PAGE));
  const shown = posts.slice((page - 1) * SEARCH_PAGE, page * SEARCH_PAGE);
  const firstPictures = new Map<string, string>();
  const summaries = new Map<string, Summary>();
  const counts = new Map<string, Map<number, number>>();
  for (const p of shown) {
    const pics = await picturesOf(kit.db, p.id);
    if (pics[0] !== undefined) firstPictures.set(p.id, pics[0].id);
    if (signedIn) {
      summaries.set(p.id, await summaryOf(kit.db, p.id, actor.personId));
      counts.set(p.id, (await scoreCounts(kit.db, p.id)).counts);
    }
  }
  // The same search with one setting changed, for the tabs and page numbers.
  const here = new URL(c.req.url);
  const withSetting = (name: string, value: string) => {
    const u = new URLSearchParams(here.search);
    u.set(name, value);
    return `/posts?${u.toString()}`;
  };
  const back = `${here.pathname}${here.search}`;
  const newType = (TYPES as readonly string[]).includes(postType) ? postType : "subject";
  // A message from the page that sent the person here, as the old site's notices.
  const note = c.req.query("note");
  const body = (
    <div class="search-page">
      {note === undefined ? null : <p class="notice">{note.slice(0, 300)}</p>}
      <h1 class="center">
        <b>Search</b>
      </h1>
      <p class="center">
        {posts.length} posts and {people.length} users found
        {keyword === "" ? "" : ` for '${keyword}'`}
      </p>
      <ul class="tabs">
        <li>
          <a class={tab === "posts" ? "active" : ""} href={withSetting("tab", "posts")}>
            <b>Posts</b>
          </a>
        </li>
        <li>
          <a class={tab === "people" ? "active" : ""} href={withSetting("tab", "people")}>
            <b>People</b>
          </a>
        </li>
      </ul>
      {tab === "posts" ? (
        <>
          <form class="card search-form" method="get" action="/posts">
            <Hidden name="tab" value="posts" />
            {underId === "" ? null : (
              <Hidden
                name={ask("problem_id") === "" ? "subject_id" : "problem_id"}
                value={underId}
              />
            )}
            <div class="search-grid">
              <label for="search-keyword">Keyword</label>
              <div>
                <input
                  id="search-keyword"
                  name="q"
                  type="text"
                  placeholder="Enter search keyword"
                  value={keyword}
                />
                {keyword === "" ? null : (
                  <small class="meta">Currently searching for: "{keyword}"</small>
                )}
              </div>
              <label for="search-sort">Sort By</label>
              <select id="search-sort" name="sorted_by">
                {SORTS.map((x) => (
                  <option value={x} selected={x === sortedBy}>
                    {x}
                  </option>
                ))}
              </select>
            </div>
            <details class="advanced">
              <summary>
                Advanced Features <Icon name="angle-down" />
              </summary>
              <div class="search-grid">
                <label for="search-type">Post Type</label>
                <select id="search-type" name="post_type">
                  {SEARCH_TYPES.map(([name, value]) => (
                    <option value={value} selected={value === postType}>
                      {name}
                    </option>
                  ))}
                </select>
                <label for="search-access">Access Type</label>
                <select id="search-access" name="access_type">
                  {ACCESS.map((x) => (
                    <option value={x} selected={x === access}>
                      {x}
                    </option>
                  ))}
                </select>
                <label for="search-author">Author</label>
                <input id="search-author" name="author" type="text" value={author} />
                <label for="search-tree">Data Tree</label>
                <div>
                  <input
                    id="search-tree"
                    name="tree_url"
                    type="text"
                    placeholder="Paste wiki post URL"
                    value={treeUrl}
                    title="Paste a URL from any Subject, Problem, or Idea post to find all related posts in that tree"
                  />
                  <small class="meta">Shows all related posts in the tree</small>
                </div>
                <label for="search-resources">Resource Tags</label>
                <input
                  id="search-resources"
                  name="resource_tags"
                  type="text"
                  value={resourceTags}
                />
              </div>
            </details>
            <div class="search-buttons">
              <a class="button button-main" href={`/posts/new?type=${newType}`}>
                Create Post
              </a>
              <Button label="Search" />
            </div>
          </form>
          {shown.length === 0 ? (
            <div class="notice warning center">
              There doesn't currently seem to be anything on that on Needpedia, would you like to be
              the one to add it?
              <div class="center-row">
                <a class="button button-main" href="/posts/new?type=subject">
                  Add New Post
                </a>
              </div>
              Global
            </div>
          ) : null}
          <ResultCards
            posts={shown}
            cards={{ points, firstPictures, summaries, counts }}
            signedIn={signedIn}
            back={back}
          />
          {pages <= 1 ? null : (
            <nav class="pager">
              {page > 1 ? <a href={withSetting("posts", "1")}>&laquo; First</a> : null}
              {page > 1 ? <a href={withSetting("posts", String(page - 1))}>&lsaquo; Prev</a> : null}
              {Array.from({ length: pages }, (_x, i) => i + 1)
                .filter((n) => Math.abs(n - page) <= 4)
                .map((n) =>
                  n === page ? (
                    <span class="current">{n}</span>
                  ) : (
                    <a href={withSetting("posts", String(n))}>{n}</a>
                  ),
                )}
              {page < pages ? (
                <a href={withSetting("posts", String(page + 1))}>Next &rsaquo;</a>
              ) : null}
              {page < pages ? <a href={withSetting("posts", String(pages))}>Last &raquo;</a> : null}
            </nav>
          )}
        </>
      ) : (
        <>
          <form class="card people-form" method="get" action="/posts">
            <Hidden name="tab" value="people" />
            <label for="search-name">Name</label>
            <input
              id="search-name"
              name="name"
              type="text"
              placeholder="Search"
              value={personWords}
            />
            <Button label="Search" />
          </form>
          <div class="center-row">
            {people.map((x) => (
              <a class="person-chip" href={`/posts/by/${encodeURIComponent(x.name)}`}>
                <PersonPicture personId={x.personId} cls="person-chip-face" /> {x.name}
              </a>
            ))}
          </div>
        </>
      )}
    </div>
  );
  return screen(c, kit, "Search", body, { bare: true });
}

// What a list of result cards needs besides the posts: points, first pictures, ratings.
type CardData = {
  points: Map<string, number>;
  firstPictures: Map<string, string>;
  summaries: Map<string, Summary>;
  counts: Map<string, Map<number, number>>;
};

async function cardDataFor(db: Database, posts: Post[], signedIn: boolean, me: string | null) {
  const points = await pointsOf(
    db,
    posts.map((p) => p.id),
  );
  const firstPictures = new Map<string, string>();
  const summaries = new Map<string, Summary>();
  const counts = new Map<string, Map<number, number>>();
  for (const p of posts) {
    const pics = await picturesOf(db, p.id);
    if (pics[0] !== undefined) firstPictures.set(p.id, pics[0].id);
    if (signedIn) {
      summaries.set(p.id, await summaryOf(db, p.id, me));
      counts.set(p.id, (await scoreCounts(db, p.id)).counts);
    }
  }
  const data: CardData = { points, firstPictures, summaries, counts };
  return data;
}

// The old site's result cards (posts/_posts_list): points, first picture or the grey bars,
// "Kind:" with the title and the start of the text, and the rating box when signed in.
function ResultCards(props: { posts: Post[]; cards: CardData; signedIn: boolean; back: string }) {
  const { points, firstPictures, summaries, counts } = props.cards;
  const signedIn = props.signedIn;
  const back = props.back;
  return (
    <>
      {props.posts.map((p) => {
        const picture = firstPictures.get(p.id);
        const summary = summaries.get(p.id);
        const words = withoutTokens(p.body).replace(/\s+/g, " ").trim();
        return (
          <div class="card result">
            {signedIn ? (
              <a class="result-points" href={`#rate-${p.id}`}>
                {points.get(p.id) ?? 0}
              </a>
            ) : (
              <span class="result-points">{points.get(p.id) ?? 0}</span>
            )}
            <a class="result-link" href={`/posts/${p.number}`}>
              <span class="result-picture">
                {picture === undefined ? (
                  <NoPicture />
                ) : (
                  <img src={`/posts/picture/${picture}`} alt="" loading="lazy" />
                )}
              </span>
              <span class="result-words">
                <b>{kindName(p.type)}:</b>
                <h6>{p.title}</h6>
                <p>{cut(words, 150)}</p>
              </span>
            </a>
            {summary === undefined ? null : (
              <RatingModal
                postId={p.id}
                title={p.title}
                summary={summary}
                counts={counts.get(p.id) ?? new Map()}
                id={`rate-${p.id}`}
                back={back}
              />
            )}
          </div>
        );
      })}
    </>
  );
}

// The admin Posts pages (old admin/posts). Post types as the old site wrote them.
const OLD_TYPES: Record<PostType, string> = {
  subject: "subject",
  problem: "problem",
  idea: "idea",
  quick: "quick_share",
  layer: "layer",
  have: "have",
  want: "want",
  social: "social_media",
  geomaxing: "geomaxing",
};

export function oldTypeOf(type: PostType): string {
  return OLD_TYPES[type];
}

// A type the old site's way of writing it, or null when it is not one this copy has.
export function typeFromOld(name: string): PostType | null {
  const found = TYPES.find((t) => OLD_TYPES[t] === name.trim().toLowerCase());
  return found ?? null;
}

export type AdminPost = Post & {
  deletedAt: Date | null;
  restoreAt: Date | null;
  deletions: number;
};

type AdminRow = Row & { deleted_at: Date | null; restore_at: Date | null; deletions: number };

function adminFromRow(r: AdminRow): AdminPost {
  return {
    ...fromRow(r),
    deletedAt: r.deleted_at,
    restoreAt: r.restore_at,
    deletions: r.deletions,
  };
}

export const ADMIN_PER_PAGE = 20;

// The columns the admin list can be put in order by, as the old list's headings.
export const ADMIN_ORDERS = [
  "post_type",
  "title",
  "deletions",
  "private",
  "user",
  "disabled",
  "editing_disabled",
  "layering_disabled",
] as const;

export type AdminQuery = {
  words: string;
  filter: string;
  deleted: boolean;
  order: string;
  desc: boolean;
  page: number;
};

// One page of posts for the admin list. As on the old site, a search can start with
// private:, public:, curated:, quick_share: or all: to show only those posts.
export async function adminPosts(
  db: Database,
  q: AdminQuery,
): Promise<{ posts: AdminPost[]; more: boolean }> {
  const like = `%${q.words.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
  const typeWords = TYPES.filter((t) => OLD_TYPES[t].includes(q.words.toLowerCase()));
  const filter =
    q.filter === "private"
      ? db.sql`and p.private`
      : q.filter === "public"
        ? db.sql`and not p.private`
        : q.filter === "curated"
          ? db.sql`and p.curated`
          : q.filter === "quick_share"
            ? db.sql`and p.post_type = 'quick'`
            : db.sql``;
  const gone = q.deleted
    ? db.sql`p.deleted_at is not null and p.purged_at is null`
    : db.sql`p.deleted_at is null`;
  const columns: Record<string, ReturnType<typeof db.sql>> = {
    post_type: db.sql`p.post_type`,
    title: db.sql`lower(p.title)`,
    deletions: db.sql`deletions`,
    private: db.sql`p.private`,
    user: db.sql`p.owner_id`,
    disabled: db.sql`p.switched_off`,
    editing_disabled: db.sql`p.editing_off`,
    layering_disabled: db.sql`p.layers_off`,
  };
  const column = columns[q.order];
  const order =
    column === undefined
      ? db.sql`p.created_at, p.id`
      : q.desc
        ? db.sql`${column} desc, p.id`
        : db.sql`${column} asc, p.id`;
  const words =
    q.words === ""
      ? db.sql``
      : db.sql`and (p.title ilike ${like}
      ${typeWords.length === 0 ? db.sql`` : db.sql`or p.post_type in ${db.sql(typeWords)}`})`;
  const rows = await db.sql<AdminRow[]>`
    select p.*, (select count(*)::int from posts_deletions d where d.post_id = p.id) as deletions
    from posts_posts p
    where ${gone} ${filter} ${words}
    order by ${order}
    limit ${ADMIN_PER_PAGE + 1} offset ${(q.page - 1) * ADMIN_PER_PAGE}
  `;
  return {
    posts: rows.slice(0, ADMIN_PER_PAGE).map(adminFromRow),
    more: rows.length > ADMIN_PER_PAGE,
  };
}

// One post for the admin pages by its number or long ID, deleted or not (never a destroyed one).
export async function adminPost(db: Database, id: string): Promise<AdminPost | null> {
  const byId = isId(id);
  if (!byId && !NUMBER.test(id)) return null;
  const rows = await db.sql<AdminRow[]>`
    select p.*, (select count(*)::int from posts_deletions d where d.post_id = p.id) as deletions
    from posts_posts p
    where (p.id = ${id} or p.number = ${id}) and p.purged_at is null
  `;
  const row = rows[0];
  return row === undefined ? null : adminFromRow(row);
}

export type Linked = { number: string; title: string };

// What a post is joined to, named as the old admin page names them.
export async function adminLinks(
  db: Database,
  post: Post,
): Promise<{
  parentSubject: Linked | null;
  problem: Linked | null;
  parentPost: Linked | null;
  childPosts: Linked[];
  ideas: Linked[];
  layers: Linked[];
  comments: { personId: string; body: string }[];
}> {
  const one = async (
    id: string | null,
  ): Promise<(Linked & { type: string; parent: string | null }) | null> => {
    if (id === null) return null;
    const rows = await db.sql<
      { number: string; title: string; post_type: string; parent_id: string | null }[]
    >`
      select coalesce(number, id) as number, title, post_type, parent_id from posts_posts where id = ${id}
    `;
    const r = rows[0];
    return r === undefined
      ? null
      : { number: r.number, title: r.title, type: r.post_type, parent: r.parent_id };
  };
  const kids = async (parent: string, types: string[]): Promise<Linked[]> =>
    await db.sql<Linked[]>`
      select coalesce(number, id) as number, title from posts_posts
      where parent_id = ${parent} and post_type in ${db.sql(types)} and deleted_at is null
      order by created_at, id
    `;
  const parent = await one(post.parentId);
  let parentSubject: Linked | null = null;
  let problem: Linked | null = null;
  let parentPost: Linked | null = null;
  if (post.type === "problem" && parent !== null) parentSubject = parent;
  if (post.type === "idea" && parent !== null) {
    if (parent.type === "problem") {
      problem = parent;
      parentSubject = await one(parent.parent);
    } else parentSubject = parent;
  }
  if (post.type === "layer") parentPost = parent;
  const strip = (l: Linked | null): Linked | null =>
    l === null ? null : { number: l.number, title: l.title };
  let childPosts: Linked[] = [];
  if (post.type === "subject") {
    childPosts = await db.sql<Linked[]>`
      select coalesce(c.number, c.id) as number, c.title from posts_posts c
      where c.deleted_at is null and c.post_type in ('problem', 'idea')
        and (c.parent_id = ${post.id}
          or c.parent_id in (select k.id from posts_posts k where k.parent_id = ${post.id}))
      order by c.created_at, c.id
    `;
  }
  const comments = (
    await db.sql<{ person_id: string; body: string }[]>`
      select person_id, body from posts_comments where post_id = ${post.id} and deleted_at is null
        and aid not in ('hidden', 'held')
      order by at, id
    `
  ).map((r) => ({ personId: r.person_id, body: r.body }));
  return {
    parentSubject: strip(parentSubject),
    problem: strip(problem),
    parentPost: strip(parentPost),
    childPosts,
    ideas: post.type === "problem" ? await kids(post.id, ["idea"]) : [],
    layers: await kids(post.id, ["layer"]),
    comments,
  };
}

// Each time a post was deleted, oldest first: who did it and the reason line.
export async function deletionsOf(
  db: Database,
  postId: string,
): Promise<{ personId: string; reason: string }[]> {
  const rows = await db.sql<{ person_id: string; reason: string }[]>`
    select person_id, reason from posts_deletions where post_id = ${postId} order by at, id
  `;
  return rows.map((r) => ({ personId: r.person_id, reason: r.reason }));
}

// One Deletions line, as the old master admin Deletions list shows it: the post it was about,
// who deleted it, the reason line and when.
export type AdminDeletion = {
  id: string;
  postId: string;
  postNumber: string;
  postTitle: string;
  personId: string;
  reason: string;
  at: Date;
};

// Every Deletions line, newest first, for the master admin Deletions list.
export async function deletionsForAdmin(db: Database): Promise<AdminDeletion[]> {
  const rows = await db.sql<
    {
      id: string;
      post_id: string;
      number: string;
      title: string;
      person_id: string;
      reason: string;
      at: Date;
    }[]
  >`
    select d.id, d.post_id, p.number, p.title, d.person_id, d.reason, d.at
    from posts_deletions d
    left join posts_posts p on p.id = d.post_id
    order by d.at desc, d.id
  `;
  return rows.map((r) => ({
    id: r.id,
    postId: r.post_id,
    postNumber: r.number ?? "",
    postTitle: r.title ?? "",
    personId: r.person_id,
    reason: r.reason,
    at: r.at,
  }));
}

// One deletion record by its ID, with the post it deleted, for the admin show page.
export type Deletion = {
  id: string;
  postId: string;
  personId: string;
  reason: string;
  at: Date;
};

export async function deletionById(db: Database, id: string): Promise<Deletion | null> {
  if (!isId(id)) return null;
  const rows = await db.sql<
    { id: string; post_id: string; person_id: string; reason: string; at: Date }[]
  >`
    select id, post_id, person_id, reason, at from posts_deletions where id = ${id}
  `;
  const r = rows[0];
  return r === undefined
    ? null
    : { id: r.id, postId: r.post_id, personId: r.person_id, reason: r.reason, at: r.at };
}

// Removes one deletion record, as the old admin Destroy on a Deletion did. The post it
// recorded stays as it is.
export async function removeDeletion(db: Database, id: string): Promise<void> {
  await db.sql`delete from posts_deletions where id = ${id}`;
}

// A post's long ID and every post under it (problems, ideas, layers), deleted or not.
async function treeOf(db: Database, id: string): Promise<string[]> {
  const rows = await db.sql<{ id: string }[]>`
    with recursive posts_tree (id) as (
      select id from posts_posts where id = ${id}
      union
      select c.id from posts_posts c join posts_tree t on c.parent_id = t.id
    )
    select id from posts_tree
  `;
  return rows.map((r) => r.id);
}

// Deletes a post and everything under it, writing a Deletions line for each, as the old site.
export async function deleteTree(db: Database, post: Post, personId: string): Promise<void> {
  const name = (await nameOf(db, personId)) ?? "";
  const reason =
    post.type === "subject"
      ? "Complete Post deletion including child posts and layers"
      : post.type === "problem"
        ? "Problem Post deletion including idea posts and layers of idea posts"
        : post.type === "idea"
          ? "Idea Post deletion including layers"
          : "Post deletion ";
  for (const id of await treeOf(db, post.id)) {
    const done = await db.sql<{ id: string }[]>`
      update posts_posts set deleted_at = now(), restore_at = null
      where id = ${id} and deleted_at is null returning id
    `;
    if (done.length === 0) continue;
    await db.sql`
      insert into posts_deletions (id, post_id, person_id, reason)
      values (${newId()}, ${id}, ${personId}, ${`${reason}, post_id: ${post.number} by user: ${name}`})
    `;
  }
}

// Brings a deleted post back with everything under it, as the old admin Restore button.
export async function restoreTree(db: Database, post: Post): Promise<void> {
  const ids = await treeOf(db, post.id);
  await db.sql`
    update posts_posts set deleted_at = null, restore_at = now()
    where id in ${db.sql(ids)} and purged_at is null
  `;
}

// Destroys a post and everything under it for good, as the old admin Destroy button. The rows
// stay (other copies and the history may point at them) but nothing ever shows them again.
export async function destroyTree(db: Database, post: Post): Promise<void> {
  const ids = await treeOf(db, post.id);
  await db.sql`
    update posts_posts set deleted_at = coalesce(deleted_at, now()), purged_at = now()
    where id in ${db.sql(ids)}
  `;
}

// Posts and comments written or changed after a moment, for the phone alerts room's check of
// new writing. Oldest first, at most 100 of each.
export type NewWriting = {
  kind: "post" | "comment";
  id: string;
  postNumber: string;
  personId: string;
  title: string;
  body: string;
  at: Date;
};

// New posts and comments everyone may see, for the AI check. Private posts and private groups
// are left out (LNP54c). Tony: "Yvonne shouldn't even be able to see private stuff unless it's
// working with a user who has access."
export async function writingSince(db: Database, after: Date): Promise<NewWriting[]> {
  const open = await anyViewer(db);
  const posts = await db.sql<
    { id: string; number: string; owner_id: string; title: string; body: string; at: Date }[]
  >`
    select id, coalesce(number, id) as number, owner_id, title, body, updated_at as at
    from posts_posts p
    where updated_at > ${after} and deleted_at is null and ${seeable(db, open)}
    order by updated_at limit 100
  `;
  const comments = await db.sql<
    { id: string; number: string; person_id: string; body: string; at: Date }[]
  >`
    select c.id, coalesce(p.number, p.id) as number, c.person_id, c.body, c.at
    from posts_comments c
    join posts_posts p on p.id = c.post_id
    where c.at > ${after} and c.deleted_at is null and ${seeable(db, open)}
    order by c.at limit 100
  `;
  return [
    ...posts.map((r) => ({
      kind: "post" as const,
      id: r.id,
      postNumber: r.number,
      personId: r.owner_id,
      title: r.title,
      body: r.body,
      at: r.at,
    })),
    ...comments.map((r) => ({
      kind: "comment" as const,
      id: r.id,
      postNumber: r.number,
      personId: r.person_id,
      title: "",
      body: r.body,
      at: r.at,
    })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());
}

// A person's public posts for their receptionist (LNP39): their wiki, wall and other posts that
// anyone may see, and Social media posts others put on their Wall. Newest first, as plain text.
export type PublicPost = {
  number: string;
  type: PostType;
  title: string;
  text: string;
  byThem: boolean;
  writerId: string;
  at: Date;
};

export async function publicPostsOf(
  db: Database,
  personId: string,
  most = 60,
): Promise<PublicPost[]> {
  const rows = await db.sql<Row[]>`
    select p.* from posts_posts p
    where (p.owner_id = ${personId} or (p.posted_to = ${personId} and p.post_type = 'social'))
      and p.deleted_at is null and p.post_type <> 'layer'
      and ${seeable(db, await anyViewer(db))}
    order by p.updated_at desc limit ${most}
  `;
  return rows.map((r) => {
    const post = fromRow(r);
    return {
      number: post.number,
      type: post.type,
      title: post.title,
      text: textOf(post.body)
        .replace(/\n{3,}/g, "\n\n")
        .trim(),
      byThem: post.ownerId === personId,
      writerId: post.ownerId,
      at: post.updatedAt,
    };
  });
}

// One comment that is still there, for the admins' Flags page, or null.
export async function commentById(
  db: Database,
  id: string,
): Promise<{ id: string; postId: string; personId: string; body: string } | null> {
  if (!isId(id)) return null;
  const rows = await db.sql<{ id: string; post_id: string; person_id: string; body: string }[]>`
    select c.id, c.post_id, c.person_id, c.body from posts_comments c
    where c.id = ${id} and c.deleted_at is null
      and (c.parent_id is null or exists (
        select 1 from posts_comments t where t.id = c.parent_id and t.deleted_at is null))
  `;
  const r = rows[0];
  return r === undefined
    ? null
    : { id: r.id, postId: r.post_id, personId: r.person_id, body: r.body };
}

// Deletes a comment and its replies, as the old admin Destroy on a flagged comment.
export async function removeComment(db: Database, id: string): Promise<void> {
  await db.sql`
    update posts_comments set deleted_at = now()
    where (id = ${id} or parent_id = ${id}) and deleted_at is null
  `;
  postsChanged();
}

// ---- For the groups room's mod aids ----

// A comment in a group's space, as a mod aid reads it: on a post the group wrote, or a reply
// to one of the group's comments. When is when it was written or last edited.
export type AidComment = {
  id: string;
  postId: string;
  postNumber: string;
  postTitle: string;
  postText: string;
  postGroup: string | null;
  parentId: string | null;
  parentGroup: string | null;
  parentText: string;
  personId: string;
  groupId: string | null;
  body: string;
  aid: string;
  aidGroup: string | null;
  when: Date;
};

type AidRow = {
  id: string;
  post_id: string;
  number: string;
  title: string;
  post_body: string;
  post_group: string | null;
  parent_id: string | null;
  parent_group: string | null;
  parent_body: string | null;
  person_id: string;
  group_id: string | null;
  body: string;
  aid: string;
  aid_group: string | null;
  at: Date;
};

function aidComment(r: AidRow): AidComment {
  return {
    id: r.id,
    postId: r.post_id,
    postNumber: r.number,
    postTitle: r.title,
    postText: textOf(r.post_body).slice(0, 1500),
    postGroup: r.post_group,
    parentId: r.parent_id,
    parentGroup: r.parent_group,
    parentText: r.parent_body ?? "",
    personId: r.person_id,
    groupId: r.group_id,
    body: r.body,
    aid: r.aid,
    aidGroup: r.aid_group,
    when: r.at,
  };
}

// Comments in any group's space written or edited after a moment, oldest first.
export async function commentsForAids(db: Database, after: Date): Promise<AidComment[]> {
  const rows = await db.sql<AidRow[]>`
    select c.id, c.post_id, coalesce(p.number, p.id) as number, p.title, p.body as post_body,
      p.group_id as post_group, c.parent_id, t.group_id as parent_group, t.body as parent_body,
      c.person_id, c.group_id, c.body, c.aid, c.aid_group,
      greatest(c.at, coalesce(c.edited_at, c.at)) as at
    from posts_comments c
    join posts_posts p on p.id = c.post_id
    left join posts_comments t on t.id = c.parent_id
    where greatest(c.at, coalesce(c.edited_at, c.at)) > ${after} and c.deleted_at is null
      and (p.group_id is not null or t.group_id is not null)
    order by greatest(c.at, coalesce(c.edited_at, c.at)) limit 100
  `;
  return rows.map(aidComment);
}

// One comment still there, as a mod aid reads it, or null.
export async function commentForAid(db: Database, id: string): Promise<AidComment | null> {
  if (!isId(id)) return null;
  const rows = await db.sql<AidRow[]>`
    select c.id, c.post_id, coalesce(p.number, p.id) as number, p.title, p.body as post_body,
      p.group_id as post_group, c.parent_id, t.group_id as parent_group, t.body as parent_body,
      c.person_id, c.group_id, c.body, c.aid, c.aid_group, c.at
    from posts_comments c
    join posts_posts p on p.id = c.post_id
    left join posts_comments t on t.id = c.parent_id
    where c.id = ${id} and c.deleted_at is null
  `;
  const r = rows[0];
  return r === undefined ? null : aidComment(r);
}

// Keeps a comment out of a group's space (hidden or held), or lets it back in ("").
export async function setCommentAid(
  db: Database,
  id: string,
  aid: "" | "hidden" | "held",
  groupId: string | null,
): Promise<void> {
  await db.sql`
    update posts_comments set aid = ${aid}, aid_group = ${aid === "" ? null : groupId}
    where id = ${id} and aid <> 'reply'
  `;
}

// A reply a group's mod aid writes for the group, under the comment it answers (or under that
// comment's top comment, as only top comments take replies). Returns the post's number.
export async function addAidReply(
  db: Database,
  commentId: string,
  groupId: string,
  personId: string,
  words: string,
): Promise<string | null> {
  const c = await commentForAid(db, commentId);
  if (c === null) return null;
  await db.sql`
    insert into posts_comments (id, post_id, person_id, body, parent_id, group_id, aid)
    values (${newId()}, ${c.postId}, ${personId}, ${words.slice(0, 5000)},
      ${c.parentId ?? c.id}, ${groupId}, 'reply')
  `;
  return c.postNumber;
}

// How many comments one person wrote in a group's space in the last hour.
export async function commentsInLastHour(
  db: Database,
  personId: string,
  groupIds: string[],
): Promise<number> {
  if (groupIds.length === 0) return 0;
  const rows = await db.sql<{ n: number }[]>`
    select count(*)::int as n from posts_comments c
    join posts_posts p on p.id = c.post_id
    left join posts_comments t on t.id = c.parent_id
    where c.person_id = ${personId} and c.at > now() - interval '1 hour'
      and (p.group_id in ${db.sql(groupIds)} or t.group_id in ${db.sql(groupIds)})
  `;
  return rows[0]?.n ?? 0;
}

// Lets in comments still held after an hour (their mod aid never read them, as when the AI
// could not be reached). Returns them.
export async function releaseStaleHeld(
  db: Database,
): Promise<{ id: string; groupId: string | null }[]> {
  const rows = await db.sql<{ id: string; aid_group: string | null }[]>`
    select id, aid_group from posts_comments
    where aid = 'held' and greatest(at, coalesce(edited_at, at)) < now() - interval '1 hour'
    limit 200
  `;
  for (const r of rows) {
    await db.sql`
      update posts_comments set aid = '', aid_group = null where id = ${r.id} and aid = 'held'
    `;
  }
  return rows.map((r) => ({ id: r.id, groupId: r.aid_group }));
}

// Puts an older text back on a post after an admin destroyed its newest version, as the old
// site did. No new version is saved.
export async function showOlderText(db: Database, postId: string, body: string): Promise<void> {
  await db.sql`update posts_posts set body = ${body} where id = ${postId}`;
}

export type AdminValues = {
  title: string;
  body: string;
  type: PostType;
  ownerId: string;
  parentId?: string | null;
  tags?: string;
};

// Saves a post made or changed on the admin pages, keeping each saved state in the history.
// The old site refused a Problem with no Subject and an Idea with no Problem; so does this.
export async function adminSave(
  kit: Kit,
  personId: string,
  post: Post | null,
  v: AdminValues,
): Promise<{ ok: true; number: string } | { ok: false; problem: string; blocked?: string }> {
  const parentId = v.parentId === undefined ? (post?.parentId ?? null) : v.parentId;
  if (v.type === "problem" && parentId === null)
    return { ok: false, problem: "Subject can't be blank" };
  if (v.type === "idea" && parentId === null)
    return { ok: false, problem: "Problem can't be blank" };
  if (v.type === "layer" && parentId === null) return { ok: false, problem: "Post can't be blank" };
  const checked = await checkText(kit, v.title, v.body);
  if (!checked.ok) return checked;
  if (post === null) {
    const id = newId();
    const made = await kit.db.sql<{ number: string }[]>`
      insert into posts_posts (id, home, owner_id, post_type, parent_id, title, body, number)
      values (${id}, ${kit.home}, ${v.ownerId}, ${v.type}, ${parentId}, ${checked.title},
        ${checked.body}, (select mark from posts_numbering) || nextval('posts_own_numbers'))
      returning number
    `;
    if (v.tags !== undefined) await saveTags(kit.db, id, v.tags);
    await saveVersion(kit.db, id, checked.title, checked.body, v.ownerId);
    const by = { personId, throughAssistant: false };
    await kit.events.emit("posts.admin-made", by, makeRef(kit.home, id), { title: checked.title });
    return { ok: true, number: made[0]?.number ?? id };
  }
  const changed = checked.title !== post.title || checked.body !== post.body;
  await kit.db.sql`
    update posts_posts
    set title = ${checked.title}, body = ${checked.body}, post_type = ${v.type},
      owner_id = ${v.ownerId}, updated_at = now(), edited_by = ${personId}
    where id = ${post.id}
  `;
  if (changed) await saveVersion(kit.db, post.id, checked.title, checked.body, personId);
  return { ok: true, number: post.number };
}

// The box for a post's text with the site's text editor, as on the post's own Edit page.
export function PostTextBox(props: { html: string; postId?: string }) {
  return (
    <>
      <textarea
        class="form-box post-text-box"
        name="body"
        rows={20}
        placeholder="Body"
        aria-label="Content"
        data-editor="full"
        data-post={props.postId}
      >
        {editorHtml(props.html, [])}
      </textarea>
      <script src={`/browser/editor.js?v=${STAMP}`} defer></script>
    </>
  );
}

// A time as the old site's lists write it (strftime %m/%d/%Y, then %l:%M %p), in UTC as the
// old site kept it. Gap is what the old page put between the day and the hour.
export function oldStamp(d: Date, gap: string): string {
  const two = (n: number) => String(n).padStart(2, "0");
  const h = d.getUTCHours();
  const day = `${two(d.getUTCMonth() + 1)}/${two(d.getUTCDate())}/${d.getUTCFullYear()}`;
  const hour = String(h % 12 === 0 ? 12 : h % 12).padStart(2, " ");
  return `${day}${gap}${hour}:${two(d.getUTCMinutes())} ${h < 12 ? "AM" : "PM"}`;
}

// The colors the old site gives post titles in lists (post_type_color).
const TITLE_COLORS: Partial<Record<PostType, string>> = {
  idea: "text-success",
  problem: "text-danger",
};

// The old Tracking and token lists (profile/tracking, _tracking_list): one line a post, the
// time, then its title in its type's color. Posts this person may not see are left out.
export async function postLines(props: {
  db: Database;
  actor: Actor;
  items: { postId: string; at: Date }[];
  gap: string;
  empty: string;
}): Promise<Child> {
  const lines = [];
  for (const item of props.items) {
    const post = await openPost(props.db, props.actor, item.postId, false);
    if (post === null) continue;
    lines.push(
      <div class="post-line">
        <h5>
          <span>{oldStamp(item.at, props.gap)}:</span>{" "}
          <a href={`/posts/${post.number}`}>
            <span class={TITLE_COLORS[post.type] ?? post.type}>{post.title}</span>
          </a>
        </h5>
      </div>,
    );
  }
  return (
    <div class="post-lines">
      {lines.length === 0 ? <div class="alert-warning center">{props.empty}</div> : lines}
    </div>
  );
}

// The latest post with this exact title and type, for the CSV upload's subject and problem.
export async function postTitled(
  db: Database,
  title: string,
  type: PostType,
): Promise<Post | null> {
  const rows = await db.sql<Row[]>`
    select * from posts_posts
    where title = ${title} and post_type = ${type} and deleted_at is null
    order by created_at desc, id desc limit 1
  `;
  const row = rows[0];
  return row === undefined ? null : fromRow(row);
}

// Posts that live on another Needpedia instance (such as the old site at o.needpedia.org),
// shown here. Their home is that instance's address; their number is the network number they
// have there, so the same post has the same number everywhere. Changes come from their home.
export type FarPost = {
  id: string;
  home: string;
  number: string;
  ownerId: string;
  type: PostType;
  parentId: string | null;
  title: string;
  html: string;
  createdAt: Date;
  updatedAt: Date;
  // Deleted at home (or made private there): no longer shown here.
  gone: boolean;
  private: boolean;
};

// Keeps one post from another instance. Gives whether it was new, changed or the same.
export async function keepFarPost(db: Database, p: FarPost): Promise<"new" | "changed" | "same"> {
  const before = await db.sql<{ updated_at: Date; deleted_at: Date | null; private: boolean }[]>`
    select updated_at, deleted_at, private from posts_posts where id = ${p.id}`;
  const was = before[0];
  const body = toPostHtml(p.html);
  const title = p.title.slice(0, MAX_TITLE);
  const parent =
    p.parentId === null
      ? null
      : ((await db.sql<{ id: string }[]>`select id from posts_posts where id = ${p.parentId}`)[0]
          ?.id ?? null);
  const old = /^\d+$/.test(p.number) ? Number(p.number) : null;
  if (was === undefined) {
    if (p.gone || p.private) return "same";
    await db.sql`
      insert into posts_posts (id, home, owner_id, post_type, parent_id, title, body, created_at,
        updated_at, old_number, number)
      values (${p.id}, ${p.home}, ${p.ownerId}, ${p.type}, ${parent}, ${title}, ${body},
        ${p.createdAt}, ${p.updatedAt}, ${old}, ${p.number})
      on conflict (id) do nothing`;
    return "new";
  }
  const gone = p.gone ? (was.deleted_at ?? new Date()) : null;
  const same =
    was.updated_at.getTime() === p.updatedAt.getTime() &&
    (was.deleted_at === null) === !p.gone &&
    was.private === p.private;
  if (same) return "same";
  if (p.private && !p.gone) {
    await db.sql`update posts_posts set private = true, home = ${p.home} where id = ${p.id}`;
    return "changed";
  }
  await db.sql`
    update posts_posts set home = ${p.home}, post_type = ${p.type}, parent_id = ${parent},
      title = ${title}, body = ${body}, updated_at = ${p.updatedAt}, deleted_at = ${gone},
      private = ${p.private}
    where id = ${p.id} and purged_at is null`;
  return "changed";
}

// A comment made on another instance (FROM, its address), on that instance's post or on one of
// this copy's. Gone comments are removed. It is marked, so it never goes back (LNP53).
export async function keepFarComment(
  db: Database,
  c: {
    id: string;
    postId: string;
    personId: string;
    parentId: string | null;
    text: string;
    at: Date;
    gone: boolean;
    from: string;
  },
): Promise<"new" | "changed" | null> {
  if (c.gone) {
    await db.sql`delete from posts_comments where id = ${c.id}`;
    return "changed";
  }
  const post = await db.sql`select 1 from posts_posts where id = ${c.postId}`;
  if (post.length === 0) return null;
  const parent =
    c.parentId === null
      ? null
      : ((
          await db.sql<{ id: string }[]>`
            select id from posts_comments where id = ${c.parentId} and post_id = ${c.postId}`
        )[0]?.id ?? null);
  const made = await db.sql`
    insert into posts_comments (id, post_id, person_id, body, at, parent_id, from_far)
    values (${c.id}, ${c.postId}, ${c.personId}, ${c.text.slice(0, 20000)}, ${c.at}, ${parent},
      ${c.from})
    on conflict (id) do nothing`;
  await db.sql`
    update posts_comments set body = ${c.text.slice(0, 20000)}, from_far = ${c.from},
      deleted_at = null
    where id = ${c.id}`;
  return made.count > 0 ? "new" : "changed";
}

// Tells people here about a new comment made on another instance (LNP54): the writer of a post
// made here, the writer of the comment it answers when that was made here, and everyone here
// who tracks the post. People on the other instance hear from their own site. Comments older
// than a day (a first copy of everything) tell nobody.
export async function tellFarComment(kit: Kit, id: string): Promise<void> {
  const row = (
    await kit.db.sql<
      {
        person_id: string;
        post_id: string;
        title: string;
        home: string;
        owner_id: string;
        number: string | null;
        above: string | null;
      }[]
    >`
      select c.person_id, c.post_id, p.title, p.home, p.owner_id, p.number,
        a.person_id as above
      from posts_comments c join posts_posts p on p.id = c.post_id
      left join posts_comments a on a.id = c.parent_id and a.from_far is null
      where c.id = ${id} and c.at > now() - interval '1 day' and p.deleted_at is null
        and not p.private`
  )[0];
  if (row === undefined) return;
  const actor = { personId: row.person_id, throughAssistant: false };
  const who = (await nameOf(kit.db, row.person_id)) ?? "Someone";
  const link = `/posts/${row.number ?? row.post_id}#comments`;
  const told = new Set<string>();
  const tell = async (to: string | null, says: string) => {
    if (to === null || to === row.person_id || told.has(to)) return;
    told.add(to);
    await kit.events.emit("posts.notice", actor, makeRef(row.home, row.post_id), {
      to,
      says: `${who} ${says} ${row.title}`,
      link,
    });
  };
  await tell(row.above, "replied to a comment on post");
  if (row.home === kit.home) await tell(row.owner_id, "commented on your post");
  await kit.events.emit("posts.commented", actor, makeRef(row.home, row.post_id), {
    title: row.title,
    skip: [...told],
  });
}

// Marks the comments the old site sent before comments were marked (LNP53): they carry the
// IDs the bridge gives them (oldSiteId), which are worked out for old numbers 1 to MOST. Only
// comments on posts with old numbers are looked at. Gives how many it marked.
export async function markOldComments(db: Database, most: number): Promise<number> {
  const rows = await db.sql<{ id: string; home: string }[]>`
    select c.id, p.home from posts_comments c join posts_posts p on p.id = c.post_id
    where p.old_number is not null and c.from_far is null`;
  if (rows.length === 0) return 0;
  const made = new Set<string>();
  for (let n = 1; n <= most; n += 1) made.add(oldSiteId("comment", n));
  let marked = 0;
  for (const r of rows) {
    if (!made.has(r.id)) continue;
    await db.sql`update posts_comments set from_far = ${r.home} where id = ${r.id}`;
    marked += 1;
  }
  return marked;
}

// Listeners told the moment a post or comment changes here (LNP53b), so another instance can
// copy it within seconds: the bridge holds a line open for the old site. Saves that tell the
// event hub (posts.created and friends) reach the bridge that way; comment edits and deletes,
// which tell nobody, call these.
const changeListeners = new Set<() => void>();
export function onPostsChange(listener: () => void): () => void {
  changeListeners.add(listener);
  return () => changeListeners.delete(listener);
}
function postsChanged(): void {
  for (const listener of [...changeListeners]) listener();
}

// The ID here of the post with NUMBER, or null.
export async function postIdByNumber(db: Database, number: string): Promise<string | null> {
  const rows = await db.sql<{ id: string }[]>`
    select id from posts_posts where number = ${number} and purged_at is null`;
  return rows[0]?.id ?? null;
}

export type CommentOut = {
  id: string;
  postNumber: string;
  postHome: string;
  parentId: string | null;
  text: string;
  personId: string;
  shown: boolean;
  createdAt: string;
  updatedAt: string;
};

// Comments made here changed after SINCE, oldest change first, at most LIMIT, on the posts
// another instance keeps (LNP53): that instance's own posts (OTHER) and this copy's wiki posts.
// Deleted ones, ones in a group's space or held, and ones on posts no longer shown come with
// shown false, so the other site hides them. Ones made elsewhere never come.
export async function ownComments(
  db: Database,
  home: string,
  other: string,
  since: string,
  limit: number,
): Promise<CommentOut[]> {
  const from = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(since)
    ? since
    : "1970-01-01T00:00:00.000000Z";
  type Out = {
    id: string;
    number: string;
    post_home: string;
    parent_id: string | null;
    body: string;
    person_id: string;
    shown: boolean;
    at: Date;
    changed: string;
  };
  const rows = await db.sql<Out[]>`
    select c.id, p.number, p.home as post_home, c.parent_id, c.body, c.person_id, c.at,
      (c.deleted_at is null and c.group_id is null and c.aid = '' and ${sharedPublicly(db, await closedGroups(db, null))}
        and (c.parent_id is null or exists (select 1 from posts_comments t
          where t.id = c.parent_id and t.deleted_at is null and t.group_id is null)))
        as shown,
      to_char(greatest(c.at, coalesce(c.edited_at, c.at), coalesce(c.deleted_at, c.at))
        at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as changed
    from posts_comments c join posts_posts p on p.id = c.post_id
    where c.from_far is null and p.number is not null
      and ((p.home = ${other} and p.number ~ '^[0-9]+$')
        or (p.home = ${home} and p.post_type in ('subject', 'problem', 'idea', 'layer')))
      and to_char(greatest(c.at, coalesce(c.edited_at, c.at), coalesce(c.deleted_at, c.at))
        at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') > ${from}
    order by greatest(c.at, coalesce(c.edited_at, c.at), coalesce(c.deleted_at, c.at))
    limit ${limit}`;
  return rows.map((r) => ({
    id: r.id,
    postNumber: r.number,
    postHome: r.post_home,
    parentId: r.parent_id,
    text: r.shown ? r.body : "",
    personId: r.person_id,
    shown: r.shown,
    createdAt: r.at.toISOString(),
    updatedAt: r.changed,
  }));
}

// Posts copied from another instance before the bridge existed (they have its old numbers):
// from now on they belong to that instance. Gives how many moved.
export async function markFarHome(db: Database, home: string): Promise<number> {
  const moved = await db.sql`
    update posts_posts set home = ${home}
    where old_number is not null and home <> ${home} and number ~ '^[0-9]+$'`;
  return moved.count;
}

// This copy's own wiki posts as another instance keeps them (LNP52, the old site's return
// trip): its tokens taken out and its addresses made whole, since the other site has neither.
export function wordsForElsewhere(html: string, home: string): string {
  return html.replace(/\[\[token:[^\]]*\]\]/g, "").replace(/(src|href)="\//g, `$1="${home}/`);
}

export type WikiOut = {
  number: string;
  type: string;
  title: string;
  html: string;
  parentNumber: string | null;
  parentHome: string | null;
  ownerId: string;
  shown: boolean;
  createdAt: string;
  updatedAt: string;
};

// This copy's own wiki posts changed after SINCE, oldest change first, at most LIMIT. Ones no
// longer shown (deleted, made private or switched off) come too, so the other site hides them.
export async function ownWiki(
  db: Database,
  home: string,
  since: string,
  limit: number,
): Promise<WikiOut[]> {
  // Times go out to the microsecond, as kept, and are compared as written, so the next ask
  // starts exactly after the last.
  const from = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(since)
    ? since
    : "1970-01-01T00:00:00.000000Z";
  type Out = Row & { shown: boolean; up_number: string | null; up_home: string | null; at: string };
  const rows = await db.sql<Out[]>`
    select p.*, ${sharedPublicly(db, await closedGroups(db, null))} as shown, m.number as up_number, m.home as up_home,
      to_char(p.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as at
    from posts_posts p left join posts_posts m on m.id = p.parent_id
    where p.home = ${home} and p.post_type in ('subject', 'problem', 'idea', 'layer')
      and to_char(p.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') > ${from}
    order by p.updated_at limit ${limit}`;
  return rows.map((r) => ({
    number: r.number ?? r.id,
    type: r.post_type,
    title: r.shown ? r.title : "",
    html: r.shown ? wordsForElsewhere(r.body, home) : "",
    parentNumber: r.up_number,
    parentHome: r.up_home,
    ownerId: r.owner_id,
    shown: r.shown,
    createdAt: r.created_at.toISOString(),
    updatedAt: r.at,
  }));
}

// A post's words as kept here, for sending them home (LNP52: edits made here to the old site's
// posts before editing them here was turned off). Null when there is no such post.
export async function postWords(
  db: Database,
  home: string,
  number: string,
): Promise<{ title: string; html: string; editorId: string | null } | null> {
  const rows = await db.sql<{ title: string; body: string; edited_by: string | null }[]>`
    select title, body, edited_by from posts_posts where number = ${number} and deleted_at is null`;
  const r = rows[0];
  if (r === undefined) return null;
  return { title: r.title, html: wordsForElsewhere(r.body, home), editorId: r.edited_by };
}

// An instance's newest public posts here, newest first, for the bridge's group account.
export async function farPosts(
  db: Database,
  home: string,
  limit: number,
): Promise<(Post & { ownerName: string })[]> {
  const rows = await db.sql<Row[]>`
    select * from posts_posts
    where home = ${home} and deleted_at is null and not private and purged_at is null
      and post_type <> 'layer'
    order by updated_at desc limit ${limit}`;
  const out: (Post & { ownerName: string })[] = [];
  for (const r of rows)
    out.push({ ...fromRow(r), ownerName: (await nameOf(db, r.owner_id)) ?? "someone" });
  return out;
}

// Shown to everyone, so shared with the fediverse: not deleted, private, switched off or in a
// private group (CLOSED: every one of those), and
// not under a post that is.
function sharedPublicly(db: Database, closed: string[]) {
  return db.sql`(p.deleted_at is null and p.purged_at is null and not p.private
    and not p.switched_off and (p.group_id is null or not p.group_id = any(${closed})) and not exists (
      select 1 from posts_posts m
      where (m.id = p.parent_id
          or m.id = (select g.parent_id from posts_posts g where g.id = p.parent_id))
        and (m.private or m.switched_off or m.deleted_at is not null
          or m.group_id = any(${closed}))))`;
}

// Wall, Have and Want posts go out as short notes; the rest as pages with their titles.
const NOTE_TYPES: readonly PostType[] = ["social", "have", "want"];

// A public post as the fediverse gets it. Its ID is its address on this copy (HOME); its link
// goes to the copy it lives on.
async function fediverseItem(db: Database, home: string, row: Row): Promise<PostItem> {
  const post = fromRow(row);
  const typed = await db.sql<{ tag: string }[]>`
    select tag from posts_tags where post_id = ${post.id}`;
  const tags = [...new Set([...typed.map((t) => t.tag), ...tagsIn(textOf(post.body))])];
  const pics = await db.sql<{ id: string; file_type: string }[]>`
    select id, file_type from posts_pictures where post_id = ${post.id} and not in_text order by at
    limit 4`;
  return {
    id: `${home}/posts/${post.number}`,
    kind: NOTE_TYPES.includes(post.type) ? "Note" : "Page",
    title: post.title,
    html: post.body.replace(TOKEN_SPOT, "").replace(NEW_TOKEN, ""),
    url: `${post.home}/posts/${post.number}`,
    author: (await nameOf(db, post.ownerId)) ?? "someone",
    published: post.createdAt,
    updated: post.updatedAt,
    tags: tags.slice(0, 30),
    pictures: pics.map((p) => ({ url: `${home}/posts/picture/${p.id}`, type: p.file_type })),
  };
}

// The newest public posts made here, newest first: one person's (by their ID), or everyone's.
export async function postsForFediverse(
  db: Database,
  home: string,
  ownerId: string | null,
  limit: number,
): Promise<PostItem[]> {
  const whose = ownerId === null ? db.sql`` : db.sql`and p.owner_id = ${ownerId}`;
  const rows = await db.sql<Row[]>`
    select p.* from posts_posts p
    where p.home = ${home} and ${sharedPublicly(db, await closedGroups(db, null))} ${whose}
    order by p.updated_at desc limit ${limit}`;
  const out: PostItem[] = [];
  for (const r of rows) out.push(await fediverseItem(db, home, r));
  return out;
}

// One public post by its number, for a server looking it up: the post, its writer's ID, and
// the copy it lives on. Null when there is no such post or it isn't public.
export async function postForFediverse(
  db: Database,
  home: string,
  number: string,
): Promise<{ item: PostItem; ownerId: string; home: string } | null> {
  const rows = await db.sql<Row[]>`
    select p.* from posts_posts p where p.number = ${number} and ${sharedPublicly(db, await closedGroups(db, null))}`;
  const row = rows[0];
  if (row === undefined) return null;
  return { item: await fediverseItem(db, home, row), ownerId: row.owner_id, home: row.home };
}

export const room: Room = {
  key: "posts",
  mount(router, kit) {
    // Replies from Mastodon and other servers: kept as comments (a changed one changes), gone
    // ones go, and a deleted account takes its replies with it.
    kit.events.on("fediverse.replied", async (event) => {
      const d = event.data;
      const str = (k: string) => (typeof d[k] === "string" ? (d[k] as string) : "");
      if (str("object") === "" || str("post") === "" || str("actor") === "") return;
      await keepFediverseReply(kit, {
        object: str("object"),
        post: str("post"),
        parent: str("parent") === "" ? null : str("parent"),
        actor: str("actor"),
        handle: str("handle"),
        name: str("name"),
        html: str("html"),
        url: str("url"),
      });
    });
    kit.events.on("fediverse.reply-gone", async (event) => {
      const object = event.data["object"];
      if (typeof object !== "string") return;
      await kit.db.sql`
        update posts_comments set body = '', deleted_at = coalesce(deleted_at, now())
        where id = ${shortId(`fediverse-reply:${object}`)}`;
    });
    kit.events.on("fediverse.account-gone", async (event) => {
      const actor = event.data["actor"];
      if (typeof actor !== "string") return;
      await kit.db.sql`
        update posts_comments set body = '', deleted_at = coalesce(deleted_at, now())
        where person_id = ${shortId(`fediverse-person:${actor}`)}`;
    });
    // Delete account: this room's share of what the person made goes.
    kit.events.on("accounts.deleted", async (event) => {
      const p = event.data["person"];
      if (typeof p !== "string") return;
      await kit.db.sql`delete from posts_feed_choices where person_id = ${p}`;
      // Wall, Have and Want posts go (emptied and taken down); wiki posts stay.
      const gone = ["social", "have", "want"];
      const mine = await kit.db.sql<{ id: string }[]>`
        select id from posts_posts where owner_id = ${p} and post_type in ${kit.db.sql(gone)}
      `;
      for (const post of mine) {
        for (const f of await kit.db.sql<{ file_key: string }[]>`
          select file_key from posts_pictures where post_id = ${post.id}
        `)
          await kit.files.remove(f.file_key);
        await kit.db.sql`delete from posts_pictures where post_id = ${post.id}`;
        await forgetVersions(kit.db, post.id);
        await kit.db.sql`
          update posts_posts set title = '', body = '', deleted_at = coalesce(deleted_at, now())
          where id = ${post.id}
        `;
      }
      await kit.db.sql`
        update posts_comments set body = '', deleted_at = coalesce(deleted_at, now())
        where person_id = ${p}
          and post_id in (select id from posts_posts where post_type in ${kit.db.sql(gone)})
      `;
      await kit.db.sql`delete from posts_people where person_id = ${p}`;
      await kit.db.sql`delete from posts_access_asks where person_id = ${p}`;
    });

    // Every public post made here goes to the fediverse: new and changed ones to the writer's
    // followers and the site's group account, and gone ones (deleted, made private or switched
    // off) taken back. Looked at every few seconds, at most 50 posts at a time.
    kit.every(5000, async () => {
      // This copy's own posts (numbered with its mark) live here, whatever address it had
      // when they were made.
      await kit.db.sql`
        update posts_posts set home = ${kit.home}
        where home <> ${kit.home} and number ~ ('^' || (select mark from posts_numbering) || '[0-9]+$')`;
      const shared = sharedPublicly(kit.db, await closedGroups(kit.db, null));
      const rows = await kit.db.sql<(Row & { was: boolean | null; now_shown: boolean })[]>`
        select p.*, f.shown as was, ${shared} as now_shown
        from posts_posts p left join posts_federated f on f.post_id = p.id
        where p.home = ${kit.home}
          and (f.post_id is null or f.sent_updated <> p.updated_at or f.shown <> ${shared})
        order by p.updated_at limit 50`;
      for (const r of rows) {
        const name = await fediverseName(kit.db, r.owner_id);
        if (name !== null && r.now_shown) {
          const item = await fediverseItem(kit.db, kit.home, r);
          await kit.fediverse.publish(name, item, r.was !== true);
        } else if (name !== null && r.was === true) {
          await kit.fediverse.retract(name, `${kit.home}/posts/${r.number ?? r.id}`);
        }
        const marked = await kit.db.sql`
          update posts_federated set sent_updated = ${r.updated_at}, shown = ${r.now_shown}
          where post_id = ${r.id}`;
        if (marked.count === 0)
          await kit.db.sql`
            insert into posts_federated (post_id, sent_updated, shown)
            values (${r.id}, ${r.updated_at}, ${r.now_shown}) on conflict (post_id) do nothing`;
      }
    });

    router.get("/", async (c) => {
      const actor = await actorOf(kit.db, c);
      const v = await viewerOf(kit.db, actor);
      const canRead = allowed(actor, "posts.read-public");
      const q = (c.req.query("q") ?? "").trim().slice(0, 200);
      const resource = (c.req.query("resource") ?? "").trim().toLowerCase().slice(0, 50);
      let tag = (c.req.query("tag") ?? "").trim().toLowerCase().slice(0, 50);
      if (tag === "" && q.startsWith("#")) tag = q.slice(1).toLowerCase();
      // Everything but a tag or resource tag list is the old site's Search page.
      if (tag === "" && resource === "") return searchPage(c, kit, actor);
      let heading = "All posts";
      let posts: Post[] = [];
      if (canRead && resource !== "") {
        heading = `Resource: #${resource}`;
        posts = await postsWithResource(kit.db, v, resource);
      } else if (canRead && tag !== "") {
        heading = `#${tag}`;
        posts = await postsTagged(kit.db, v, tag);
      }
      // The old site's tag page (posts/index): it always says "Subjects" and offers a new
      // Subject, whatever the tag, then one result card per post.
      const signedIn = actor.personId !== null;
      const cards = await cardDataFor(kit.db, posts, signedIn, actor.personId);
      const here = new URL(c.req.url);
      const body = (
        <div class="search-page">
          <h1 class="center">
            <b>Subjects</b>
          </h1>
          <div class="tag-page-top">
            <a class="button button-main" href="/posts/new?type=subject">
              Add New subject
            </a>
          </div>
          <ResultCards
            posts={posts}
            cards={cards}
            signedIn={signedIn}
            back={`${here.pathname}${here.search}`}
          />
        </div>
      );
      return screen(c, kit, heading, body, { bare: true });
    });

    // A person's page: the old site's profile, which is their Wall.
    router.get("/by/:name", async (c) => {
      const person = await personNamed(kit.db, c.req.param("name"));
      if (person === null) return c.notFound();
      return c.redirect(`/posts/wall?uuid=${person.personId}`, 303);
    });

    // One picture, by its ID, if its post may be seen.
    router.get("/picture/:pictureId", async (c) => {
      const id = c.req.param("pictureId");
      if (!isId(id)) return c.notFound();
      const rows = await kit.db.sql<{ post_id: string; file_key: string }[]>`
        select post_id, file_key from posts_pictures where id = ${id}
      `;
      const row = rows[0];
      if (row === undefined) return c.notFound();
      const actor = await actorOf(kit.db, c);
      if ((await openPost(kit.db, actor, row.post_id, false)) === null) return c.notFound();
      const file = await kit.files.get(row.file_key);
      if (file === null) return c.notFound();
      return c.body(new Uint8Array(file.bytes), 200, {
        "content-type": file.type,
        "cache-control": "private, max-age=86400",
      });
    });

    // Keeps the pictures sent with a form. Gives back a problem to show, or null.
    const keepPictures = async (
      postId: string,
      form: Record<string, unknown>,
    ): Promise<string | null> => {
      const raw = form["pictures"];
      const files = (Array.isArray(raw) ? raw : [raw]).filter(
        (f): f is File => f instanceof File && f.size > 0,
      );
      if (files.length === 0) return null;
      const have = (await picturesOf(kit.db, postId)).length;
      let skipped = 0;
      for (const [i, f] of files.entries()) {
        if (have + i >= MAX_PICTURES || f.size > MAX_PICTURE_BYTES) {
          skipped += 1;
          continue;
        }
        const bytes = new Uint8Array(await f.arrayBuffer());
        const type = pictureType(bytes);
        if (type === null) {
          skipped += 1;
          continue;
        }
        const id = newId();
        const key = `posts/${postId}/${id}`;
        await kit.files.put(key, { bytes, type });
        await kit.db.sql`
          insert into posts_pictures (id, post_id, file_key, file_type)
          values (${id}, ${postId}, ${key}, ${type})
        `;
      }
      return skipped === 0
        ? null
        : `${skipped} picture(s) were left out: only JPEG or PNG, 5 MB each, ${MAX_PICTURES} per post.`;
    };

    // Saves who may see and edit a subject. Gives back names nobody goes by.
    const keepPeople = async (
      post: { id: string },
      form: Record<string, unknown>,
      isPrivate: boolean,
      isCurated: boolean,
    ): Promise<string[]> => {
      const see = await peopleNamed(kit.db, text(form, "see"));
      const editors = await peopleNamed(kit.db, text(form, "editors"));
      await kit.db.sql`
        update posts_posts set private = ${isPrivate}, curated = ${isCurated} where id = ${post.id}
      `;
      // A list left off the form (as when editing a post that is not private) stays as it was.
      if ("see" in form) await setPeople(kit.db, post.id, "see", see.ids);
      if ("editors" in form) await setPeople(kit.db, post.id, "edit", editors.ids);
      return [...see.unknown, ...editors.unknown];
    };

    const nameList = async (ids: string[]) =>
      (await Promise.all(ids.map((id) => nameOf(kit.db, id)))).filter((n) => n !== null).join(", ");

    // The post a new post goes under: the picked Subject or Problem, or the post it was asked
    // for from (Add Layer, the Add buttons on a post).
    const parentFor = async (actor: Actor, type: PostType, form: Record<string, unknown>) => {
      const pick =
        type === "layer"
          ? text(form, "parent")
          : type === "problem"
            ? text(form, "subject_id") || text(form, "parent")
            : type === "idea"
              ? text(form, "problem_id") || text(form, "parent") || text(form, "subject_id")
              : "";
      return pick === "" ? null : await openPost(kit.db, actor, pick, true);
    };

    const newPage = async (
      c: Context,
      type: PostType,
      parent: Post | null,
      values: FormValues,
      problem?: string,
      blocked?: string,
    ) => {
      const choices = await wikiChoices(kit.db);
      const actor = await actorOf(kit.db, c);
      const me =
        actor.personId === null ? undefined : ((await nameOf(kit.db, actor.personId)) ?? undefined);
      const heading = "Create Wiki Post";
      // Also post to (LNP47): the ticks start as they were on the person's last post that went out.
      const sharing = allowed(actor, "posts.share-out") && kit.social.places.length > 0;
      if (sharing && values.alsoTo === undefined && actor.personId !== null)
        values.alsoTo = await lastPicks(kit.db, actor.personId);
      return screen(
        c,
        kit,
        heading,
        <PostForm
          action="/posts/new"
          heading={heading}
          me={me}
          values={values}
          type={type}
          parent={parent}
          problem={problem === "" ? undefined : problem}
          blocked={blocked}
          subjects={choices.subjects}
          problems={choices.problems}
          places={sharing ? kit.social.places : []}
        />,
      );
    };

    // Names for the Add User search on the post form (the old site's get_users): people whose
    // name starts with the letters typed, for signed-in people only.
    // The night program on Tony's computer (LNP48): what waits for Facebook, Instagram and
    // LinkedIn, and what happened to each, with the key in the server's social-keys file.
    const nightKeyOk = (c: { req: { header(name: string): string | undefined } }): boolean => {
      const key = c.req.header("x-night-key") ?? "";
      return kit.social.nightKey.length >= 20 && key === kit.social.nightKey;
    };
    // Jolty, the mascot account (LNP50): one post a day, made the way the post form makes a
    // Social media post on Jolty's Wall, with Jolty's picture, and sent to every place.
    mountJolty(router, kit, async (joltyId, title, body, picture) => {
      const checked = await checkText(kit, title, body);
      if (!checked.ok) return { problem: checked.problem || "a word that is not allowed" };
      const id = newId();
      const ref = makeRef(kit.home, id);
      const made = await kit.db.sql<{ number: string }[]>`
        insert into posts_posts (id, home, owner_id, post_type, parent_id, title, body, number)
        values (${id}, ${ref.home}, ${joltyId}, 'social', ${null}, ${checked.title}, ${checked.body},
          (select mark from posts_numbering) || nextval('posts_own_numbers'))
        returning number
      `;
      const number = made[0]?.number ?? id;
      await saveTags(kit.db, id, "");
      await saveVersion(kit.db, id, checked.title, checked.body, joltyId);
      if (picture !== null) {
        const pictureId = newId();
        const key = `posts/${id}/${pictureId}`;
        await kit.files.put(key, picture);
        await kit.db.sql`
          insert into posts_pictures (id, post_id, file_key, file_type)
          values (${pictureId}, ${id}, ${key}, ${picture.type})
        `;
      }
      const jolty = { personId: joltyId, throughAssistant: false };
      await kit.events.emit("posts.created", jolty, ref, { title: checked.title, type: "social" });
      const post = { id, number, title: checked.title, body: checked.body };
      void shareOut(
        kit,
        post,
        kit.social.places.map((x) => x.platform),
      ).catch((e: unknown) =>
        console.log(`Jolty's Also post to stopped: ${String(e).slice(0, 200)}`),
      );
      return { number };
    });

    router.get("/night/waiting", async (c) => {
      if (!nightKeyOk(c)) return c.json({ ok: false, why: "wrong key" }, 403);
      return c.json({ ok: true, waiting: await waitingForNight(kit.db), home: kit.home });
    });
    router.get("/night/picture/:pictureId", async (c) => {
      if (!nightKeyOk(c)) return c.json({ ok: false, why: "wrong key" }, 403);
      const id = c.req.param("pictureId");
      const key = isId(id) ? await nightPictureKey(kit.db, id) : null;
      const file = key === null ? null : await kit.files.get(key);
      if (file === null) return c.notFound();
      return c.body(new Uint8Array(file.bytes), 200, {
        "content-type": file.type,
        "cache-control": "no-store",
      });
    });
    router.post("/night/done", async (c) => {
      if (!nightKeyOk(c)) return c.json({ ok: false, why: "wrong key" }, 403);
      let sent: unknown;
      try {
        sent = await c.req.json();
      } catch {
        return c.json({ ok: false, why: "not data" }, 400);
      }
      const one = (typeof sent === "object" && sent !== null ? sent : {}) as Record<
        string,
        unknown
      >;
      const id = typeof one["id"] === "string" ? one["id"] : "";
      const note = typeof one["note"] === "string" ? one["note"] : "";
      const link = typeof one["link"] === "string" ? one["link"] : "";
      if (id === "") return c.json({ ok: false, why: "no id" }, 400);
      const done = await markNight(kit.db, id, one["ok"] === true, note, link);
      return c.json({ ok: done, why: done ? "" : "not waiting" });
    });
    router.get("/people-names", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null) return c.json([], 403);
      const term = (c.req.query("term") ?? "").trim().toLowerCase();
      if (term.length < 2) return c.json([]);
      const found = await peopleMatching(kit.db, term);
      return c.json(
        found
          .filter((p) => p.name.toLowerCase().startsWith(term))
          .slice(0, 20)
          .map((p) => ({ name: p.name })),
      );
    });

    router.get("/new", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.create") || actor.personId === null)
        return c.redirect("/accounts/sign-in", 303);
      // The old site's ?post_type= (quick_share, social_media and the rest) works too.
      const oldType = Object.entries(OLD_TYPES).find(([, v]) => v === c.req.query("post_type"));
      const type = asType(c.req.query("type") ?? oldType?.[0] ?? "subject");
      const parent = await openPost(kit.db, actor, c.req.query("parent") ?? "", true);
      const values: FormValues = { title: "", body: "" };
      if (parent !== null && type === "problem") values.subjectId = parent.id;
      const wallOf = (c.req.query("uuid") ?? "").trim().slice(0, 60);
      if (type === "social" && wallOf !== actor.personId) values.wallOf = wallOf;
      if (parent !== null && type === "idea") {
        values.problemId = parent.type === "problem" ? parent.id : undefined;
        values.subjectId = parent.type === "subject" ? parent.id : (parent.parentId ?? undefined);
      }
      return newPage(c, type, parent, values);
    });

    router.post("/new", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.create") || actor.personId === null)
        return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody({ all: true });
      const title = text(form, "title");
      const body = text(form, "body");
      const type = asType(text(form, "type"));
      // Have and Want posts wait for the one-time check (it pops up on the form).
      if ((type === "have" || type === "want") && (await needsCheck(kit, actor.personId)))
        return c.redirect(`/posts/new?type=${type}`, 303);
      const parent = await parentFor(actor, type, form);
      const values: FormValues = {
        title,
        body: toPostHtml(body),
        tags: text(form, "tags"),
        resourceTags: text(form, "resource_tags"),
        subjectId: text(form, "subject_id") || undefined,
        problemId: text(form, "problem_id") || undefined,
        isPrivate: text(form, "private") === "yes",
        isCurated: text(form, "curated") === "yes",
        seeNames: text(form, "see"),
        editNames: text(form, "editors"),
        wallOf: type === "social" ? text(form, "uuid").trim().slice(0, 60) : undefined,
        lat: type === "geomaxing" ? text(form, "lat").trim().slice(0, 40) : undefined,
        long: type === "geomaxing" ? text(form, "long").trim().slice(0, 40) : undefined,
        alsoTo: allowed(actor, "posts.share-out") ? pickedPlatforms(form, kit.social.places) : [],
      };
      const again = (problem: string, blocked?: string) =>
        newPage(c, type, type === "layer" ? parent : null, values, problem, blocked);
      // Change it first (LNP54), under a post Yvonne wrote: the form, filled in, nothing saved.
      if (text(form, "first") === "look") {
        if (type === "problem") values.subjectId = parent?.id;
        if (type === "idea") values.problemId = parent?.id;
        return newPage(c, type, null, values);
      }
      const needs = NEEDS[type];
      if (needs !== null && parent === null)
        return again(type === "idea" ? "Please pick a Problem." : "Please pick a Subject.");
      if (needs !== null && needs !== "any" && parent?.type !== needs)
        return again(`${TYPE_NAMES[type]}s go under a ${TYPE_NAMES[needs]}.`);
      if (type === "layer" && parent !== null && parent.layersOff)
        return again("Adding layers to this post was turned off by the admins.");
      // A Geomaxing post needs its place picked on the map, with the old site's words.
      const place = type === "geomaxing" ? placeOf(values.lat ?? "", values.long ?? "") : null;
      if (type === "geomaxing" && place === null)
        return again(
          "Latitude cant be blank. Longitude cant be blank, please select a location on map for GeoMaxing post",
        );
      const checked = await checkText(kit, title, body);
      if (!checked.ok) return again(checked.problem, checked.blocked);
      const id = newId();
      // Token spots written while making the post become tokens, as when editing; the first
      // one opens next so its words can be written.
      const madeTokens: string[] = [];
      let withTokens = "";
      let last = 0;
      for (const m of checked.body.matchAll(NEW_TOKEN)) {
        const at = m.index ?? 0;
        const kind = (m[1] ?? "note") as (typeof TOKEN_KINDS)[number];
        const tokenId = await newToken(kit.db, id, actor.personId, kind);
        madeTokens.push(tokenId);
        withTokens += checked.body.slice(last, at) + `[[token:${tokenId}]]`;
        last = at + m[0].length;
      }
      checked.body = withTokens + checked.body.slice(last);
      const ref = makeRef(kit.home, id);
      const parentId = needs === null ? null : (parent?.id ?? null);
      const groupId = await actingGroup(kit.db, actor.personId);
      const made = await kit.db.sql<{ number: string }[]>`
        insert into posts_posts
          (id, home, owner_id, post_type, parent_id, layer_kind, title, body, group_id, number)
        values (${id}, ${ref.home}, ${actor.personId}, ${type}, ${parentId},
          ${null}, ${checked.title}, ${checked.body}, ${groupId}, (select mark from posts_numbering) || nextval('posts_own_numbers'))
        returning number
      `;
      const number = made[0]?.number ?? id;
      await saveTags(kit.db, id, values.tags ?? "");
      if (type === "idea" || type === "quick" || type === "social")
        await saveResourceTags(kit.db, id, values.resourceTags ?? "");
      if (place !== null)
        await kit.db.sql`
          update posts_posts set lat = ${place.lat}, long = ${place.long} where id = ${id}
        `;
      await saveVersion(kit.db, id, checked.title, checked.body, actor.personId);
      // A Social media post put on someone else's Wall: it shows there, and they are told.
      const wallOf = values.wallOf ?? "";
      const onWall = wallOf !== "" && wallOf !== actor.personId && (await nameOf(kit.db, wallOf));
      if (onWall) {
        await kit.db.sql`update posts_posts set posted_to = ${wallOf} where id = ${id}`;
        const myName = (await nameOf(kit.db, actor.personId)) ?? "Someone";
        await kit.events.emit("posts.notice", by(actor), ref, {
          to: wallOf,
          says: `${myName} created the Post on your wall. ${checked.title}`,
          topic: "wall",
          link: `/posts/${number}`,
        });
      }
      if (type === "subject")
        await keepPeople({ id }, form, values.isPrivate ?? false, values.isCurated ?? false);
      else if (type === "problem" || type === "idea")
        await kit.db.sql`
          update posts_posts set private = ${values.isPrivate ?? false},
            curated = ${values.isCurated ?? false} where id = ${id}
        `;
      const pictureProblem = type === "layer" ? null : await keepPictures(id, form);
      await kit.events.emit("posts.created", by(actor), ref, { title: checked.title, type });
      // Also post to (LNP47): after the page answers, never for private posts or layers.
      const goesOut = values.alsoTo ?? [];
      if (goesOut.length > 0 && type !== "layer" && (await anyoneMaySee(kit.db, id))) {
        const post = { id, number, title: checked.title, body: checked.body };
        void shareOut(kit, post, pickedPlatforms({ also_to: goesOut }, kit.social.places)).catch(
          (e: unknown) => console.log(`Also post to stopped: ${String(e).slice(0, 200)}`),
        );
      }
      if (parent !== null && parentId !== null) {
        const kind = type === "layer" ? "posts.layer-added" : "posts.child-added";
        await kit.events.emit(kind, by(actor), makeRef(parent.home, parent.id), {
          title: parent.title,
          link: `/posts/${number}`,
          what: type === "idea" ? "added an idea to" : "added a problem to",
        });
      }
      const note = pictureProblem === null ? "" : `?note=${encodeURIComponent(pictureProblem)}`;
      if (madeTokens[0] !== undefined) return c.redirect(`/tokens/${madeTokens[0]}`, 303);
      // Social media posts go back to the Wall they were put on, at the new post (old site).
      if (type === "social") {
        const wall = onWall ? `/posts/wall?uuid=${wallOf}` : "/posts/wall";
        return c.redirect(`${wall}#post-${id}`, 303);
      }
      return c.redirect(`/posts/${number}${note}`, 303);
    });

    // The old Activities page (activities/index, at /activities), headed Recent (Tony's name for
    // it; the old page itself showed an error). Tony, 12 Dec 2026: "just show what someone added,
    // any context like them replying to something or writing on an objective, and link to the
    // post", ideally to "that part of the page". So each of the 40 newest things done on the site
    // is one line: who, what, which post (a link to the new part), when, and the new words.
    router.get("/activities", async (c) => {
      const actor = await actorOf(kit.db, c);
      const me = actor.personId;
      if (me === null) return c.redirect("/accounts/sign-in", 303);
      const v = await viewerOf(kit.db, actor);
      type Item = {
        postId: string;
        personId: string;
        at: Date;
        what: string;
        label: string;
        words: string;
        to: string;
      };
      const made = await kit.db.sql<
        {
          id: string;
          owner_id: string;
          created_at: Date;
          post_type: string;
          parent_id: string | null;
          body: string;
        }[]
      >`
        select id, owner_id, created_at, post_type, parent_id, body from posts_posts p
        where deleted_at is null and ${seeable(kit.db, v)}
        order by created_at desc limit 40
      `;
      const said = await kit.db.sql<
        {
          id: string;
          post_id: string;
          person_id: string;
          at: Date;
          body: string;
          parent_id: string | null;
        }[]
      >`
        select id, post_id, person_id, at, body, parent_id from posts_comments
        where deleted_at is null and aid not in ('hidden', 'held') order by at desc limit 40
      `;
      const items: Item[] = [
        ...made.map((r) => {
          const t = asType(r.post_type);
          const child = r.parent_id !== null && (t === "idea" || t === "problem" || t === "layer");
          return {
            postId: child ? (r.parent_id ?? r.id) : r.id,
            personId: r.owner_id,
            at: r.created_at,
            what: child
              ? `added ${t === "idea" ? "an idea" : `a ${t}`} to`
              : `wrote a new ${TYPE_NAMES[t]}:`,
            label: `${TYPE_NAMES[t]} text`,
            words: r.body,
            to: r.id,
          };
        }),
        ...said.map((r) => ({
          postId: r.post_id,
          personId: r.person_id,
          at: r.at,
          what: r.parent_id === null ? "commented on" : "replied to a comment on",
          label: r.parent_id === null ? "Comment" : "Reply",
          words: r.body,
          to: `#entry-${r.id}`,
        })),
        ...(await recentEntries(kit.db, 40)).map((r) => ({
          postId: r.postId,
          personId: r.personId,
          at: r.at,
          what:
            r.kind === "objective"
              ? r.reply
                ? "replied to an objective on"
                : "wrote an objective on"
              : r.kind === "related"
                ? "added related content to"
                : "is interested in",
          label:
            r.kind === "objective" ? "Objective" : r.kind === "related" ? "Related Content" : "",
          words: r.body,
          to: `#entry-${r.id}`,
        })),
        ...(await recentEdits(kit.db, 40)).map((r) => {
          const changed = changedWords(r.oldTitle, r.title, r.oldBody, r.body);
          return {
            postId: r.postId,
            personId: r.personId,
            at: r.at,
            what: "edited",
            label: changed.label,
            words: changed.words,
            to: "",
          };
        }),
        ...(await recentShares(kit.db, 40)).map((r) => ({
          ...r,
          what: "shared",
          label: "",
          words: "",
          to: "",
        })),
      ].sort((x, y) => y.at.getTime() - x.at.getTime());
      const lines: Child[] = [];
      for (const it of items) {
        if (lines.length >= 40) break;
        const [post] = await postsByIds(kit.db, v, [it.postId]);
        if (post === undefined) continue;
        let href = `/posts/${post.number}${it.to.startsWith("#") ? it.to : ""}`;
        if (it.to !== "" && !it.to.startsWith("#") && it.to !== post.id) {
          const [made] = await postsByIds(kit.db, v, [it.to]);
          if (made !== undefined) href = `/posts/${made.number}`;
        }
        const who = (await nameOf(kit.db, it.personId)) ?? "A user";
        const words = textOf(it.words).trim();
        lines.push(
          <div class="card recent-item">
            <div class="activity-head">
              <span>
                <b>{who}</b> {it.what} <a href={href}>{post.title}</a>
              </span>
              <em>{activityTime(it.at)}</em>
            </div>
            {words === "" ? null : (
              <p class="recent-words">
                {it.label === "" ? null : <b>{it.label}: </b>}
                {words.length > 300 ? `${words.slice(0, 300)}...` : words}
              </p>
            )}
          </div>,
        );
      }
      const name = (await nameOf(kit.db, me)) ?? "";
      const body = (
        <div class="social-page">
          <div class="social-box">
            <div class="wall-row">
              {await profileSidebar(kit.db, me, me, "", name)}
              <div class="wall-main">
                <h1 class="center">
                  <b>Recent</b>
                </h1>
                {lines.length === 0 ? <p class="center meta">Nothing yet</p> : lines}
              </div>
            </div>
          </div>
        </div>
      );
      return screen(c, kit, "Recent", body, { bare: true });
    });

    // The old site's Wall (profile/wall, its profile page): the Feed, Fediverse and Wall tabs,
    // the profile sidebar, a wall search box, the person's posts (and posts others put on their
    // wall) 20 a page with Add New Post, then the posts they liked, shared, commented on and
    // flagged. ?uuid= picks the person (here, their ID); without it, the signed-in person's own.
    router.get("/wall", async (c) => {
      const actor = await actorOf(kit.db, c);
      const v = await viewerOf(kit.db, actor);
      const uuid = (c.req.query("uuid") ?? "").trim().slice(0, 60);
      const personId = uuid === "" ? actor.personId : uuid;
      if (personId === null) return c.redirect("/accounts/sign-in", 303);
      const name = await nameOf(kit.db, personId);
      if (name === null) return c.notFound();
      const q = (c.req.query("q") ?? "").trim().slice(0, 200);
      const like = `%${q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
      const page = Math.max(1, Math.min(1000, Number(c.req.query("page")) || 1));
      const rows = await kit.db.sql<Row[]>`
        select * from posts_posts p
        where deleted_at is null and not switched_off and post_type not in ('idea', 'layer')
          and (owner_id = ${personId} or posted_to = ${personId}) and ${seeable(kit.db, v)}
          and (${q === ""} or p.title ilike ${like} or p.body ilike ${like}
            or exists (select 1 from posts_tags t where t.post_id = p.id and t.tag ilike ${like}))
        order by created_at desc
      `;
      // On your own Wall, posts by people you blocked stay hidden, as on the old site.
      const blocked = uuid === "" ? await blockedIds(kit.db, personId) : [];
      const kept = rows.filter((r) => !blocked.includes(r.owner_id));
      const pages = Math.max(1, Math.ceil(kept.length / WALL_PAGE));
      const shown = kept.slice((page - 1) * WALL_PAGE, page * WALL_PAGE).map(fromRow);
      const query = (n: number) => {
        const s = new URLSearchParams();
        if (uuid !== "") s.set("uuid", uuid);
        if (q !== "") s.set("q", q);
        if (n > 1) s.set("page", String(n));
        const t = s.toString();
        return `/posts/wall${t === "" ? "" : `?${t}`}`;
      };
      const here = query(page);
      const commented = await kit.db.sql<{ post_id: string }[]>`
        select post_id from posts_comments where person_id = ${personId} and deleted_at is null
        group by post_id order by min(at) limit 100
      `;
      const sections: { title: string; icon: string; tone: string; posts: Post[] }[] = [
        {
          title: "Liked",
          icon: "heart",
          tone: "tone-danger",
          posts: await postsByIds(kit.db, v, await likedBy(kit.db, personId)),
        },
        {
          title: "Shared",
          icon: "share-alt",
          tone: "tone-success",
          posts: await postsByIds(kit.db, v, await sharedBy(kit.db, personId)),
        },
        {
          title: "Commented",
          icon: "comment",
          tone: "tone-main",
          posts: await postsByIds(
            kit.db,
            v,
            commented.map((r) => r.post_id),
          ),
        },
        // The old Wall looks for flags on flags here, so this list always stays empty.
        { title: "Flagged", icon: "flag", tone: "tone-warning", posts: [] },
      ];
      const addHref = `/posts/new?type=social${uuid === "" ? "" : `&uuid=${uuid}`}`;
      // Someone else's Wall says whose it is (LNP50e). Tony on Jolty's Wall: "it says "Your
      // Posts" at the top and asks me if I wanna add a new post."
      const theirs = uuid !== "" && uuid !== actor.personId;
      const note = c.req.query("note");
      const body = (
        <div class="social-page">
          {note === undefined ? null : <p class="notice">{note.slice(0, 300)}</p>}
          <SocialTabs on="wall" uuid={uuid} />
          <div class="social-box">
            <div class="wall-row">
              {await profileSidebar(kit.db, actor.personId, personId, uuid, name)}
              <div class="wall-main">
                <form class="card wall-search" method="get" action="/posts/wall">
                  <input
                    name="q"
                    type="text"
                    value={q}
                    placeholder="Search wall posts..."
                    aria-label="Search wall posts"
                  />
                  <button class="button button-main" type="submit" title="Search">
                    <Icon name="search" label="Search" />
                  </button>
                </form>
                <div class="card wall-card" id="content">
                  <div class="wall-card-head">
                    <h5>{theirs ? `${name}'s Posts` : "Your Posts"}</h5>
                    <a class="button button-main" href={addHref}>
                      <Icon name="plus-circle" />{" "}
                      {theirs ? `Post on ${name}'s Wall` : "Add New Post"}
                    </a>
                  </div>
                  <div class="wall-card-body">
                    {await listCards(kit, actor, shown, here)}
                    {kept.length === 0 ? (
                      <div class="wall-empty">
                        <span class="wall-empty-icon">
                          <Icon name="clipboard-list" />
                        </span>
                        <h5>
                          {theirs
                            ? `${name} hasn't posted anything yet`
                            : "You haven't posted anything yet"}
                        </h5>
                        <p class="meta">Share your thoughts with your community</p>
                      </div>
                    ) : null}
                    <Pager page={page} pages={pages} link={query} />
                  </div>
                </div>
                {await Promise.all(
                  sections.map(async (s) => (
                    <div class="card wall-card">
                      <div class="wall-card-head">
                        <h5>
                          <span class={s.tone}>
                            <Icon name={s.icon} />
                          </span>{" "}
                          {s.title} Posts
                        </h5>
                      </div>
                      <div class="wall-card-body">
                        {await listCards(kit, actor, s.posts, here)}
                        {s.posts.length === 0 ? (
                          <h6 class="wall-empty">
                            You haven't {s.title.toLowerCase()} any posts yet
                          </h6>
                        ) : null}
                      </div>
                    </div>
                  )),
                )}
              </div>
            </div>
          </div>
        </div>
      );
      return screen(c, kit, "Wall", body, { bare: true });
    });

    // The old site's Feed (profile/feed): the Friends Feed tab lists every public post but Ideas
    // and Layers, newest first, 10 a page, with a search box that opens the Wall. The Fediverse
    // tab (?tab=fediverse) shows the first five posts from people followed on other servers.
    // Feed choices: what this person wants in their Friends Feed.
    router.get("/feed/choices", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null) return c.redirect("/accounts/sign-in", 303);
      const f = await feedChoicesOf(kit.db, actor.personId);
      const hidden = new Set(f.hideVyybes);
      const body = (
        <div class="card feed-choices">
          <h1 class="center">Your Feed Choices</h1>
          <p>Pick what you want to see in your Friends Feed. Only you see these choices.</p>
          <form method="post" action="/posts/feed/choices">
            <label for="feed-longest">
              <b>Post length</b>
            </label>
            <select id="feed-longest" name="longest">
              {LONGEST_CHOICES.map(([n, label]) => (
                <option value={String(n)} selected={f.longest === n}>
                  {label}
                </option>
              ))}
              {LONGEST_CHOICES.some(([n]) => n === f.longest) ? null : (
                <option value={String(f.longest)} selected>
                  Up to {String(f.longest)} letters
                </option>
              )}
            </select>
            <fieldset class="feed-choice">
              <legend>Pictures</legend>
              {(
                [
                  ["all", "All posts"],
                  ["with", "Only posts with pictures"],
                  ["without", "Only text posts (no pictures)"],
                ] as const
              ).map(([value, label]) => (
                <label class="feed-radio">
                  <input
                    type="radio"
                    name="pictures"
                    value={value}
                    checked={f.pictures === value}
                  />{" "}
                  {label}
                </label>
              ))}
            </fieldset>
            <Field
              label="Only show posts with these tags (separated by commas; empty shows all)"
              name="only_tags"
              value={f.onlyTags.join(", ")}
            />
            <Field
              label="Hide posts with these tags (separated by commas)"
              name="hide_tags"
              value={f.hideTags.join(", ")}
            />
            <fieldset class="feed-choice">
              <legend>Hide posts that got a lot of these vyybes</legend>
              <label for="feed-hide-at">How many make it a lot</label>
              <select id="feed-hide-at" name="hide_at">
                {[1, 2, 3, 5, 10, 20].map((n) => (
                  <option value={String(n)} selected={f.hideAt === n}>
                    {String(n)} or more
                  </option>
                ))}
              </select>
              <div class="vyybe-list">
                {VYYBE_GROUPS.map((g) => (
                  <div class="vyybe-group">
                    <b>{g.title}</b>
                    {g.vyybes.map((x) => (
                      <label class="vyybe-choice">
                        <input
                          type="checkbox"
                          name="hide_vyybes"
                          value={x.key}
                          checked={hidden.has(x.key)}
                        />
                        <span class="vyybe-mark">{vyybeMark(x.key)}</span> <span>{x.name}</span>
                      </label>
                    ))}
                  </div>
                ))}
              </div>
            </fieldset>
            <div class="row">
              <Button label="Save" />
              <a class="button button-plain" href="/posts/feed">
                Back
              </a>
            </div>
          </form>
          <form method="post" action="/posts/feed/choices">
            <Hidden name="clear" value="yes" />
            <Button label="Show everything again" kind="plain" />
          </form>
        </div>
      );
      return screen(c, kit, "Your Feed Choices", body);
    });

    router.post("/feed/choices", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null) return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody({ all: true });
      const one = (k: string) => (typeof form[k] === "string" ? (form[k] as string) : "");
      const raw = form["hide_vyybes"];
      const vyybes = (Array.isArray(raw) ? raw : [raw]).map((x) => String(x ?? "")).join(",");
      await setFeedChoices(
        kit.db,
        actor.personId,
        one("clear") === "yes"
          ? { clear: "yes" }
          : {
              clear: "yes",
              longest: one("longest"),
              pictures: one("pictures"),
              only_tags: one("only_tags"),
              hide_tags: one("hide_tags"),
              hide_vyybes: vyybes,
              hide_at: one("hide_at"),
            },
      );
      return c.redirect("/posts/feed", 303);
    });

    router.get("/feed", async (c) => {
      const actor = await actorOf(kit.db, c);
      const v = await viewerOf(kit.db, actor);
      const uuid = (c.req.query("uuid") ?? "").trim().slice(0, 60);
      const personId = uuid === "" ? actor.personId : uuid;
      if (personId === null) return c.redirect("/accounts/sign-in", 303);
      const name = await nameOf(kit.db, personId);
      if (name === null) return c.notFound();
      const fedi = c.req.query("tab") === "fediverse";
      let pane;
      if (fedi) {
        const fediName = (await fediverseName(kit.db, personId)) ?? "";
        const { posts } = await kit.fediverse.feed(fediName, "", 1);
        const few = posts.slice(0, 5);
        const tools = new Map<string, Child>();
        const viewer = (await actorOf(kit.db, c)).personId;
        const tab = `${c.req.path}?${new URLSearchParams(c.req.query()).toString()}`;
        for (const p of few) tools.set(p.id, await farPostTools(kit, p.id, viewer, tab));
        pane = (
          <div class="feed-pane">
            <div class="card wall-search feed-search">
              <input type="text" placeholder="Search fediverse posts..." aria-label="Search" />
              <button class="button button-main" type="button" title="Search">
                <Icon name="search" label="Search" />
              </button>
            </div>
            <div class="feed-actions">
              <a class="button button-main" href="/fediverse" title="Follow user on Fediverse">
                <Icon name="bi-person-plus" /> Follow New User
              </a>
            </div>
            {few.length === 0 ? (
              <div class="wall-empty">
                <span class="wall-empty-icon">
                  <Icon name="globe" />
                </span>
                <p class="notice">No posts from the Fediverse yet.</p>
                <p class="meta">Follow users to see their federated posts</p>
              </div>
            ) : (
              <>
                {few.map((p) => (
                  <div class="card fedi-post" id={`post-${p.id}`}>
                    <h5>
                      <a href={p.url} target="_blank" rel="noopener noreferrer">
                        Subject: Post from Fediverse
                      </a>
                    </h5>
                    <div class="meta">
                      Author: <strong>@{p.author}</strong>
                      <br />
                      {dayMonthYear(p.published)}
                    </div>
                    <hr />
                    <div class="post-text" dangerouslySetInnerHTML={{ __html: p.content }} />
                    {p.hashtags.length === 0 ? null : (
                      <p class="fedi-tags">
                        {p.hashtags.map((t) => (
                          <a
                            class="pill fedi-tag"
                            href={`/fediverse/feed?search=${encodeURIComponent(`#${t}`)}`}
                          >
                            #{t}
                          </a>
                        ))}
                      </p>
                    )}
                    {tools.get(p.id)}
                  </div>
                ))}
                <p class="center">
                  <a class="button button-plain" href="/fediverse/feed">
                    View All Fediverse Posts
                  </a>
                </p>
              </>
            )}
          </div>
        );
      } else {
        const page = Math.max(1, Math.min(1000, Number(c.req.query("page")) || 1));
        const rows = await kit.db.sql<Row[]>`
          select * from posts_posts p
          where deleted_at is null and not switched_off and not private
            and post_type not in ('idea', 'layer')
            and ${seeable(kit.db, v)}
          order by created_at desc limit 1000
        `;
        const choices = await feedChoicesOf(kit.db, actor.personId);
        const kept = await byFeedChoices(kit.db, rows.map(fromRow), choices);
        const pages = Math.max(1, Math.ceil(kept.length / HAVE_PAGE));
        const shown = kept.slice((page - 1) * HAVE_PAGE, page * HAVE_PAGE);
        const link = (n: number) => {
          const s = new URLSearchParams();
          if (uuid !== "") s.set("uuid", uuid);
          if (n > 1) s.set("page", String(n));
          const t = s.toString();
          return `/posts/feed${t === "" ? "" : `?${t}`}`;
        };
        pane = (
          <div class="feed-pane">
            <form class="card wall-search feed-search" method="get" action="/posts/wall">
              <input name="q" type="text" placeholder="Search posts..." aria-label="Search posts" />
              <button class="button button-main" type="submit" title="Search">
                <Icon name="search" label="Search" />
              </button>
            </form>
            {actor.personId === null ? null : (
              <p class="feed-choices-line">
                <a class="button button-plain small" href="/posts/feed/choices">
                  <Icon name="bi-gear" /> Feed choices
                </a>
                {choicesOn(choices) ? (
                  <span class="meta">
                    {" "}
                    Your feed choices are hiding {String(rows.length - kept.length)} posts.
                  </span>
                ) : null}
              </p>
            )}
            <div id="content">
              {await listCards(kit, actor, shown, link(page))}
              {rows.length === 0 ? (
                <div class="wall-empty">
                  <span class="wall-empty-icon">
                    <Icon name="users" />
                  </span>
                  <h5>No posts from your friends yet</h5>
                  <p class="meta">Connect with friends to see their posts here</p>
                </div>
              ) : null}
              <Pager page={page} pages={pages} link={link} />
            </div>
          </div>
        );
      }
      const body = (
        <div class="social-page">
          <SocialTabs on={fedi ? "fediverse" : "feed"} uuid={uuid} />
          <div class="social-box">{pane}</div>
        </div>
      );
      return screen(c, kit, fedi ? "Fediverse" : "Feed", body, { bare: true });
    });

    // The old site's Have and Want pages (posts/have and posts/want): one person's Have or Want
    // posts, newest first, 10 a page, each shown as the old site's post list shows it. ?uuid=
    // picks the person (here, their ID); without it, the signed-in person's own.
    for (const kind of ["have", "want"] as const) {
      router.get(`/${kind}`, async (c) => {
        const actor = await actorOf(kit.db, c);
        const uuid = (c.req.query("uuid") ?? "").trim().slice(0, 60);
        const personId = uuid === "" ? actor.personId : uuid;
        if (personId === null) return c.redirect("/accounts/sign-in", 303);
        if (uuid !== "" && (await nameOf(kit.db, uuid)) === null) return c.notFound();
        const page = Math.max(1, Math.min(1000, Number(c.req.query("page")) || 1));
        const rows = await kit.db.sql<Row[]>`
          select * from posts_posts p
          where owner_id = ${personId} and post_type = ${kind} and deleted_at is null
            and ${seeable(kit.db, await viewerOf(kit.db, actor))}
          order by created_at desc
        `;
        const pages = Math.max(1, Math.ceil(rows.length / HAVE_PAGE));
        const shown = rows.slice((page - 1) * HAVE_PAGE, page * HAVE_PAGE).map(fromRow);
        const query = (n: number) => {
          const q = new URLSearchParams();
          if (uuid !== "") q.set("uuid", uuid);
          if (n > 1) q.set("page", String(n));
          const s = q.toString();
          return `/posts/${kind}${s === "" ? "" : `?${s}`}`;
        };
        const here = query(page);
        const cards = await listCards(kit, actor, shown, here);
        const body = (
          <div class="list-page">
            {uuid === "" ? (
              <div class="list-page-add">
                <a class="button button-main" href={`/posts/new?type=${kind}`}>
                  Add New Post
                </a>
              </div>
            ) : null}
            {cards}
            {rows.length === 0 ? <h5 class="center not-posted">Not posted yet</h5> : null}
            {pages > 1 ? (
              <nav class="pager">
                {page > 1 ? (
                  <>
                    <a href={query(1)}>&laquo; First</a> <a href={query(page - 1)}>&lsaquo; Prev</a>
                  </>
                ) : null}
                {Array.from({ length: pages }, (_, i) => i + 1).map((n) =>
                  n === page ? <span class="pager-here">{n}</span> : <a href={query(n)}>{n}</a>,
                )}
                {page < pages ? (
                  <>
                    <a href={query(page + 1)}>Next &rsaquo;</a>{" "}
                    <a href={query(pages)}>Last &raquo;</a>
                  </>
                ) : null}
              </nav>
            ) : null}
          </div>
        );
        return screen(c, kit, TYPE_NAMES[kind], body);
      });
    }

    // Every Geomaxing post someone may see, as pins on the map (the old site lists them all).
    const mapPins = async (actor: Actor, openId: string): Promise<Pin[]> => {
      const rows = await kit.db.sql<Row[]>`
        select * from posts_posts p
        where deleted_at is null and lat is not null and long is not null
          and ${seeable(kit.db, await viewerOf(kit.db, actor))}
        order by created_at
      `;
      return rows
        .map(fromRow)
        .map((p) => pinOf(p, p.id === openId))
        .filter((p) => p !== null);
    };

    // The old site's world map of Geomaxing posts (posts/geo_maxing_posts), from the map icon
    // in the top bar.
    router.get("/geo_maxing_posts", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.read-public")) return c.notFound();
      return screen(c, kit, "Map", <MapPage pins={await mapPins(actor, "")} />);
    });

    // The old All Subjects, All Problems, All Ideas and All Layers lists: every post of that
    // type in the old post list, with the old headings (All Subjects said "Idea", All Layers
    // said "Layout") and the old Back and Create buttons.
    const allLists: [string, PostType, string, string, string][] = [
      ["all_areas", "subject", "Idea", "/posts/new?type=subject", "Create Subject Post"],
      ["all_problems", "problem", "Problem", "/posts/new?type=problem", "Create Problem Post"],
      ["all_ideas", "idea", "Idea", "/posts/new?type=idea", "Create Idea Post"],
      ["all_layers", "layer", "Layout", "", ""],
    ];
    for (const [path, type, heading, create, createLabel] of allLists) {
      router.get(`/${path}`, async (c) => {
        const actor = await actorOf(kit.db, c);
        if (!allowed(actor, "posts.read-public")) return c.notFound();
        const rows = await kit.db.sql<Row[]>`
          select * from posts_posts p
          where deleted_at is null and not switched_off and post_type = ${type}
            and ${seeable(kit.db, await viewerOf(kit.db, actor))}
          order by created_at limit 1000
        `;
        const posts = rows.map(fromRow);
        const back = `/posts?post_type=${type === "layer" ? "layer" : "subject"}`;
        const body = (
          <div>
            <h1 class="center">
              <b>{heading}</b>
            </h1>
            <div class="toolbar">
              <a class="button button-main" href={back}>
                Back
              </a>
              {create === "" ? null : (
                <div class="toolbar-end">
                  <a class="button button-main" href={create}>
                    {createLabel}
                  </a>
                </div>
              )}
            </div>
            {posts.length === 0 ? (
              <h4 class="alert-box warning center">There are no {TYPE_NAMES[type]}s created yet</h4>
            ) : null}
            {await listCards(kit, actor, posts, `/posts/${path}`)}
          </div>
        );
        return screen(c, kit, heading, body);
      });
    }

    router.get("/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      const v = await viewerOf(kit.db, actor);
      const wanted = c.req.param("id");
      const post = await postById(kit.db, wanted);
      if (post === null || !allowed(actor, "posts.read-public")) return c.notFound();
      // The long ID still opens the post, but the address always shows the number.
      if (isId(wanted) && post.number !== wanted) {
        const query = new URL(c.req.url).search;
        return c.redirect(`/posts/${post.number}${query}`, 301);
      }
      // A layer is a full copy of its main post for one kind of voice or one group.
      const isLayer = post.type === "layer";
      const main = isLayer ? await postById(kit.db, post.parentId ?? "") : post;
      if (main === null) return c.notFound();
      const people = await peopleOf(kit.db, main.id);
      if (!(await canSee(kit.db, actor, post.id))) {
        const ids = [...new Set([main.ownerId, ...people.see, ...people.edit])];
        const seers = await namesFor(kit.db, ids);
        const refused = (
          <div class="card center">
            <p class="notice warning big-notice">
              Sorry but this post is private, would you like to request access?
            </p>
            <div class="row center-row">
              {ids.map((id) => (
                <a
                  class="person-chip"
                  href={`/posts/by/${encodeURIComponent(seers.get(id) ?? "")}`}
                >
                  <Icon name="user" /> {seers.get(id) ?? "someone"}
                </a>
              ))}
            </div>
          </div>
        );
        return screen(c, kit, "Private post", refused, { bare: true });
      }
      if (post.switchedOff || main.switchedOff) {
        const off = (
          <div class="card center">
            <p class="notice warning big-notice">
              This Page has been disabled by Admin, No activity is allowed
            </p>
          </div>
        );
        return screen(c, kit, main.title, off, { bare: true });
      }
      const myGroups = actor.personId === null ? [] : await groupsOf(kit.db, actor.personId);
      const groupKind = isLayer && (post.layerKind ?? "").startsWith("group-");
      const inGroup = myGroups.some((g) => `group-${g.id}` === post.layerKind);
      const canEdit =
        post.home === kit.home && editRight(actor, main, people.edit) && (!groupKind || inGroup);
      const canWrite = allowed(actor, "posts.create");
      const signedIn = actor.personId !== null;
      const trail = await trailOf(kit.db, main);
      const map = await mapAround(kit.db, v, main, trail);
      const pages = Math.max(1, Math.min(100, Number(c.req.query("comments") ?? "1") || 1));
      const comments = await commentsOf(kit.db, post.id, pages * COMMENT_PAGE, actor);
      const sections = await sectionsOf(kit.db, post.id);
      // Tasks on Idea and Subject posts (LNP45c).
      const tasks = TASK_POST_TYPES.includes(post.type)
        ? await postTasksSection(kit, actor, { id: post.id, ownerId: post.ownerId })
        : null;
      const allEntries = [...comments.entries, ...[...sections.values()].flat()];
      const versions = await versionsOf(kit.db, post.id);
      const tokens = await tokensOf(kit.db, post.id);
      const layers = await kit.db.sql<{ number: string; title: string }[]>`
        select coalesce(number, id) as number, title from posts_posts
        where parent_id = ${main.id} and post_type = 'layer' and deleted_at is null
        order by created_at
      `;
      const names = await namesFor(kit.db, [
        post.ownerId,
        ...allEntries.map((x) => x.personId),
        ...versions.map((x) => x.byId),
        ...people.edit,
        ...(actor.personId === null ? [] : [actor.personId]),
      ]);
      const groupIds = [
        ...(post.groupId === null ? [] : [post.groupId]),
        ...allEntries.flatMap((x) => (x.groupId === null ? [] : [x.groupId])),
      ];
      const gNames = await groupNames(kit.db, groupIds, actor);
      const summary = await summaryOf(kit.db, post.id, actor.personId);
      const counts = await scoreCounts(kit.db, post.id);
      const shares = await sharesOf(kit.db, post.id, actor.personId);
      const choices =
        actor.personId === null ? null : await trackChoices(kit.db, actor.personId, post.id);
      const flagged = await myItemFlags(kit.db, post.id, actor.personId);
      const flagCounts = await itemFlagCounts(kit.db, post.id);
      const asked = await myDeleteAsks(kit.db, post.id, actor.personId);
      const tags = await tagsOf(kit.db, post.id);
      const resources = await resourceTagsOf(kit.db, post.id);
      const pictures = await picturesOf(kit.db, post.id);
      // Where the post also went on social media, for its writer (LNP47).
      const sharedOut =
        actor.personId === post.ownerId && allowed(actor, "posts.share-out")
          ? await sharedOutOf(kit.db, post.id)
          : [];
      const blocked = c.req.query("blocked");
      const note = c.req.query("note");
      // A translation shown in place of the words, for this visit only.
      const lang = c.req.query("lang") ?? "";
      const tr = lang in LANGUAGES ? await translationOf(kit.db, post.id, lang) : null;
      const shownTr = tr !== null && (tr.saved || tr.askedBy === actor.personId) ? tr : null;
      const saved = await savedLanguages(kit.db, post.id);
      const me = actor.personId;
      const threadBase = { names, groupNames: gNames, me, canWrite };
      const upper = post.parentId === null ? null : await postById(kit.db, post.parentId);
      const upperAt = upper?.number ?? post.parentId ?? "";
      const backHref =
        post.type === "idea"
          ? `/posts/${upperAt}/ideas`
          : post.type === "problem"
            ? `/posts/${upperAt}/problems`
            : isLayer
              ? `/posts/${main.number}`
              : `/posts?type=${post.type}`;
      const shownTitle = shownTr === null ? post.title : shownTr.title;
      const shownBody = shownTr === null ? post.body : shownTr.body;
      // Problem, Layer, Have and Want pages use the old site's older post page, not the Subject
      // one (its show view). A layer shows its main post's title on top, then "Layer" and its own
      // title. Have and Want: Back to the search, only the writer's Edit, no Ideas, no Layers.
      const solo = post.type === "have" || post.type === "want" || post.type === "social";
      // Geomaxing posts use the older page too, with a Map button and no Ideas.
      const geo = post.type === "geomaxing";
      if (post.type === "problem" || isLayer || solo || geo) {
        const subject = trail.find((p) => p.type === "subject") ?? null;
        const older = (
          <>
            {blocked === undefined ? null : <BlockedWord word={blocked} feedback="/survey" />}
            {note === undefined ? null : <p class="notice">{note}</p>}
            <h1 class={`older-title kind-${main.type}`}>
              {main.private ? (
                <span title="Private Post">
                  <Icon name="lock" label="Private Post" />{" "}
                </span>
              ) : null}
              {isLayer ? main.title : shownTitle}
            </h1>
            {signedIn ? (
              <a class="older-points" href="#rate">
                {counts.total}
              </a>
            ) : (
              <span class="older-points">{counts.total}</span>
            )}
            <div class="card">
              <div class="toolbar">
                <a class="button button-main small" href={backHref}>
                  {post.type === "problem" ? "back" : "Back"}
                </a>
                {solo ? (
                  <div class="toolbar-end">
                    {signedIn && !post.editingOff && post.ownerId === actor.personId ? (
                      <a class="button button-main small" href={`/posts/${post.number}/edit`}>
                        Edit
                      </a>
                    ) : null}
                  </div>
                ) : (
                  <div class="toolbar-end">
                    {isLayer || geo ? null : (
                      <a class="older-ideas" href={`/posts/${post.number}/ideas`} title="Ideas">
                        <Icon name="idea-old" label="Ideas" />
                      </a>
                    )}
                    {post.home !== kit.home ? (
                      <a
                        class="button button-main small"
                        href={`${post.home}/posts/${post.number}`}
                        title="This post lives on another Needpedia instance"
                      >
                        See on {homeName(post.home)}
                      </a>
                    ) : !signedIn ? null : isLayer ? (
                      post.editingOff ? (
                        <span
                          class="button button-main small disabled"
                          title="Editing disabled by Admins"
                        >
                          Edit
                        </span>
                      ) : post.ownerId === actor.personId ? (
                        <a class="button button-main small" href={`/posts/${main.number}/edit`}>
                          Edit
                        </a>
                      ) : null
                    ) : main.editingOff ? (
                      <span
                        class="button button-main small disabled"
                        title="Editing disabled by Admins"
                      >
                        Edit
                      </span>
                    ) : canEdit ? (
                      <a class="button button-main small" href={`/posts/${post.number}/edit`}>
                        Edit
                      </a>
                    ) : null}
                    {!isLayer && post.lat !== null && post.long !== null ? (
                      <a class="button button-main small" href={`/posts/${post.number}/map`}>
                        Map
                      </a>
                    ) : null}
                    <LayerMenu main={main} onLayer={isLayer} layers={layers} />
                  </div>
                )}
              </div>
            </div>
            {solo ? null : isLayer ? (
              <h1 class="older-layer-head">Layer</h1>
            ) : geo ? (
              <div class="card"></div>
            ) : (
              <div class="card">
                {subject === null ? null : (
                  <>
                    <a href={`/posts/${subject.number}`} title={subject.title}>
                      {cut(subject.title, 30)}
                    </a>{" "}
                    &gt;{" "}
                  </>
                )}
                <a href={`/posts/${post.number}`} title={post.title}>
                  {cut(post.title, 30)}
                </a>
              </div>
            )}
            <div class="card">
              {isLayer ? (
                <div class="older-layer-title">
                  <h1>{shownTitle}</h1>
                  <a class="button button-main" href={`/posts/${post.number}/edit`}>
                    Edit Layer
                  </a>
                </div>
              ) : null}
              <div class="older-body">
                <TranslatedNotice
                  postId={post.number}
                  updatedAt={post.updatedAt}
                  shown={shownTr}
                  me={me}
                  lang={lang}
                  noAi={c.req.query("noai") === "yes"}
                />
                {shownBody === "" ? (
                  <p>No details provided</p>
                ) : (
                  <Body body={shownBody} tokens={tokens} />
                )}
              </div>
              <SharedOutLine rows={sharedOut} />
              <TranslatePicker postId={post.number} saved={saved} current={lang} />
              <div class="older-pictures">
                {pictures.map((p, i) => (
                  <img src={`/posts/picture/${p.id}`} alt={`Picture ${i + 1}`} loading="lazy" />
                ))}
              </div>
              {await userPostBar(kit, post, actor.personId, `/posts/${post.number}`)}
              {await fediverseCounts(kit, post)}
              <div class="older-actions">
                <ReportShare
                  postId={post.id}
                  summary={summary}
                  shares={shares}
                  signedIn={signedIn}
                  bare
                />
                {signedIn ? (
                  <>
                    <TrackButton postId={post.id} choices={choices} withRelated />
                    {canWrite ? (
                      <AddForm
                        action={`/posts/${post.number}/comment`}
                        label="Add Comment"
                        id="add-comment"
                      />
                    ) : null}
                  </>
                ) : null}
              </div>
              {tags.length === 0 ? null : (
                <p>
                  Tags:{" "}
                  {tags.map((t, i) => (
                    <>
                      {i === 0 ? "" : ", "}
                      <a href={`/posts?tag=${encodeURIComponent(t)}`}>#{t}</a>
                    </>
                  ))}
                </p>
              )}
              <h4 class="older-count" id="comments">
                {comments.all} Comments
              </h4>
              <Thread
                {...threadBase}
                entries={comments.entries}
                placeholder="Add Comment"
                flagged={flagged}
                flagCounts={flagCounts}
                canPutBack={comments.canPutBack}
                noAddBox
                urls={{
                  add: `/posts/${post.number}/comment`,
                  edit: (id) => `/posts/${post.number}/comment/${id}/edit`,
                  remove: (id) => `/posts/${post.number}/comment/${id}/delete`,
                  flag: (id) => `/reactions/${post.id}/item/comment/${id}`,
                  unflag: (id) => `/reactions/${post.id}/item/comment/${id}/unflag`,
                  putBack: (id) => `/groups/comments/${id}/put-back`,
                }}
              />
              {comments.total > pages * COMMENT_PAGE ? (
                <a class="load-more" href={`/posts/${post.number}?comments=${pages + 1}#comments`}>
                  Load more
                </a>
              ) : null}
            </div>
            {signedIn ? (
              <RatingModal
                postId={post.id}
                title={post.title}
                summary={summary}
                counts={counts.counts}
              />
            ) : null}
          </>
        );
        return screen(c, kit, post.title, older, { bare: true });
      }
      const body = (
        <>
          {blocked === undefined ? null : <BlockedWord word={blocked} feedback="/survey" />}
          {note === undefined ? null : <p class="notice">{note}</p>}
          {map === null || main.type === "subject" || main.type === "idea" ? null : (
            <div class="card slim">
              <ChainMap view={map} here={main.id} />
            </div>
          )}
          <div class="card">
            <div class="toolbar">
              <a class="button button-main small" href={backHref}>
                Back
              </a>
              <div class="toolbar-end">
                {post.type === "subject" ? (
                  <a class="icon-button" href={`/posts/${post.number}/problems`} title="Problems">
                    <Icon name="lightbulb" label="Problems" size="big" />
                  </a>
                ) : null}
                {post.home !== kit.home ? (
                  <a
                    class="button button-main small"
                    href={`${post.home}/posts/${post.number}`}
                    title="This post lives on another Needpedia instance"
                  >
                    See on {homeName(post.home)}
                  </a>
                ) : !signedIn ? null : main.editingOff ? (
                  <span
                    class="button button-main small disabled"
                    title="Editing disabled by Admins"
                  >
                    Edit
                  </span>
                ) : canEdit ? (
                  <a class="button button-main small" href={`/posts/${post.number}/edit`}>
                    Edit
                  </a>
                ) : null}
                <LayerMenu main={main} onLayer={isLayer} layers={layers} />
              </div>
            </div>
          </div>
          <div class="card">
            {signedIn ? (
              <a class="rating-title" href="#rate">
                <Icon name="sort" /> {counts.total} Points -{" "}
                {summary.average === null ? "0" : summary.average.toFixed(1)} Point Average
              </a>
            ) : (
              <span class="rating-title">
                <Icon name="sort" /> {counts.total} Points -{" "}
                {summary.average === null ? "0" : summary.average.toFixed(1)} Point Average
              </span>
            )}
            <h5 class="post-kind">
              {isLayer ? `${kindLabel(post)} of ${main.title}` : `${kindName(post.type)} Post`}
            </h5>
            <h1 class={main.type === "idea" ? "post-title" : `post-title kind-${main.type}`}>
              {main.private ? (
                <span title="Private Post">
                  <Icon name="lock" label="Private Post" />{" "}
                </span>
              ) : null}
              {titleize(shownTitle)}
            </h1>
            {post.type === "idea" ? (
              <h5 class="idea-trail">
                {trail
                  .filter((p) => p.type === "subject" || p.type === "problem")
                  .map((p) => (
                    <>
                      <a href={`/posts/${p.number}`} title={p.title}>
                        {titleize(cut(p.title, 30))}
                      </a>{" "}
                      -{" "}
                    </>
                  ))}
                <a href={`/posts/${post.number}`} title={post.title}>
                  {titleize(cut(post.title, 30))}
                </a>
              </h5>
            ) : null}
            {post.home === kit.home ? null : (
              <p class="group-label">
                From <a href={`${post.home}/posts/${post.number}`}>{homeName(post.home)}</a>,
                another Needpedia instance. Changes made there show up here.
              </p>
            )}
            {post.groupId === null || !gNames.has(post.groupId) ? null : (
              <p class="group-label">
                Posted by the group{" "}
                <a href={`/groups/${post.groupId}`}>{gNames.get(post.groupId)}</a>
              </p>
            )}
            <Pictures pictures={pictures} />
            <div class="post-box">
              <div class="post-box-head">
                {TOKEN_KINDS.map((k) => (
                  <span class="letter-button" title={`${TOKEN_NAMES[k]} Token`}>
                    <Letter letter={LETTERS[k] ?? "N"} />
                  </span>
                ))}
              </div>
              <div class="post-body">
                <TranslatedNotice
                  postId={post.number}
                  updatedAt={post.updatedAt}
                  shown={shownTr}
                  me={me}
                  lang={lang}
                  noAi={c.req.query("noai") === "yes"}
                />
                {shownBody === "" ? (
                  <p>No details provided</p>
                ) : (
                  <Body body={shownBody} tokens={tokens} />
                )}
              </div>
            </div>
            <SharedOutLine rows={sharedOut} />
            <TranslatePicker postId={post.number} saved={saved} current={lang} />
            {main.curated ? (
              <p>
                <strong>Authors and Editors:</strong>{" "}
                {[main.ownerId, ...people.edit.filter((id) => id !== main.ownerId)]
                  .map((id) => names.get(id) ?? "someone")
                  .join(", ")}
              </p>
            ) : null}
            <div class="tags-row">
              <strong>
                Tags:{" "}
                {tags.map((t, i) => (
                  <>
                    {i === 0 ? "" : ", "}
                    <a href={`/posts?tag=${encodeURIComponent(t)}`}>#{t}</a>
                  </>
                ))}
              </strong>
              {signedIn ? (
                <PreviousEditions
                  versions={versions}
                  names={names}
                  flagged={flagged}
                  asked={asked}
                  back={`/posts/${post.number}`}
                />
              ) : null}
            </div>
            {await userPostBar(kit, post, actor.personId, `/posts/${post.number}`)}
            {await fediverseCounts(kit, post)}
            <div class="post-actions">
              <ReportShare postId={post.id} summary={summary} shares={shares} signedIn={signedIn} />
              {signedIn ? (
                <>
                  <strong>Track Post:</strong>
                  <TrackButton
                    postId={post.id}
                    choices={choices}
                    withRelated={post.type !== "idea"}
                  />
                </>
              ) : null}
            </div>
            <SectionPanel
              {...threadBase}
              postId={post.id}
              kind="objective"
              entries={sections.get("objective") ?? []}
            />
            {tasks}
            <details class="section" id="resources" open={resources.length > 0}>
              <summary>
                <SectionTitle title="Resources:" />
              </summary>
              <div class="section-body">
                <h5 class="resource-line">
                  <span>
                    Resource Tags:{" "}
                    {resources.map((t, i) => (
                      <>
                        {i === 0 ? "" : ", "}
                        <a href={`/posts?resource=${encodeURIComponent(t)}`}>#{t}</a>
                      </>
                    ))}
                  </span>
                  {canWrite ? (
                    <a class="button button-main edit-resources" href="#resources-edit">
                      Edit
                    </a>
                  ) : null}
                </h5>
                {canWrite ? (
                  <form
                    class="resources-edit"
                    id="resources-edit"
                    method="post"
                    action={`/posts/${post.number}/resources`}
                  >
                    <p class="center">Edit Resource Tags (separated by commas)</p>
                    <Field
                      label="Resource Tags (separated by commas)"
                      name="resources"
                      value={resources.join(", ")}
                      quiet
                    />
                    <div class="row">
                      <Button label="Update" />
                      <a href="#resources">Cancel</a>
                    </div>
                  </form>
                ) : null}
              </div>
            </details>
            {KINDS.filter((k) => k !== "objective").map((k) => (
              <SectionPanel
                {...threadBase}
                postId={post.id}
                kind={k}
                entries={sections.get(k) ?? []}
              />
            ))}
            <details class="section" id="comments" open={comments.total > 0}>
              <summary>
                <SectionTitle title="Comments:" />
              </summary>
              <div class="section-body">
                <Thread
                  {...threadBase}
                  entries={comments.entries}
                  placeholder="Add Comment"
                  flagged={flagged}
                  flagCounts={flagCounts}
                  canPutBack={comments.canPutBack}
                  urls={{
                    add: `/posts/${post.number}/comment`,
                    edit: (id) => `/posts/${post.number}/comment/${id}/edit`,
                    remove: (id) => `/posts/${post.number}/comment/${id}/delete`,
                    flag: (id) => `/reactions/${post.id}/item/comment/${id}`,
                    unflag: (id) => `/reactions/${post.id}/item/comment/${id}/unflag`,
                    putBack: (id) => `/groups/comments/${id}/put-back`,
                  }}
                />
                {comments.total > pages * COMMENT_PAGE ? (
                  <a
                    class="load-more"
                    href={`/posts/${post.number}?comments=${pages + 1}#comments`}
                  >
                    Load more
                  </a>
                ) : null}
              </div>
            </details>
          </div>
          {signedIn ? (
            <RatingModal
              postId={post.id}
              title={post.title}
              summary={summary}
              counts={counts.counts}
            />
          ) : null}
        </>
      );
      return screen(c, kit, post.title, body, { bare: true });
    });

    // The Problems of a subject, or the Ideas of a problem: as on the old site, the Search page
    // set to that post type, highest rated first, public only, under that post.
    const childPage = (type: "problem" | "idea") =>
      router.get(`/:id/${type}s`, async (c) => {
        const actor = await actorOf(kit.db, c);
        const parent = await openPost(kit.db, actor, c.req.param("id"), false);
        const needs = type === "problem" ? "subject" : "problem";
        if (parent === null || parent.type !== needs) return c.notFound();
        const under = type === "problem" ? "subject_id" : "problem_id";
        return c.redirect(
          `/posts?post_type=${type}&sorted_by=Highest-Rated&access_type=Public&${under}=${parent.number}`,
          303,
        );
      });
    childPage("problem");
    childPage("idea");

    router.post("/:id/resources", async (c) => {
      const actor = await actorOf(kit.db, c);
      const post = await openPost(kit.db, actor, c.req.param("id"), true);
      if (post === null) return c.notFound();
      if (!allowed(actor, "posts.create")) return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody();
      const raw = text(form, "resources");
      if (raw.trim() !== "") {
        const checked = await kit.doorIn.takeIn(raw, "site");
        if (!checked.ok && checked.why === "banned-word")
          return c.redirect(blockedAt(post.number, checked.word, "resources"), 303);
      }
      await kit.db.sql`delete from posts_resource_tags where post_id = ${post.id}`;
      for (const t of resourceTagsIn(raw)) {
        await kit.db.sql`
          insert into posts_resource_tags (post_id, tag) values (${post.id}, ${t}) on conflict do nothing
        `;
      }
      return c.redirect(`/posts/${post.number}#resources`, 303);
    });

    router.post("/:id/translate", async (c) => {
      const actor = await actorOf(kit.db, c);
      const post = await openPost(kit.db, actor, c.req.param("id"), false);
      if (post === null) return c.notFound();
      const form = await c.req.parseBody();
      const lang = text(form, "lang");
      if (!(lang in LANGUAGES)) return c.redirect(`/posts/${post.number}`, 303);
      const shown = `/posts/${post.number}?lang=${lang}`;
      const have = await translationOf(kit.db, post.id, lang);
      const again = text(form, "again") === "yes";
      if (have !== null && (have.saved || have.askedBy === actor.personId) && !again)
        return c.redirect(shown, 303);
      if (actor.personId === null) return c.redirect(shown, 303);
      if (kit.ai === null) return c.redirect(`${shown}&noai=yes`, 303);
      const made = await translate(kit, post, lang);
      if (made === null) return c.redirect(shown, 303);
      // A retranslation of a saved one replaces it as a draft until someone confirms it.
      await kit.db
        .sql`delete from posts_translations where post_id = ${post.id} and lang = ${lang}`;
      await kit.db.sql`
        insert into posts_translations (post_id, lang, title, body, saved, asked_by)
        values (${post.id}, ${lang}, ${made.title}, ${made.body}, false, ${actor.personId})
      `;
      await kit.events.emit("posts.translated", by(actor), makeRef(post.home, post.id), {
        title: post.title,
        lang,
        cost: made.cost,
      });
      return c.redirect(shown, 303);
    });

    router.post("/:id/translation/:lang/save", async (c) => {
      const actor = await actorOf(kit.db, c);
      const post = await openPost(kit.db, actor, c.req.param("id"), false);
      const lang = c.req.param("lang");
      if (post === null || !(lang in LANGUAGES)) return c.notFound();
      if (actor.personId === null) return c.redirect("/accounts/sign-in", 303);
      await kit.db.sql`
        update posts_translations set saved = true
        where post_id = ${post.id} and lang = ${lang} and asked_by = ${actor.personId}
      `;
      return c.redirect(`/posts/${post.number}?lang=${lang}`, 303);
    });

    // Opens a post's layer of one kind, starting it as a copy of the main post if needed.
    // The old site's map for one Geomaxing post (posts/ID/map, its Map button): every pin,
    // centered on this post with its pin open.
    router.get("/:id/map", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.read-public")) return c.notFound();
      const post = await openPost(kit.db, actor, c.req.param("id"), false);
      if (post === null || post.lat === null || post.long === null) return c.notFound();
      if (c.req.param("id") !== post.number) return c.redirect(`/posts/${post.number}/map`, 301);
      const pins = await mapPins(actor, post.id);
      return screen(c, kit, "Map", <MapPage pins={pins} at={{ lat: post.lat, long: post.long }} />);
    });

    router.get("/:id/layer", async (c) => {
      const actor = await actorOf(kit.db, c);
      let main = await openPost(kit.db, actor, c.req.param("id"), false);
      if (main !== null && main.type === "layer")
        main = await openPost(kit.db, actor, main.parentId ?? "", false);
      if (main === null) return c.notFound();
      const kind = c.req.query("kind") ?? "main";
      if (kind === "main" || !isLayerKind(kind)) return c.redirect(`/posts/${main.number}`, 303);
      const rows = await kit.db.sql<Row[]>`
        select * from posts_posts
        where parent_id = ${main.id} and post_type = 'layer' and layer_kind = ${kind}
          and deleted_at is null
        order by created_at limit 1
      `;
      const found = rows[0];
      if (found !== undefined) return c.redirect(`/posts/${found.number}`, 303);
      if (!allowed(actor, "posts.create") || actor.personId === null)
        return c.redirect("/accounts/sign-in", 303);
      if (main.layersOff || main.switchedOff)
        return c.redirect(
          `/posts/${main.number}?note=${encodeURIComponent("Adding layers to this post was turned off by the admins.")}`,
          303,
        );
      if (kind.startsWith("group-")) {
        const mine = await groupsOf(kit.db, actor.personId);
        if (!mine.some((g) => `group-${g.id}` === kind))
          return c.redirect(`/posts/${main.number}`, 303);
      }
      const id = newId();
      const ref = makeRef(kit.home, id);
      const made = await kit.db.sql<{ number: string }[]>`
        insert into posts_posts
          (id, home, owner_id, post_type, parent_id, layer_kind, title, body, number)
        values (${id}, ${ref.home}, ${actor.personId}, 'layer', ${main.id}, ${kind},
          ${main.title}, ${main.body}, (select mark from posts_numbering) || nextval('posts_own_numbers'))
        returning number
      `;
      const number = made[0]?.number ?? id;
      await saveTags(kit.db, id, "");
      await saveVersion(kit.db, id, main.title, main.body, actor.personId);
      await kit.events.emit("posts.created", by(actor), ref, { title: main.title, type: "layer" });
      await kit.events.emit("posts.layer-added", by(actor), makeRef(main.home, main.id), {
        title: main.title,
        link: `/posts/${number}`,
      });
      return c.redirect(`/posts/${number}`, 303);
    });

    // What the edit page needs: the post, whether this person may edit, and the form values.
    const editing = async (actor: Actor, id: string) => {
      const post = await openPost(kit.db, actor, id, true);
      if (post === null) return null;
      const main = post.type === "layer" ? await postById(kit.db, post.parentId ?? "") : post;
      if (main === null) return null;
      const people = await peopleOf(kit.db, main.id);
      // A post that lives on another Needpedia instance is edited only there (LNP52), so no
      // edit is lost when that instance's next change arrives.
      const ok = post.home === kit.home && editRight(actor, main, people.edit);
      const owner = allowed(actor, "posts.choose-people", { ownerId: post.ownerId, members: [] });
      const values: FormValues = {
        title: post.title,
        body: post.body,
        tags: (await tagsOf(kit.db, post.id)).join(", "),
        resourceTags: (await resourceTagsOf(kit.db, post.id)).join(", "),
        isPrivate: post.private,
        isCurated: post.curated,
        seeNames: await nameList(people.see),
        editNames: await nameList(people.edit),
      };
      return { post, ok, owner, values };
    };

    const editPage = async (
      c: Context,
      e: NonNullable<Awaited<ReturnType<typeof editing>>>,
      values: FormValues,
      problem?: string,
      blocked?: string,
    ) => {
      const heading = `Edit ${kindName(e.post.type)} Post${e.post.private ? " (Private)" : ""}`;
      const page = (
        <PostForm
          action={`/posts/${e.post.number}/edit`}
          heading={heading}
          values={values}
          type={e.post.type}
          owner={e.owner}
          problem={problem}
          blocked={blocked}
          postId={e.post.number}
          tokens={await tokensOf(kit.db, e.post.id)}
          pictures={await picturesOf(kit.db, e.post.id)}
        />
      );
      return screen(c, kit, heading, page);
    };

    router.get("/:id/edit", async (c) => {
      const actor = await actorOf(kit.db, c);
      const e = await editing(actor, c.req.param("id"));
      if (e === null) return c.notFound();
      if (!e.ok)
        return c.redirect(
          actor.personId === null ? "/accounts/sign-in" : `/posts/${e.post.number}`,
          303,
        );
      return editPage(c, e, e.values);
    });

    // Saves new words over a post, keeping the old ones in the history.
    const change = async (
      actor: Actor,
      post: Post,
      title: string,
      body: string,
      kind: string,
      restoredFrom: string | null = null,
    ) => {
      const personId = actor.personId ?? "";
      await kit.db.sql`
        update posts_posts
        set title = ${title}, body = ${body}, updated_at = now(), edited_by = ${personId}
        where id = ${post.id}
      `;
      await saveVersion(kit.db, post.id, title, body, personId, restoredFrom);
      await kit.events.emit(kind, by(actor), makeRef(post.home, post.id), { title });
    };

    router.post("/:id/edit", async (c) => {
      const actor = await actorOf(kit.db, c);
      const e = await editing(actor, c.req.param("id"));
      if (e === null) return c.notFound();
      if (!e.ok || actor.personId === null) return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody({ all: true });
      const values: FormValues = {
        title: text(form, "title"),
        body: toPostHtml(text(form, "body")),
        tags: text(form, "tags"),
        resourceTags: text(form, "resource_tags"),
        isPrivate: e.post.private,
        isCurated: e.post.curated,
        seeNames: text(form, "see"),
        editNames: text(form, "editors"),
      };
      const checked = await checkText(kit, values.title, values.body);
      if (!checked.ok)
        return editPage(
          c,
          e,
          values,
          checked.problem === "" ? undefined : checked.problem,
          checked.blocked,
        );
      // New token spots become tokens; the first one opens next so its words can be written.
      const made: string[] = [];
      let newBody = "";
      let last = 0;
      for (const m of checked.body.matchAll(NEW_TOKEN)) {
        const at = m.index ?? 0;
        const kind = (m[1] ?? "note") as (typeof TOKEN_KINDS)[number];
        const id = await newToken(kit.db, e.post.id, actor.personId, kind);
        made.push(id);
        newBody += checked.body.slice(last, at) + `[[token:${id}]]`;
        last = at + m[0].length;
      }
      newBody += checked.body.slice(last);
      if (checked.title !== e.post.title || newBody !== e.post.body)
        await change(actor, e.post, checked.title, newBody, "posts.edited");
      await saveTags(kit.db, e.post.id, values.tags ?? "");
      if (e.post.type === "idea" || e.post.type === "quick" || e.post.type === "social")
        await saveResourceTags(kit.db, e.post.id, values.resourceTags ?? "");
      let unknown: string[] = [];
      if (e.post.type === "subject" && e.owner)
        unknown = await keepPeople(e.post, form, e.post.private, e.post.curated);
      const pictureProblem = e.post.type === "layer" ? null : await keepPictures(e.post.id, form);
      const notes = [
        ...(unknown.length === 0 ? [] : [`Nobody goes by: ${unknown.join(", ")}.`]),
        ...(pictureProblem === null ? [] : [pictureProblem]),
      ];
      const note = notes.length === 0 ? "" : `?note=${encodeURIComponent(notes.join(" "))}`;
      if (made[0] !== undefined) return c.redirect(`/tokens/${made[0]}`, 303);
      if (e.post.type === "social") return c.redirect(`/posts/wall#post-${e.post.id}`, 303);
      return c.redirect(`/posts/${e.post.number}${note}`, 303);
    });

    // A picture put inside the text with the editor's Picture button. Answers with its address.
    router.post("/:id/text-picture", async (c) => {
      const actor = await actorOf(kit.db, c);
      const e = await editing(actor, c.req.param("id"));
      if (e === null || !e.ok) return c.json({ problem: "You can't edit this post." }, 403);
      const form = await c.req.parseBody();
      const f = form["picture"];
      if (!(f instanceof File) || f.size === 0 || f.size > MAX_PICTURE_BYTES)
        return c.json({ problem: "Pictures can be JPEG or PNG, 5 MB at most." }, 400);
      const bytes = new Uint8Array(await f.arrayBuffer());
      const type = pictureType(bytes);
      if (type === null)
        return c.json({ problem: "Pictures can be JPEG or PNG, 5 MB at most." }, 400);
      const id = newId();
      const key = `posts/${e.post.id}/${id}`;
      await kit.files.put(key, { bytes, type });
      await kit.db.sql`
        insert into posts_pictures (id, post_id, file_key, file_type, in_text)
        values (${id}, ${e.post.id}, ${key}, ${type}, true)
      `;
      return c.json({ url: `/posts/picture/${id}` });
    });

    router.post("/:id/picture/:pictureId/delete", async (c) => {
      const actor = await actorOf(kit.db, c);
      const e = await editing(actor, c.req.param("id"));
      if (e === null) return c.notFound();
      if (!e.ok) return c.redirect(`/posts/${e.post.number}`, 303);
      const rows = await kit.db.sql<{ file_key: string }[]>`
        delete from posts_pictures where id = ${c.req.param("pictureId")} and post_id = ${e.post.id}
        returning file_key
      `;
      const key = rows[0]?.file_key;
      if (key !== undefined) await kit.files.remove(key);
      return c.redirect(`/posts/${e.post.number}/edit`, 303);
    });

    router.post("/:id/restore/:versionId", async (c) => {
      const actor = await actorOf(kit.db, c);
      const e = await editing(actor, c.req.param("id"));
      const version = await versionById(kit.db, c.req.param("versionId"));
      if (e === null || version === null || version.postId !== e.post.id) return c.notFound();
      if (!allowed(actor, "versions.restore") || actor.personId === null || !e.ok)
        return c.redirect("/accounts/sign-in", 303);
      await change(actor, e.post, version.title, version.body, "posts.restored", version.id);
      return c.redirect(`/posts/${e.post.number}`, 303);
    });

    router.post("/:id/comment", async (c) => {
      const actor = await actorOf(kit.db, c);
      const post = await openPost(kit.db, actor, c.req.param("id"), true);
      if (post === null) return c.notFound();
      if (!allowed(actor, "posts.create") || actor.personId === null)
        return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody();
      const checked = await kit.doorIn.takeIn(text(form, "body"), "site");
      if (!checked.ok) {
        if (checked.why === "banned-word")
          return c.redirect(blockedAt(post.number, checked.word, "comments"), 303);
        return c.redirect(`/posts/${post.number}#comments`, 303);
      }
      const parentRaw = text(form, "parent");
      let parentId: string | null = null;
      let parentGroup: string | null = null;
      if (isId(parentRaw)) {
        const found = await kit.db.sql<{ id: string; group_id: string | null }[]>`
          select id, group_id from posts_comments where id = ${parentRaw} and post_id = ${post.id}
        `;
        parentId = found[0]?.id ?? null;
        parentGroup = found[0]?.group_id ?? null;
      }
      const groupId = await speakingGroup(kit.db, actor.personId, post.groupId);
      // A group whose mod aid holds new comments in its space until it has read them.
      const holder =
        kit.ai === null ? null : await aidHolds(kit.db, [post.groupId, parentGroup], actor);
      await kit.db.sql`
        insert into posts_comments (id, post_id, person_id, body, parent_id, group_id, aid, aid_group)
        values (${newId()}, ${post.id}, ${actor.personId}, ${checked.text}, ${parentId}, ${groupId},
          ${holder === null ? "" : "held"}, ${holder})
      `;
      // As on the old site: the post's writer hears of a new comment; a reply goes to the
      // comment's writer, everyone else who replied to it, and the post's writer. A held
      // comment goes only to the post's writer until the mod aid lets it in.
      let to: string[] = [];
      if (parentId === null || holder !== null) to = [post.ownerId];
      else {
        const rows = await kit.db.sql<{ person_id: string }[]>`
          select person_id from posts_comments
          where (parent_id = ${parentId} or id = ${parentId}) and deleted_at is null
        `;
        to = [...rows.map((r) => r.person_id), post.ownerId];
      }
      const says = parentId === null ? "commented on your post" : "replied to a comment on post";
      const told = await commentNotices(actor, post, to, says);
      await kit.events.emit("posts.commented", by(actor), makeRef(post.home, post.id), {
        title: post.title,
        skip: told,
      });
      const back = listBack(text(form, "back"));
      if (back !== null) return c.redirect(`${back}#post-${post.id}`, 303);
      return c.redirect(`/posts/${post.number}#comments`, 303);
    });

    // Sends one notice to each person named, except the person acting. Returns who got one.
    const commentNotices = async (actor: Actor, post: Post, to: string[], says: string) => {
      const me = actor.personId;
      const people: string[] = [];
      for (const p of new Set(to))
        if (p !== me && p !== "" && (await personMaySee(kit.db, p, post.id))) people.push(p);
      if (people.length === 0) return people;
      const who = me === null ? "Someone" : ((await nameOf(kit.db, me)) ?? "Someone");
      for (const person of people) {
        await kit.events.emit("posts.notice", by(actor), makeRef(post.home, post.id), {
          to: person,
          says: `${who} ${says} ${post.title}`,
          link: `/posts/${post.number}#comments`,
        });
      }
      return people;
    };

    const ownComment = async (actor: Actor, postId: string, id: string) => {
      if (actor.personId === null || !isId(id)) return null;
      const rows = await kit.db.sql<{ id: string; person_id: string }[]>`
        select id, person_id from posts_comments
        where id = ${id} and post_id = ${postId} and deleted_at is null
      `;
      const row = rows[0];
      return row !== undefined && row.person_id === actor.personId ? row : null;
    };

    router.post("/:id/comment/:commentId/edit", async (c) => {
      const actor = await actorOf(kit.db, c);
      const post = await openPost(kit.db, actor, c.req.param("id"), true);
      if (post === null) return c.notFound();
      const row = await ownComment(actor, post.id, c.req.param("commentId"));
      if (row === null) return c.redirect(`/posts/${post.number}#comments`, 303);
      const form = await c.req.parseBody();
      const checked = await kit.doorIn.takeIn(text(form, "body"), "site");
      if (!checked.ok) {
        if (checked.why === "banned-word")
          return c.redirect(blockedAt(post.number, checked.word, "comments"), 303);
        return c.redirect(`/posts/${post.number}#comments`, 303);
      }
      await kit.db.sql`
        update posts_comments set body = ${checked.text}, edited_at = now() where id = ${row.id}
      `;
      postsChanged();
      // An edited comment in a holding group's space waits for its mod aid again.
      const place = await kit.db.sql<{ group_id: string | null; aid: string }[]>`
        select t.group_id, c.aid from posts_comments c
        left join posts_comments t on t.id = c.parent_id where c.id = ${row.id}
      `;
      const again =
        kit.ai === null || place[0]?.aid !== ""
          ? null
          : await aidHolds(kit.db, [post.groupId, place[0]?.group_id ?? null], actor);
      if (again !== null)
        await kit.db.sql`
          update posts_comments set aid = 'held', aid_group = ${again} where id = ${row.id}
        `;
      // As on the old site, people who replied to a comment hear when its writer edits it.
      const repliers = await kit.db.sql<{ person_id: string }[]>`
        select person_id from posts_comments where parent_id = ${row.id} and deleted_at is null
      `;
      await commentNotices(
        actor,
        post,
        repliers.map((r) => r.person_id),
        "edited his comment on which you replied",
      );
      const back = listBack(c.req.query("back") ?? "");
      if (back !== null) return c.redirect(`${back}#post-${post.id}`, 303);
      return c.redirect(`/posts/${post.number}#comments`, 303);
    });

    router.post("/:id/comment/:commentId/delete", async (c) => {
      const actor = await actorOf(kit.db, c);
      const post = await openPost(kit.db, actor, c.req.param("id"), true);
      if (post === null) return c.notFound();
      const row = await ownComment(actor, post.id, c.req.param("commentId"));
      if (row !== null) {
        await kit.db.sql`update posts_comments set deleted_at = now() where id = ${row.id}`;
        postsChanged();
      }
      const back = listBack(c.req.query("back") ?? "");
      if (back !== null) return c.redirect(`${back}#post-${post.id}`, 303);
      return c.redirect(`/posts/${post.number}#comments`, 303);
    });

    router.post("/:id/delete", async (c) => {
      const actor = await actorOf(kit.db, c);
      const post = await postById(kit.db, c.req.param("id"));
      if (post === null) return c.notFound();
      const holder = { ownerId: post.ownerId, members: [] };
      if (!allowed(actor, "posts.delete-own", holder))
        return c.redirect(`/posts/${post.number}`, 303);
      await deleteTree(kit.db, post, actor.personId ?? "");
      await kit.events.emit("posts.deleted", by(actor), makeRef(post.home, post.id), {
        title: post.title,
      });
      const form = await c.req.parseBody();
      return c.redirect(listBack(text(form, "back")) ?? "/posts", 303);
    });
  },
};

// A comment as the admin Comments list (the old dashboards/comment) shows it: the post it is
// on, who wrote it, its text and its times.
export type AdminComment = {
  id: string;
  postId: string;
  postNumber: string;
  postTitle: string;
  personId: string;
  body: string;
  at: Date;
  changedAt: Date;
};

// Every comment still there, newest first (or just one by its ID). At most 100000.
export async function adminComments(
  db: Database,
  id: string | null = null,
): Promise<AdminComment[]> {
  if (id !== null && !isId(id)) return [];
  const one = id === null ? db.sql`` : db.sql`and c.id = ${id}`;
  const rows = await db.sql<
    {
      id: string;
      post_id: string;
      number: string | null;
      title: string;
      person_id: string;
      body: string;
      at: Date;
      edited_at: Date | null;
    }[]
  >`
    select c.id, c.post_id, p.number, p.title, c.person_id, c.body, c.at, c.edited_at
    from posts_comments c join posts_posts p on p.id = c.post_id
    where c.deleted_at is null ${one}
    order by c.at desc, c.id limit 100000
  `;
  return rows.map((r) => ({
    id: r.id,
    postId: r.post_id,
    postNumber: r.number ?? r.post_id,
    postTitle: r.title,
    personId: r.person_id,
    body: r.body,
    at: r.at,
    changedAt: r.edited_at ?? r.at,
  }));
}
