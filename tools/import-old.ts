// Copies content from an old Needpedia (Rails) database into this copy: people, groups, posts
// (Subjects, Problems, Ideas, Layers, Quick Shares), tags, comments, points, likes, flags, old
// versions, delete requests, deletions (who deleted a post, and why), tokens and their replies,
// who may see private posts, tracking, Impacts, Tutorials, the User Survey, Time Gigs with
// their time credit, and the AI helper's chats, credits and prompts, friends, friend requests,
// blocks and messages.
// Safe to run again: every old record always gets the same ID here, so a second run updates
// what the first one made instead of making copies. Things made here are never removed.
// Pictures are copied afterwards by tools/import-pictures.ts (they live in Amazon storage).
// The admin history is copied by tools/import-admin-histories.ts.
// Use: OLD_DATABASE_URL=... NP_DATABASE_URL=... NP_PUBLIC_URL=... node tools/import-old.ts
import postgres from "postgres";
import { openDatabase } from "../src/core/db/offers.ts";
import { oldSiteId } from "../src/core/ids/offers.ts";
import { isOldSiteHash } from "../src/core/auth/bcrypt.ts";
import { cleanHtml, textOf, toPostHtml } from "../src/core/post-text/offers.ts";

const oldUrl = process.env["OLD_DATABASE_URL"] ?? "";
const newUrl = process.env["NP_DATABASE_URL"] ?? "";
const home = (process.env["NP_PUBLIC_URL"] ?? "").replace(/\/$/, "");
if (oldUrl === "" || newUrl === "" || home === "") {
  throw new Error(
    "Use: OLD_DATABASE_URL=... NP_DATABASE_URL=... NP_PUBLIC_URL=... node tools/import-old.ts",
  );
}

// The same old record always gets the same 26-letter ID here.
function idFor(kind: string, oldId: number | string): string {
  return oldSiteId(kind, oldId);
}

// Old token icons (a link to /post_tokens/KIND?id=NUMBER) become this copy's token marks.
function tokenMarks(html: string, tokenIds: Set<number>): string {
  return html.replace(
    /<a[^>]*href="\/post_tokens\/\w+\?id=(\d+)"[^>]*>[\s\S]*?<\/a>/gi,
    (_m, n: string) => (tokenIds.has(Number(n)) ? `[[token:${idFor("token", n)}]]` : ""),
  );
}

// Old formatted text kept formatted, cleaned the same way every saved post is.
function postHtml(html: string, tokenIds: Set<number>): string {
  return cleanHtml(tokenMarks(html, tokenIds));
}

// Old formatted text as plain words, for token replies (this copy keeps those as plain words).
function htmlToText(html: string, tokenIds: Set<number>): string {
  return textOf(cleanHtml(tokenMarks(html, tokenIds)));
}

// The old site's stored password, kept so people sign in with it here; email link if none.
function oldPassword(hash: string): string {
  return isOldSiteHash(hash) ? hash : "imported: sign in by email link";
}

const TYPES: Record<string, string> = {
  subject: "subject",
  // The old name for a Subject: the old site still shows them as Subjects (parent_subject).
  area: "subject",
  problem: "problem",
  idea: "idea",
  layer: "layer",
  quick_share: "quick",
  have: "have",
  want: "want",
  social_media: "social",
  geomaxing: "geomaxing",
};

// A place on the old map (posts marked geo_maxing): its latitude or longitude, or null.
function place(p: Row, key: "lat" | "long"): number | null {
  if (p["geo_maxing"] !== true || p["lat"] === null || p["long"] === null) return null;
  const n = Number(p[key]);
  return Number.isFinite(n) ? n : null;
}

type Row = Record<string, unknown>;
const num = (v: unknown): number => Number(v);
const str = (v: unknown): string => (v === null || v === undefined ? "" : String(v));

const old = postgres(oldUrl, { max: 1, onnotice: () => {} });
const db = openDatabase(newUrl);
const sql = db.sql;
const has = async (table: string): Promise<boolean> =>
  (await old`select 1 from pg_tables where schemaname = 'public' and tablename = ${table}`).length >
  0;
const rows = async (table: string, query: () => Promise<Row[]>): Promise<Row[]> =>
  (await has(table)) ? await query() : [];

const counts: Record<string, number> = {};
const add = (what: string, n = 1): void => {
  counts[what] = (counts[what] ?? 0) + n;
};

// People. Someone whose email already has an account here keeps that account.
const person = new Map<number, string>();
// Each person's About text (formatted, kept apart on the old site) and Location, for their About page.
const aboutOf = new Map<number, string>();
for (const r of await rows(
  "action_text_rich_texts",
  () =>
    old`select record_id, body from action_text_rich_texts where record_type = 'User' and name = 'about'`,
)) {
  aboutOf.set(num(r["record_id"]), str(r["body"]));
}
for (const u of await old`
  select id, uuid, email, encrypted_password, first_name, last_name, admin, master_admin, location,
    about, created_at, features
  from users order by id`) {
  const email = str(u["email"]).trim().toLowerCase();
  if (email === "") continue;
  const found = await sql<
    { person_id: string }[]
  >`select person_id from auth_logins where email = ${email}`;
  let pid = found[0]?.person_id ?? idFor("user", num(u["id"]));
  if (found.length === 0) {
    await sql`
      insert into auth_logins (person_id, email, password_hash)
      values (${pid}, ${email}, ${oldPassword(str(u["encrypted_password"]))})
      on conflict do nothing`;
    const again = await sql<
      { person_id: string }[]
    >`select person_id from auth_logins where email = ${email}`;
    pid = again[0]?.person_id ?? pid;
  }
  const named = await sql`select 1 from accounts_people where person_id = ${pid}`;
  if (named.length === 0) {
    const want =
      `${str(u["first_name"])} ${str(u["last_name"])}`.trim() || email.split("@")[0] || "person";
    let name = want;
    for (
      let n = 2;
      (await sql`select 1 from accounts_people where name = ${name}`).length > 0;
      n += 1
    ) {
      name = `${want} ${n}`;
    }
    await sql`insert into accounts_people (person_id, name) values (${pid}, ${name})`;
  }
  const about = toPostHtml(aboutOf.get(num(u["id"])) ?? str(u["about"]));
  await sql`
    update accounts_people set about = ${about}, location = ${str(u["location"]).slice(0, 255)},
      joined_at = ${u["created_at"] as Date}
    where person_id = ${pid} and joined_at is null`;
  if (str(u["uuid"]) !== "") {
    await sql`update accounts_people set old_uuid = ${str(u["uuid"])} where person_id = ${pid} and old_uuid is null`;
  }
  const level = u["master_admin"] === true ? "master_admin" : u["admin"] === true ? "admin" : null;
  if (level !== null) {
    await sql`insert into core_levels (person_id, level) values (${pid}, ${level}) on conflict do nothing`;
  }
  // The old Invite Friend switch, set one person at a time.
  const features = (u["features"] ?? {}) as Record<string, unknown>;
  if (features["invitable"] === true) {
    await sql`insert into accounts_features (person_id, feature) values (${pid}, 'invitable') on conflict do nothing`;
  }
  person.set(num(u["id"]), pid);
  add("people");
}
const who = (oldUserId: unknown): string | null => person.get(num(oldUserId)) ?? null;

// Groups and who is in them.
const groupIds = new Set<number>();
for (const g of await rows(
  "groups",
  () => old`select id, name, user_id, created_at, group_type from groups`,
)) {
  const owner = who(g["user_id"]);
  if (owner === null) continue;
  await sql`
    insert into groups_groups (id, name, about, owner_id, join_mode, created_at, layer_only)
    values (${idFor("group", num(g["id"]))}, ${str(g["name"]) || "Group"}, '', ${owner}, 'request',
      ${g["created_at"] as Date}, ${str(g["group_type"]) === "layer"})
    on conflict (id) do update set name = excluded.name, owner_id = excluded.owner_id,
      layer_only = excluded.layer_only`;
  groupIds.add(num(g["id"]));
  add("groups");
}
for (const m of await rows("memberships", () => old`select user_id, group_id from memberships`)) {
  const pid = who(m["user_id"]);
  if (pid === null || !groupIds.has(num(m["group_id"]))) continue;
  await sql`
    insert into groups_members (group_id, person_id, status)
    values (${idFor("group", num(m["group_id"]))}, ${pid}, 'member') on conflict do nothing`;
}
const groupOf = (v: unknown): string | null =>
  v !== null && groupIds.has(num(v)) ? idFor("group", num(v)) : null;

// Rich text kept beside records (post bodies, token replies).
const rich = new Map<string, string>();
for (const r of await rows(
  "action_text_rich_texts",
  () => old`select record_type, record_id, body from action_text_rich_texts where name = 'content'`,
)) {
  rich.set(`${str(r["record_type"])}:${num(r["record_id"])}`, str(r["body"]));
}

// The group page: each group's Content, which group a layer sits under, join requests,
// invitations, and the lines behind each group's bell.
for (const g of await rows("groups", () => old`select id, group_id from groups`)) {
  if (!groupIds.has(num(g["id"]))) continue;
  const about = htmlToText(rich.get(`Group:${num(g["id"])}`) ?? "", new Set());
  await sql`
    update groups_groups set about = ${about}, parent_id = ${groupOf(g["group_id"])}
    where id = ${idFor("group", num(g["id"]))}`;
}
for (const r of await rows(
  "requests",
  () => old`select user_id, group_id, status from requests order by id`,
)) {
  const pid = who(r["user_id"]);
  if (pid === null || !groupIds.has(num(r["group_id"]))) continue;
  const gid = idFor("group", num(r["group_id"]));
  const status =
    num(r["status"]) === 0 ? "requested" : num(r["status"]) === 2 ? "rejected" : "left";
  await sql`
    insert into groups_members (group_id, person_id, status) values (${gid}, ${pid}, ${status})
    on conflict (group_id, person_id) do update set status = excluded.status
    where groups_members.status <> 'member'`;
}
for (const v of await rows(
  "invitations",
  () => old`select user_id, group_id, status, created_at from invitations order by id`,
)) {
  const pid = who(v["user_id"]);
  if (pid === null || !groupIds.has(num(v["group_id"]))) continue;
  const status = ["pending", "accepted", "rejected"][num(v["status"])] ?? "pending";
  await sql`
    insert into groups_invites (group_id, person_id, status, at)
    values (${idFor("group", num(v["group_id"]))}, ${pid}, ${status}, ${v["created_at"] as Date})
    on conflict (group_id, person_id) do update set status = excluded.status, at = excluded.at`;
  add("group invitations");
}
const NOTICE_KINDS: Record<string, string> = {
  group_request: "asked",
  join_group: "joined",
  leave_group: "left",
};
for (const n of await rows(
  "notifications",
  () => old`select id, actor_id, notifiable_id, action, created_at from notifications
    where notifiable_type = 'Group' and action in ('group_request', 'join_group', 'leave_group')`,
)) {
  const pid = who(n["actor_id"]);
  const kind = NOTICE_KINDS[str(n["action"])];
  if (pid === null || kind === undefined || !groupIds.has(num(n["notifiable_id"]))) continue;
  await sql`
    insert into groups_notices (id, group_id, person_id, kind, at)
    values (${idFor("group-notice", num(n["id"]))}, ${idFor("group", num(n["notifiable_id"]))}, ${pid},
      ${kind}, ${n["created_at"] as Date})
    on conflict (id) do nothing`;
  add("group notices");
}

// Topics inside groups, and their replies. Their words are kept beside them as "body".
const topicBodies = new Map<number, string>();
for (const r of await rows(
  "action_text_rich_texts",
  () =>
    old`select record_id, body from action_text_rich_texts where record_type = 'Topic' and name = 'body'`,
)) {
  topicBodies.set(num(r["record_id"]), str(r["body"]));
}
const oldTopics = await rows(
  "topics",
  () =>
    old`select id, group_id, parent_id, user_id, created_at, updated_at from topics order by parent_id nulls first, id`,
);
const topicIds = new Set<number>();
for (const t of oldTopics) {
  const pid = who(t["user_id"]);
  if (pid === null || !groupIds.has(num(t["group_id"]))) continue;
  const parent =
    t["parent_id"] !== null && topicIds.has(num(t["parent_id"]))
      ? idFor("topic", num(t["parent_id"]))
      : null;
  if (t["parent_id"] !== null && parent === null) continue;
  const body = htmlToText(topicBodies.get(num(t["id"])) ?? "", new Set());
  await sql`
    insert into topics_topics (id, group_id, person_id, parent_id, body, at)
    values (${idFor("topic", num(t["id"]))}, ${idFor("group", num(t["group_id"]))}, ${pid}, ${parent}, ${body},
      ${t["created_at"] as Date})
    on conflict (id) do update set body = excluded.body`;
  topicIds.add(num(t["id"]));
  add("topics");
}

// Tasks inside groups, and the comments on them. Their pictures come with the picture import.
const PLACE = (v: unknown): string => str(v).slice(0, 100);
const taskIds = new Set<number>();
for (const t of await rows("tasks", () => old`select * from tasks order by id`)) {
  const pid = who(t["user_id"]);
  if (pid === null || !groupIds.has(num(t["group_id"]))) continue;
  const status = ["Available Tasks", "Under Progress", "Completed Tasks"].includes(str(t["status"]))
    ? str(t["status"])
    : "Available Tasks";
  const priority = ["Casual", "Pressing", "Urgent"].includes(str(t["priority"]))
    ? str(t["priority"])
    : "Casual";
  const hours = Math.min(999.99, Math.max(0.1, Number(t["hours"] ?? 1) || 1));
  const skills = Array.isArray(t["skills"])
    ? (t["skills"] as unknown[]).map(str).filter((x) => x !== "")
    : [];
  const lat = t["lat"] === null || t["lat"] === undefined ? null : Number(t["lat"]);
  const long = t["long"] === null || t["long"] === undefined ? null : Number(t["long"]);
  await sql`
    insert into task_cards_tasks (id, group_id, person_id, title, description, skills, city, region, country,
      postal_code, lat, long, status, priority, hours, assignee_id, check_back_date, created_at)
    values (${idFor("task", num(t["id"]))}, ${idFor("group", num(t["group_id"]))}, ${pid},
      ${str(t["title"]) || "Task"}, ${str(t["description"])}, ${skills}, ${PLACE(t["city"])}, ${PLACE(t["region"])},
      ${PLACE(t["country"])}, ${PLACE(t["postal_code"])}, ${lat}, ${long}, ${status}, ${priority}, ${hours},
      ${who(t["assignee_id"])}, ${(t["check_back_date"] as Date | null) ?? null}, ${t["created_at"] as Date})
    on conflict (id) do update set title = excluded.title, description = excluded.description,
      status = excluded.status, assignee_id = excluded.assignee_id`;
  taskIds.add(num(t["id"]));
  add("tasks");
}
for (const m of await rows(
  "comments",
  () => old`select id, user_id, commentable_id, body, created_at, updated_at from comments
    where commentable_type = 'Task' order by id`,
)) {
  const pid = who(m["user_id"]);
  if (pid === null || !taskIds.has(num(m["commentable_id"]))) continue;
  await sql`
    insert into task_cards_comments (id, task_id, person_id, body, at)
    values (${idFor("task-comment", num(m["id"]))}, ${idFor("task", num(m["commentable_id"]))}, ${pid},
      ${str(m["body"])}, ${m["created_at"] as Date})
    on conflict (id) do nothing`;
  add("task comments");
}

const tokenRows = await rows("post_tokens", () => old`select * from post_tokens order by id`);
const tokenIds = new Set(tokenRows.map((t) => num(t["id"])));

// Posts. Parents: a Problem sits under its Subject, an Idea under its Problem (or Subject),
// a Layer under the post it is a layer of.
const oldPosts = await old`select * from posts order by id`;
const kept = new Map<number, string>();
for (const p of oldPosts) {
  const type = TYPES[str(p["post_type"])];
  if (type === undefined) add(`not copied yet: ${str(p["post_type"]) || "no type"} posts`);
  else if (who(p["user_id"]) !== null) kept.set(num(p["id"]), type);
}
const postId = (v: unknown): string | null =>
  v !== null && v !== undefined && kept.has(num(v)) ? idFor("post", num(v)) : null;
for (const p of oldPosts) {
  const type = kept.get(num(p["id"]));
  if (type === undefined) continue;
  const parent =
    type === "problem"
      ? postId(p["subject_id"])
      : type === "idea"
        ? (postId(p["problem_id"]) ?? postId(p["subject_id"]))
        : type === "layer"
          ? postId(p["post_id"])
          : null;
  const body = postHtml(rich.get(`Post:${num(p["id"])}`) ?? "", tokenIds);
  await sql`
    insert into posts_posts (id, home, owner_id, post_type, parent_id, title, body, created_at, updated_at,
      deleted_at, private, curated, group_id, switched_off, editing_off, layers_off, old_number,
      number, restore_at, posted_to, lat, long)
    values (${idFor("post", num(p["id"]))}, ${home}, ${who(p["user_id"]) ?? ""}, ${type}, ${parent},
      ${str(p["title"])}, ${body}, ${p["created_at"] as Date}, ${p["updated_at"] as Date},
      ${(p["deleted_at"] as Date | null) ?? null}, ${p["private"] === true}, ${p["curated"] === true},
      ${groupOf(p["group_id"])}, ${p["disabled"] === true}, ${p["editing_disabled"] === true},
      ${p["layering_disabled"] === true}, ${num(p["id"])},
      ${String(num(p["id"]))}, ${(p["restore_at"] as Date | null | undefined) ?? null},
      ${who(p["posted_to_id"])}, ${place(p, "lat")}, ${place(p, "long")})
    on conflict (id) do update set post_type = excluded.post_type, parent_id = excluded.parent_id,
      title = excluded.title, body = excluded.body, updated_at = excluded.updated_at,
      deleted_at = case when posts_posts.purged_at is null then excluded.deleted_at
        else posts_posts.deleted_at end,
      restore_at = coalesce(excluded.restore_at, posts_posts.restore_at), private = excluded.private, curated = excluded.curated,
      group_id = excluded.group_id, switched_off = excluded.switched_off,
      editing_off = excluded.editing_off, layers_off = excluded.layers_off,
      old_number = excluded.old_number, number = excluded.number, posted_to = excluded.posted_to,
      lat = excluded.lat, long = excluded.long`;
  add(`${type} posts`);
}

// Deletions: each time an old post was deleted, who did it and the reason line.
for (const d of await rows(
  "deletions",
  () => old`select id, user_id, deletable_id, reason, created_at, updated_at from deletions
    where deletable_type = 'Post' order by id`,
)) {
  const pid = postId(d["deletable_id"]);
  const by = who(d["user_id"]);
  if (pid === null || by === null) continue;
  await sql`
    insert into posts_deletions (id, post_id, person_id, reason, at)
    values (${idFor("deletion", num(d["id"]))}, ${pid}, ${by}, ${str(d["reason"])},
      ${(d["created_at"] as Date | null) ?? (d["updated_at"] as Date | null) ?? new Date()})
    on conflict (id) do nothing`;
  add("deletions");
}

// Tags and resource tags.
for (const t of await rows(
  "taggings",
  () =>
    old`select g.taggable_id, g.context, t.name from taggings g join tags t on t.id = g.tag_id
      where g.taggable_type = 'Post'`,
)) {
  const pid = postId(t["taggable_id"]);
  const tag = str(t["name"]).trim();
  if (pid === null || tag === "") continue;
  if (str(t["context"]) === "resource_tags") {
    await sql`insert into posts_resource_tags (post_id, tag) values (${pid}, ${tag}) on conflict do nothing`;
  } else {
    await sql`insert into posts_tags (post_id, tag) values (${pid}, ${tag}) on conflict do nothing`;
  }
  add("tags");
}

// Comments on posts, with replies kept under the comment they answer.
const commentPost = new Map<number, string>();
for (const c of await old`select * from comments where commentable_type = 'Post' order by id`) {
  const pid = postId(c["commentable_id"]);
  const by = who(c["user_id"]);
  if (pid === null || by === null) continue;
  commentPost.set(num(c["id"]), pid);
  const parent = c["parent_id"] === null ? null : idFor("comment", num(c["parent_id"]));
  await sql`
    insert into posts_comments (id, post_id, person_id, body, at, parent_id, group_id)
    values (${idFor("comment", num(c["id"]))}, ${pid}, ${by}, ${str(c["body"])}, ${c["created_at"] as Date},
      ${parent}, ${groupOf(c["group_id"])})
    on conflict (id) do update set body = excluded.body`;
  add("comments");
}

// Points (0 to 5), the LOL button (old rating 6) and likes, one line per person per post.
const given = new Map<
  string,
  { post: string; by: string; score: number | null; lol: boolean; liked: boolean }
>();
const slot = (post: string, by: string) => {
  const key = `${post}:${by}`;
  const found = given.get(key) ?? { post, by, score: null, lol: false, liked: false };
  given.set(key, found);
  return found;
};
for (const r of await rows(
  "ratings",
  () =>
    old`select user_id, rating, rateable_id from ratings where rateable_type = 'Post' order by id`,
)) {
  const pid = postId(r["rateable_id"]);
  const by = who(r["user_id"]);
  if (pid === null || by === null) continue;
  const g = slot(pid, by);
  if (num(r["rating"]) === 6) g.lol = true;
  else if (num(r["rating"]) >= 0 && num(r["rating"]) <= 5) g.score = num(r["rating"]);
}
for (const l of await rows(
  "likes",
  () => old`select user_id, likeable_id from likes where likeable_type = 'Post'`,
)) {
  const pid = postId(l["likeable_id"]);
  const by = who(l["user_id"]);
  if (pid !== null && by !== null) slot(pid, by).liked = true;
}
for (const g of given.values()) {
  await sql`
    insert into reactions_given (post_id, person_id, score, lol, liked)
    values (${g.post}, ${g.by}, ${g.score}, ${g.lol}, ${g.liked})
    on conflict (post_id, person_id) do update set score = excluded.score, lol = excluded.lol,
      liked = excluded.liked`;
  add("points and likes");
}

// Old versions of post text.
const versionPost = new Map<number, string>();
for (const v of await rows("post_versions", () => old`select * from post_versions order by id`)) {
  const pid = postId(v["post_id"]);
  if (pid === null) continue;
  const post = oldPosts.find((p) => num(p["id"]) === num(v["post_id"]));
  const by = who(v["user_id"]) ?? who(post?.["user_id"]);
  if (by === null) continue;
  versionPost.set(num(v["id"]), pid);
  await sql`
    insert into versions_versions (id, post_id, title, body, by_id, at)
    values (${idFor("version", num(v["id"]))}, ${pid}, ${str(post?.["title"])},
      ${postHtml(str(v["content"]), tokenIds)}, ${by}, ${v["created_at"] as Date})
    on conflict (id) do update set body = excluded.body`;
  add("old versions");
}
for (const d of await rows(
  "deletion_requests",
  () => old`select * from deletion_requests order by id`,
)) {
  const by = who(d["user_id"]);
  if (by === null || !versionPost.has(num(d["post_version_id"]))) continue;
  await sql`
    insert into versions_delete_asks (id, version_id, person_id, reason, at)
    values (${idFor("delete-ask", num(d["id"]))}, ${idFor("version", num(d["post_version_id"]))}, ${by},
      ${str(d["reason"])}, ${d["created_at"] as Date})
    on conflict do nothing`;
  add("delete requests");
}

// Flags on posts, comments and versions.
for (const f of await rows("flags", () => old`select * from flags order by id`)) {
  const by = who(f["user_id"]);
  if (by === null) continue;
  const kind = str(f["flagable_type"]);
  const target = num(f["flagable_id"]);
  const fid = idFor("flag", num(f["id"]));
  if (kind === "Post" && postId(target) !== null) {
    await sql`
      insert into reactions_flags (id, post_id, person_id, reason, at)
      values (${fid}, ${postId(target)}, ${by}, ${str(f["reason"])}, ${f["created_at"] as Date})
      on conflict do nothing`;
  } else if (kind === "Comment" && commentPost.has(target)) {
    await sql`
      insert into reactions_item_flags (id, item_kind, item_id, post_id, person_id, reason, at)
      values (${fid}, 'comment', ${idFor("comment", target)}, ${commentPost.get(target) ?? ""}, ${by},
        ${str(f["reason"])}, ${f["created_at"] as Date})
      on conflict do nothing`;
  } else if (kind === "PostVersion" && versionPost.has(target)) {
    await sql`
      insert into reactions_item_flags (id, item_kind, item_id, post_id, person_id, reason, at)
      values (${fid}, 'version', ${idFor("version", target)}, ${versionPost.get(target) ?? ""}, ${by},
        ${str(f["reason"])}, ${f["created_at"] as Date})
      on conflict do nothing`;
  } else continue;
  add("flags");
}

// Tokens (notes, questions, debates) and the replies under them.
const tokenKind = new Map<number, string>();
for (const t of tokenRows) {
  const pid = postId(t["post_id"]);
  const by = who(t["user_id"]);
  const kind = str(t["post_token_type"]);
  if (pid === null || by === null || !["note", "question", "debate"].includes(kind)) continue;
  tokenKind.set(num(t["id"]), kind);
  await sql`
    insert into tokens_tokens (id, post_id, person_id, kind, body, at)
    values (${idFor("token", num(t["id"]))}, ${pid}, ${by}, ${kind}, ${str(t["content"])},
      ${t["created_at"] as Date})
    on conflict (id) do update set body = excluded.body`;
  add("tokens");
}
for (const r of await rows(
  "token_ans_debates",
  () => old`select * from token_ans_debates order by id`,
)) {
  const kind = tokenKind.get(num(r["post_token_id"]));
  const by = who(r["user_id"]);
  if (kind === undefined || by === null) continue;
  const said = str(r["debate_type"]);
  const side =
    kind !== "debate" ? "answer" : ["for", "against", "neutral"].includes(said) ? said : "neutral";
  const text = rich.get(`TokenAnsDebate:${num(r["id"])}`);
  await sql`
    insert into tokens_replies (id, token_id, person_id, side, body, at)
    values (${idFor("token-reply", num(r["id"]))}, ${idFor("token", num(r["post_token_id"]))}, ${by}, ${side},
      ${text === undefined ? str(r["content"]) : htmlToText(text, tokenIds)}, ${r["created_at"] as Date})
    on conflict (id) do update set body = excluded.body`;
  add("token replies");
}

// Who may see each private post, and who tracks which posts.
for (const u of await rows(
  "user_private_posts",
  () => old`select user_id, post_id from user_private_posts`,
)) {
  const pid = postId(u["post_id"]);
  const by = who(u["user_id"]);
  if (pid === null || by === null) continue;
  await sql`insert into posts_people (post_id, person_id, role) values (${pid}, ${by}, 'see') on conflict do nothing`;
}
for (const u of await rows(
  "user_posts",
  () => old`select user_id, post_id, created_at from user_posts`,
)) {
  const pid = postId(u["post_id"]);
  const by = who(u["user_id"]);
  if (pid === null || by === null) continue;
  const at = (u["created_at"] as Date | null) ?? new Date();
  await sql`
    insert into notifications_tracks (person_id, post_id, at) values (${by}, ${pid}, ${at})
    on conflict (person_id, post_id) do update set at = excluded.at`;
  add("tracking");
}
// Each person's Impacts (badges), and the site's Tutorials.
for (const i of await rows("impacts", () => old`select * from impacts order by id`)) {
  const by = who(i["user_id"]);
  if (by === null) continue;
  await sql`
    insert into impacts_items (id, person_id, badge, description, at)
    values (${idFor("impact", num(i["id"]))}, ${by}, ${str(i["badge"])}, ${str(i["description"])},
      ${i["created_at"] as Date})
    on conflict (id) do update set badge = excluded.badge, description = excluded.description`;
  add("impacts");
}
for (const t of await rows("tutorials", () => old`select * from tutorials order by id`)) {
  const html = rich.get(`Tutorial:${num(t["id"])}`) ?? str(t["content"]);
  await sql`
    insert into onboarding_tutorials (id, link, content, at)
    values (${idFor("tutorial", num(t["id"]))}, ${str(t["link"])}, ${cleanHtml(html)}, ${t["created_at"] as Date})
    on conflict (id) do update set link = excluded.link, content = excluded.content`;
  add("tutorials");
}
// The User Survey: questions, their answers to pick from, and what people said.
for (const q of await rows(
  "feedback_questions",
  () => old`select id, body, created_at from feedback_questions`,
)) {
  await sql`
    insert into survey_questions (id, body, created_at)
    values (${idFor("feedback-question", num(q["id"]))}, ${textOf(cleanHtml(str(q["body"])))}, ${q["created_at"] as Date})
    on conflict (id) do update set body = excluded.body`;
  add("survey questions");
}
for (const o of await rows(
  "feedback_question_options",
  () => old`select id, body, feedback_question_id, created_at from feedback_question_options`,
)) {
  await sql`
    insert into survey_options (id, question_id, body, created_at)
    values (${idFor("feedback-option", num(o["id"]))}, ${idFor("feedback-question", num(o["feedback_question_id"]))},
      ${textOf(cleanHtml(str(o["body"])))}, ${o["created_at"] as Date})
    on conflict (id) do update set body = excluded.body`;
}
for (const f of await rows("feedbacks", () => old`select id, user_id, created_at from feedbacks`)) {
  const by = who(f["user_id"]);
  if (by === null) continue;
  await sql`
    insert into survey_feedbacks (id, person_id, created_at)
    values (${idFor("feedback", num(f["id"]))}, ${by}, ${f["created_at"] as Date}) on conflict (id) do nothing`;
  add("survey answers");
}
for (const r of await rows(
  "feedback_responses",
  () => old`select r.id, r.feedback_id, r.feedback_question_id, r.feedback_question_option_id, r.comment, r.created_at
    from feedback_responses r join feedbacks f on f.id = r.feedback_id`,
)) {
  if (r["feedback_question_id"] === null || r["feedback_id"] === null) continue;
  const option = r["feedback_question_option_id"];
  await sql`
    insert into survey_answers (id, feedback_id, question_id, option_id, comment, created_at)
    select ${idFor("feedback-response", num(r["id"]))}, ${idFor("feedback", num(r["feedback_id"]))},
      ${idFor("feedback-question", num(r["feedback_question_id"]))},
      ${option === null ? null : idFor("feedback-option", num(option))}, ${str(r["comment"])}, ${r["created_at"] as Date}
    where exists (select 1 from survey_feedbacks where id = ${idFor("feedback", num(r["feedback_id"]))})
      and exists (select 1 from survey_questions where id = ${idFor("feedback-question", num(r["feedback_question_id"]))})
    on conflict (id) do nothing`;
}
// Time Gigs: the gigs, who accepted each, and every move of time credit.
const hasRich = await has("action_text_rich_texts");
const gigIds = new Set<number>();
for (const g of await rows(
  "gigs",
  () =>
    old`select id, user_id, title, area_tag, body, amount, status, disabled, created_at, updated_at from gigs`,
)) {
  const by = who(g["user_id"]);
  if (by === null) continue;
  let body = str(g["body"]);
  if (hasRich) {
    const rich = await old`select body from action_text_rich_texts
      where record_type = 'Gig' and record_id = ${num(g["id"])} and name = 'body' limit 1`;
    if (rich[0] !== undefined) body = str(rich[0]["body"]);
  }
  await sql`
    insert into bartering_gigs (id, person_id, title, area_tag, body, amount, status, disabled, created_at, updated_at)
    values (${idFor("gig", num(g["id"]))}, ${by}, ${str(g["title"])}, ${str(g["area_tag"])}, ${cleanHtml(body)},
      ${Number(g["amount"] ?? 0)}, ${str(g["status"]) || "pending"}, ${g["disabled"] === true},
      ${g["created_at"] as Date}, ${g["updated_at"] as Date})
    on conflict (id) do update set title = excluded.title, area_tag = excluded.area_tag, body = excluded.body,
      amount = excluded.amount, status = excluded.status, disabled = excluded.disabled`;
  gigIds.add(num(g["id"]));
  add("time gigs");
}
for (const w of await rows(
  "user_gigs",
  () => old`select user_id, gig_id, created_at from user_gigs`,
)) {
  const by = who(w["user_id"]);
  if (by === null || !gigIds.has(num(w["gig_id"]))) continue;
  await sql`
    insert into bartering_workers (gig_id, person_id, created_at)
    values (${idFor("gig", num(w["gig_id"]))}, ${by}, ${w["created_at"] as Date}) on conflict do nothing`;
}
for (const t of await rows(
  "transactions",
  () =>
    old`select id, recipient_id, actor_id, transaction_type, amount, gig_id, created_at from transactions`,
)) {
  const to = who(t["recipient_id"]);
  if (to === null) continue;
  const gig = t["gig_id"] === null ? null : num(t["gig_id"]);
  await sql`
    insert into bartering_credits (id, recipient_id, actor_id, kind, amount, gig_id, created_at)
    values (${idFor("transaction", num(t["id"]))}, ${to}, ${t["actor_id"] === null ? null : who(t["actor_id"])},
      ${str(t["transaction_type"]) || "default"}, ${Number(t["amount"] ?? 0)},
      ${gig !== null && gigIds.has(gig) ? idFor("gig", gig) : null}, ${t["created_at"] as Date})
    on conflict (id) do nothing`;
  add("time credit moves");
}
// The AI helper: each helper's instructions (every version), the chats people and visitors had
// with it, and the AI credits each person had left. Visitors' credits stay behind: the old site
// knew visitors by their internet address, which this copy does not use.
for (const p of await rows(
  "ai_prompts",
  () => old`select id, ai_type, description, version, active,
    coalesce(created_at, now()) as created_at from ai_prompts`,
)) {
  await sql`
    insert into assistants_prompts (id, helper, version, body, active, at)
    values (${idFor("ai-prompt", num(p["id"]))}, ${str(p["ai_type"])}, ${num(p["version"])},
      ${str(p["description"])}, ${p["active"] === true}, ${p["created_at"] as Date})
    on conflict do nothing`;
  add("AI prompts");
}
const chatIds = new Set<number>();
for (const t of await rows(
  "chat_threads",
  () => old`select t.id, t.title, t.last_message, t.user_id, t.assistant_name,
    coalesce(t.created_at, t.updated_at, now()) as created_at, coalesce(t.updated_at, t.created_at, now()) as updated_at,
    g.uuid as guest from chat_threads t left join guests g on g.id = t.guest_id`,
)) {
  const pid = t["user_id"] === null ? null : who(t["user_id"]);
  const guest = t["guest"] === null ? null : str(t["guest"]);
  if (pid === null && guest === null) continue;
  await sql`
    insert into assistants_threads (id, person_id, old_guest, assistant, title, last_message, created_at, updated_at)
    values (${idFor("chat-thread", num(t["id"]))}, ${pid}, ${pid === null ? guest : null},
      ${str(t["assistant_name"])}, ${str(t["title"]).slice(0, 300)}, ${str(t["last_message"])},
      ${t["created_at"] as Date}, ${t["updated_at"] as Date})
    on conflict (id) do update set title = excluded.title, last_message = excluded.last_message,
      updated_at = excluded.updated_at`;
  chatIds.add(num(t["id"]));
  add("AI chats");
}
for (const m of await rows(
  "chat_messages",
  () =>
    old`select id, chat_thread_id, role, content, ip_address,
    coalesce(created_at, updated_at, now()) as created_at from chat_messages order by id`,
)) {
  if (!chatIds.has(num(m["chat_thread_id"])) || str(m["content"]) === "") continue;
  await sql`
    insert into assistants_messages (id, thread_id, role, body, ip, at)
    values (${idFor("chat-message", num(m["id"]))}, ${idFor("chat-thread", num(m["chat_thread_id"]))},
      ${str(m["role"]) || "user"}, ${str(m["content"])}, ${str(m["ip_address"])}, ${m["created_at"] as Date})
    on conflict (id) do nothing`;
  add("AI chat messages");
}
for (const k of await rows(
  "ai_tokens",
  () => old`select distinct on (user_id) user_id, tokens_count from ai_tokens
    where user_id is not null order by user_id, id desc`,
)) {
  const pid = who(k["user_id"]);
  if (pid === null) continue;
  await sql`
    insert into assistants_credits (holder, credits) values (${`p${pid}`}, ${num(k["tokens_count"] ?? 0)})
    on conflict (holder) do nothing`;
  add("AI credit balances");
}

// Friends, friend requests, blocks, and private messages between two people.
const byUuid = new Map<string, string>();
for (const u of await rows("users", () => old`select id, uuid from users`)) {
  const pid = who(u["id"]);
  if (pid !== null && u["uuid"] !== null) byUuid.set(str(u["uuid"]), pid);
}
for (const f of await rows(
  "connections",
  () => old`select user_id, friend_id, created_at from connections order by id`,
)) {
  const a = who(f["user_id"]);
  const b = who(f["friend_id"]);
  if (a === null || b === null || a === b) continue;
  await sql`
    insert into messages_friends (person_id, friend_id, at) values (${a}, ${b}, ${f["created_at"] as Date})
    on conflict (person_id, friend_id) do nothing`;
  add("friendships");
}
for (const r of await rows(
  "connection_requests",
  () =>
    old`select id, user_id, message, status, "to", created_at from connection_requests order by id`,
)) {
  const asker = who(r["user_id"]);
  const target = byUuid.get(str(r["to"])) ?? null;
  if (asker === null || target === null) continue;
  const status = ["pending", "accepted", "rejected"].includes(str(r["status"]))
    ? str(r["status"])
    : "pending";
  await sql`
    insert into messages_requests (id, asker_id, target_id, note, status, at)
    values (${idFor("friend-request", num(r["id"]))}, ${asker}, ${target}, ${str(r["message"])}, ${status},
      ${r["created_at"] as Date})
    on conflict (id) do nothing`;
  add("friend requests");
}
for (const b of await rows(
  "blocked_users",
  () => old`select user_id, block_user_id, created_at from blocked_users order by id`,
)) {
  const a = who(b["user_id"]);
  const c = who(b["block_user_id"]);
  if (a === null || c === null) continue;
  await sql`
    insert into messages_blocks (person_id, blocked_id, at) values (${a}, ${c}, ${b["created_at"] as Date})
    on conflict (person_id, blocked_id) do nothing`;
  add("blocks");
}
const talks = new Set<number>();
for (const m of await rows(
  "user_conversations",
  () => old`select user_id, conversation_id, created_at from user_conversations order by id`,
)) {
  const pid = who(m["user_id"]);
  if (pid === null) continue;
  const cid = idFor("conversation", num(m["conversation_id"]));
  if (!talks.has(num(m["conversation_id"]))) {
    await sql`
      insert into messages_conversations (id, at) values (${cid}, ${m["created_at"] as Date})
      on conflict (id) do nothing`;
    talks.add(num(m["conversation_id"]));
    add("conversations");
  }
  await sql`
    insert into messages_members (conversation_id, person_id) values (${cid}, ${pid})
    on conflict (conversation_id, person_id) do nothing`;
}
for (const m of await rows(
  "messages",
  () =>
    old`select id, user_id, conversation_id, body, read_at, created_at from messages order by id`,
)) {
  const pid = who(m["user_id"]);
  if (pid === null || !talks.has(num(m["conversation_id"])) || str(m["body"]) === "") continue;
  await sql`
    insert into messages_items (id, conversation_id, person_id, body, at, read_at)
    values (${idFor("message", num(m["id"]))}, ${idFor("conversation", num(m["conversation_id"]))}, ${pid},
      ${str(m["body"])}, ${m["created_at"] as Date}, ${(m["read_at"] as Date | null) ?? null})
    on conflict (id) do nothing`;
  add("messages");
}

// The FAQs page's questions and answers. Many share one created time; the old site then
// showed them in the order they were made, so each gets its old number in thousandths.
const faqTime = (f: Row): Date => new Date((f["created_at"] as Date).getTime() + num(f["id"]));
for (const f of await rows(
  "faqs",
  () => old`select id, question, answer, created_at, updated_at from faqs order by id`,
)) {
  await sql`
    insert into site_pages_faqs (id, question, answer, created_at, updated_at)
    values (${idFor("faq", num(f["id"]))}, ${str(f["question"])}, ${cleanHtml(str(f["answer"]))},
      ${faqTime(f)}, ${f["updated_at"] as Date})
    on conflict (id) do update set created_at = excluded.created_at`;
  add("FAQs");
}

// Everyone here gets the one free credit the old site gave at sign-up, if they have none yet.
const freeCredits = await sql`
  insert into bartering_credits (id, recipient_id, actor_id, kind, amount)
  select 'c' || substr(md5(p.person_id), 1, 25), p.person_id, null, 'default', 1 from accounts_people p
  where not exists (select 1 from bartering_credits c where c.recipient_id = p.person_id)
  on conflict (id) do nothing`;
if (freeCredits.count > 0) add("free credits given", freeCredits.count);
const pics = await rows(
  "active_storage_attachments",
  () =>
    old`select count(*)::int as n from active_storage_attachments where record_type in ('Post', 'Gig', 'User')`,
);
if (num(pics[0]?.["n"] ?? 0) > 0) add("not copied yet: pictures", num(pics[0]?.["n"]));

console.log(
  "Imported: " +
    Object.entries(counts)
      .map(([k, v]) => `${v} ${k}`)
      .join(", "),
);
await old.end();
await db.close();
