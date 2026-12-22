// Room 20: Admin areas. As on needpedia.org's Admin Area: the Posts list (search with its
// private:, public:, curated:, quick_share: and all: words, columns to sort by, Deleted Posts,
// Upload of a CSV file), one post's page with Edit, Destroy and Restore, the New and Edit
// forms, a link to the banned terms, Flags (each with a look at what was flagged and a Destroy
// that removes it) and Deletion Requests (asks to delete an old version, with a Destroy).
import type { Context } from "hono";
import type { Child } from "hono/jsx";
import type { Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { actorOf, allowed, levelOf, setLevel, type Actor } from "../../core/permissions/offers.ts";
import { isId, makeRef, newId } from "../../core/ids/offers.ts";
import { toPostHtml } from "../../core/post-text/offers.ts";
import {
  Button,
  Check,
  Field,
  FileField,
  Icon,
  Modal,
  Select,
  TextArea,
} from "../../theme/offers.tsx";
import {
  adminMakePerson,
  adminSavePerson,
  canInvite,
  dropInvite,
  dropUser,
  everyone,
  invites,
  nameOf,
  personDetails,
  screen,
  setPersonComment,
  usersForAdmin,
} from "../accounts/offers.tsx";
import {
  ADMIN_ORDERS,
  PostText,
  PostTextBox,
  TYPES,
  adminComments,
  adminLinks,
  adminPost,
  adminPosts,
  adminSave,
  commentById,
  deleteTree,
  deletionsForAdmin,
  deletionById,
  deletionsOf,
  destroyTree,
  oldTypeOf,
  postById,
  postTitled,
  removeComment,
  removeDeletion,
  restoreTree,
  showOlderText,
  setSwitches,
  typeFromOld,
  type AdminPost,
  type Linked,
  type PostType,
} from "../posts/offers.tsx";
import { allOpenFlags, flagsOnPost, openFlagById, type AnyFlag } from "../reactions/offers.tsx";
import { dropGroupFlag, openGroupFlags } from "../groups/offers.tsx";
import { adminAnswer, adminAnswers, deleteAllAnswers, deleteAnswers } from "../survey/offers.tsx";
import {
  addBlockedIp,
  blockedIp,
  blockedIps,
  removeBlockedIp,
  saveBlockedIp,
} from "../moderation/offers.tsx";
import {
  dropFeedback,
  dropQuestion,
  feedbacksForAdmin,
  questionsForAdmin,
} from "../survey/offers.tsx";
import { receivingEnabled, setReceivingEnabled } from "../webhooks-api/offers.tsx";
import {
  destroyHowTo,
  destroyPreformattedMessage,
  howToById,
  howTos,
  preformattedMessageById,
  preformattedMessages,
  saveHowTo,
  savePreformattedMessage,
} from "../site-pages/offers.tsx";
import { impactById, impacts, removeImpact } from "../impacts/offers.tsx";
import { questionnaireById, questionnaires, removeQuestionnaire } from "../survey/offers.tsx";
import {
  addSetting,
  homeVideoById,
  homeVideos,
  removeHomeVideo,
  removeSetting,
  settingById,
  settings,
  writeSetting,
  type Setting,
} from "../site-pages/offers.tsx";
import { guestDetails, guests } from "../assistants/offers.tsx";
import {
  adminDestroyGig,
  adminDestroyUserGig,
  adminGigs,
  adminUserGig,
  adminUserGigs,
} from "../bartering/offers.tsx";
import { adminDropMember, adminGroups, adminMembers } from "../groups/offers.tsx";
import { adminDropItem, adminItems } from "../notifications/offers.tsx";
import { adminVersions } from "../versions/offers.tsx";
import { adminDropToken, adminTokens } from "../tokens/offers.tsx";
import { adminConnections, adminDropConnection } from "../messages/offers.tsx";
import {
  addEmailTemplate,
  emailTemplate,
  emailTemplates,
  removeEmailTemplate,
  saveEmailTemplate,
} from "../email-wording/offers.tsx";
import {
  addAdminNotice,
  adminNotice,
  adminNotices,
  removeAdminNotice,
  saveAdminNotice,
} from "../notifications/offers.tsx";
import {
  addWebhookConfiguration,
  removeWebhookConfiguration,
  saveWebhookConfiguration,
  webhookConfiguration,
  webhookConfigurations,
} from "../webhooks-api/offers.tsx";

// What a flag can be on: a post, a comment or old version inside one, or a group.
type FlagKind = AnyFlag["kind"] | "group";
import {
  deleteAskById,
  deleteAsks,
  historyOf,
  removeVersion,
  versionById,
} from "../versions/offers.tsx";
import { announcementsForAdmin, dropAnnouncement } from "../notifications/offers.tsx";
import {
  TOKEN_NAMES,
  addReply,
  allReplies,
  removeReply,
  replyById,
  writeReply,
  type AdminReply,
} from "../tokens/offers.tsx";

// The old admin pages showed each record's number; records here have long IDs, so the first
// eight letters stand in for it.
function short(id: string): string {
  return id.slice(0, 8);
}

// The first words of a longer text, as the old admin lists cut it.
function cut(text: string, most = 50): string {
  const plain = text
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return plain.length > most ? `${plain.slice(0, most - 3)}...` : plain;
}

// What a flag is on, as the old admin pages named it: the post's title, or Comment # and
// PostVersion # with the number.
function flaggedName(kind: FlagKind, itemId: string, title: string): string {
  if (kind === "post" || kind === "group") return title;
  return `${kind === "comment" ? "Comment" : "PostVersion"} #${short(itemId)}`;
}

// Up and down arrows beside the sorted heading, and the Prev and Next marks.
const ARROWS = [9650, 9660, 8249, 8250].map((n, i) => (i < 2 ? " " : "") + String.fromCharCode(n));

// The words the old search box takes before the search, to show only some posts.
const FILTERS = ["private", "public", "curated", "quick_share", "all"];

// A time as the old admin pages wrote it: December 2, 2026 10:01 AM.
function adminTime(d: Date | null): string {
  if (d === null) return "";
  const month = d.toLocaleString("en-US", { month: "long", timeZone: "UTC" });
  const h = d.getUTCHours();
  const minutes = String(d.getUTCMinutes()).padStart(2, "0");
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${month} ${d.getUTCDate()}, ${d.getUTCFullYear()} ${hour}:${minutes} ${h < 12 ? "AM" : "PM"}`;
}

// The Items per page the old search form took: 10, 20, 50 or 100, 10 by default.
function perOf(value: string | undefined): number {
  const n = Number(value);
  return [10, 20, 50, 100].includes(n) ? n : 10;
}

// The history items inside the From and To dates, as the old search form filtered them.
function inDates<T extends { at: Date }>(items: T[], from: string, to: string): T[] {
  const start = from === "" ? null : new Date(`${from}T00:00:00.000Z`);
  const end = to === "" ? null : new Date(`${to}T23:59:59.999Z`);
  return items.filter((i) => {
    if (start !== null && i.at < start) return false;
    if (end !== null && i.at > end) return false;
    return true;
  });
}

// "2 deletions", "1 comment", as the old list counts things.
function count(n: number, one: string): string {
  return `${n} ${n === 1 ? one : `${one}s`}`;
}

// A note at the top of a page, such as "Post was successfully updated."
function Note(props: { text: string | undefined }) {
  if (props.text === undefined || props.text === "") return null;
  return (
    <p class="notice" role="alert">
      {props.text.slice(0, 300)}
    </p>
  );
}

function withNote(path: string, text: string): string {
  return `${path}${path.includes("?") ? "&" : "?"}note=${encodeURIComponent(text)}`;
}

// Read one CSV file: rows of cells, quotes allowed around cells with commas or line breaks.
function csvRows(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i] ?? "";
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      out.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    out.push(row);
  }
  return out.filter((r) => r.some((c) => c.trim() !== ""));
}

function OneLink(props: { post: Linked | null }) {
  if (props.post === null) return null;
  return <a href={`/admin/posts/${props.post.number}`}>{props.post.title}</a>;
}

function ManyLinks(props: { posts: Linked[] }) {
  if (props.posts.length === 0) return <>None</>;
  return (
    <ul class="admin-many">
      {props.posts.map((p) => (
        <li>
          <a href={`/admin/posts/${p.number}`}>{p.title}</a>
        </li>
      ))}
    </ul>
  );
}

// A small table of things on a post (comments, flags, deletions), each with who wrote it.
function SmallTable(props: { rows: { personId: string; text: string }[]; head: string }) {
  if (props.rows.length === 0) return <>None</>;
  return (
    <table class="old-table admin-small">
      <thead>
        <tr>
          <th>User</th>
          <th>{props.head}</th>
        </tr>
      </thead>
      <tbody>
        {props.rows.map((r) => (
          <tr>
            <td>{r.personId}</td>
            <td>{r.text}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// The Master Admin Area's links: first what only master admins have (on needpedia.org, the
// master_admin section: the AI helper, the record of what admins did, the site's settings and
// front page words), then the lists the Admin Area has too. Links use the old addresses.
const MASTER_ONLY: [string, string, string][] = [
  [
    "Activity",
    "/master_admin/activity",
    "People on the site right now, how busy the server is, the old site's visitors, and alerts.",
  ],
  [
    "Servers",
    "/network",
    "The servers this site is connected with: connect, part, remove, or cut one off at once.",
  ],
  ["Admin Histories", "/master_admin/admin_histories", "What every admin did, old site and new."],
  ["AI Conversations", "/master_admin/chat_threads", "Every chat with the AI helper."],
  [
    "AI Histories",
    "/master_admin/user_ai_histories/show",
    "One person's chats with the AI helper.",
  ],
  [
    "AI Prompts",
    "/master_admin/ai_prompts",
    "Yvonne's instructions and the parts for who she talks to, every version kept.",
  ],
  [
    "Yvonne's knowledge",
    "/assistants/knowledge",
    "What Yvonne is given when it fits a question: pasted guides and posts.",
  ],
  [
    "Yvonne's log",
    "/assistants/yvonne-log",
    "What Yvonne noticed in chats, posts, comments and private messages, and what she did.",
  ],
  [
    "User Assistant Documents",
    "/master_admin/user_assistant_documents",
    "The documents the AI helper writes for people.",
  ],
  ["Guests", "/master_admin/guests", "The visitors the AI helper saw, and their credits."],
  [
    "Settings",
    "/master_admin/settings",
    "The site-wide settings: freeze accounts or posts, and the nuclear note.",
  ],
  [
    "Announcements",
    "/master_admin/announcements",
    "What is new on the site, shown on the What's New page.",
  ],
  ["Admin Notices", "/master_admin/admin_notices", "The notices master admins write."],
  [
    "Admin Notifications",
    "/master_admin/admin_notifications",
    "Notifications master admins send to everyone.",
  ],
  ["Home Videos", "/master_admin/home_videos", "Videos on the front page."],
  ["FAQs", "/master_admin/faqs", "The questions and answers on the FAQs page."],
  ["How Tos", "/master_admin/how_tos", "The How to Section entries on the front page."],
  [
    "Tutorials",
    "/admin/tutorials",
    "Guided tours on /tutorials, written by you or drafted by the AI.",
  ],
  [
    "Pop-ups",
    "/master_admin/tutorials",
    "The old site's tutorials: a message that pops up once on one page.",
  ],
  [
    "Preformatted Messages",
    "/master_admin/preformatted_messages",
    "Short ready-made messages master admins can reuse.",
  ],
  ["Impacts", "/master_admin/impacts", "People's achievements and badges."],
  ["Questionnaires", "/master_admin/questionnaires", "Sets of survey questions."],
  ["Questions", "/master_admin/questions", "The survey questions."],
  ["Deletions", "/master_admin/deletions", "Every deleted post version kept for checking."],
  ["Webhooks", "/master_admin/webhooks", "Whether this copy takes in posts sent by other copies."],
  [
    "Webhook Configurations",
    "/master_admin/webhook_configurations",
    "Where this copy sends posts.",
  ],
];

const MASTER_SHARED: [string, string, string][] = [
  [
    "Users",
    "/master_admin/users",
    "Everyone with an account: look, edit, add a new one, or remove.",
  ],
  ["Posts", "/master_admin/posts", "Every post, private ones included."],
  ["Flags", "/master_admin/flags", "What people flagged, with a look at it and a Destroy button."],
  ["Answers", "/master_admin/answers", "People's answers to the survey questions."],
  ["Feedbacks", "/master_admin/feedbacks", "What people sent with the Feedback form."],
  ["Comments", "/master_admin/comments", "Every comment on a post."],
  ["Connections", "/master_admin/connections", "Who is friends with whom."],
  ["Gigs", "/master_admin/gigs", "Every Time Bank gig."],
  ["User Gigs", "/admin/user_gigs", "Who took which gig."],
  ["Notifications", "/master_admin/notifications", "Every notification people were sent."],
  ["Post Tokens", "/master_admin/post_tokens", "Notes, questions and debates on posts."],
  [
    "Token Ans Debates",
    "/admin/token_ans_debates",
    "Answers to questions and arguments in debates.",
  ],
];

function MasterList(props: { links: [string, string, string][] }) {
  return (
    <ul class="post-list">
      {props.links.map(([label, href, meta]) => (
        <li>
          <a href={href}>{label}</a>
          <div class="meta">{meta}</div>
        </li>
      ))}
    </ul>
  );
}

// One line of an admin's Admin History: one of needpedia.org's own (copied by
// tools/import-admin-histories.ts) or one of this copy's admin record. The sentence is the
// admin's name, lead, a link and tail, as the old master admin user page wrote it.
type HistoryLine = {
  id: string;
  shown: string;
  personId: string;
  at: Date;
  action: string;
  ip: string;
  message: string;
  lead: string;
  linkText: string;
  linkHref: string;
  tail: string;
};

type OldHistory = HistoryLine & {
  updatedAt: Date;
  targetType: string;
  targetId: string;
};

type OldHistoryRow = {
  id: string;
  old_number: string;
  person_id: string;
  action: string;
  target_type: string;
  target_id: string;
  message: string;
  ip_address: string;
  lead: string;
  link_text: string;
  link_href: string;
  tail: string;
  at: Date;
  updated_at: Date;
};

function oldHistoryOf(r: OldHistoryRow): OldHistory {
  return {
    id: r.id,
    shown: String(r.old_number),
    personId: r.person_id,
    at: r.at,
    action: r.action,
    ip: r.ip_address,
    message: r.message,
    lead: r.lead,
    linkText: r.link_text,
    linkHref: r.link_href,
    tail: r.tail,
    updatedAt: r.updated_at,
    targetType: r.target_type,
    targetId: r.target_id,
  };
}

// needpedia.org's admin history: one admin's, or everyone's with null. Newest first.
async function oldHistories(db: Database, personId: string | null): Promise<OldHistory[]> {
  const rows = await db.sql<OldHistoryRow[]>`
    select id, old_number::text as old_number, person_id, action, target_type, target_id,
      message, ip_address, lead, link_text, link_href, tail, at, updated_at
    from admin_old_histories
    where ${personId === null ? db.sql`true` : db.sql`person_id = ${personId}`}
    order by at desc
  `;
  return rows.map(oldHistoryOf);
}

async function oldHistoryById(db: Database, id: string): Promise<OldHistory | null> {
  const rows = await db.sql<OldHistoryRow[]>`
    select id, old_number::text as old_number, person_id, action, target_type, target_id,
      message, ip_address, lead, link_text, link_href, tail, at, updated_at
    from admin_old_histories where id = ${id}
  `;
  const row = rows[0];
  return row === undefined ? null : oldHistoryOf(row);
}

export const room: Room = {
  key: "admin",
  mount(router, kit) {
    const names = async (ids: string[]): Promise<Map<string, string>> => {
      const out = new Map<string, string>();
      for (const id of new Set(ids)) out.set(id, (await nameOf(kit.db, id)) ?? "");
      return out;
    };
    const record = async (actor: Actor, action: string, post: AdminPost | null, note = "") => {
      if (actor.personId === null || (actor.level !== "admin" && actor.level !== "master_admin"))
        return;
      await kit.adminRecord.add({
        personId: actor.personId,
        level: actor.level,
        action,
        target: post === null ? null : makeRef(post.home, post.id),
        note,
      });
    };

    router.get("/", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.open")) return c.notFound();
      const body = (
        <>
          <h1>Admin Area</h1>
          <ul class="post-list">
            <li>
              <a href="/admin/posts">Posts</a>
              <div class="meta">Find a post and turn it off, or turn off editing or layers.</div>
            </li>
            <li>
              <a href="/admin/flags">Flags</a>
              <div class="meta">What people flagged, with a look at it and a Destroy button.</div>
            </li>
            <li>
              <a href="/admin/deletion_requests">Deletion Requests</a>
              <div class="meta">Asks to delete an old version of a post.</div>
            </li>
            <li>
              <a href="/admin/token_ans_debates">Token Ans Debates</a>
              <div class="meta">Answers to questions and arguments in debates.</div>
            </li>
            <li>
              <a href="/moderation/words">Banned Terms</a>
              <div class="meta">Words that can't be posted anywhere on the site.</div>
            </li>
            <li>
              <a href="/admin/email_templates">Email Templates</a>
              <div class="meta">The wording of the emails the site sends.</div>
            </li>
            <li>
              <a href="/admin/users">Users</a>
              <div class="meta">
                Everyone with an account: look, edit, add a new one, or remove.
              </div>
            </li>
            <li>
              <a href="/admin/comments">Comments</a>
              <div class="meta">Every comment on a post.</div>
            </li>
            <li>
              <a href="/admin/gigs">Gigs</a>
              <div class="meta">Every Time Bank gig.</div>
            </li>
            <li>
              <a href="/admin/user_gigs">User Gigs</a>
              <div class="meta">Who took which gig.</div>
            </li>
            <li>
              <a href="/admin/groups">Groups</a>
              <div class="meta">Every group, with its members and asks to join.</div>
            </li>
            <li>
              <a href="/admin/membership">Memberships</a>
              <div class="meta">Who is in which group.</div>
            </li>
            <li>
              <a href="/admin/request">Requests</a>
              <div class="meta">Asks to join a group.</div>
            </li>
            <li>
              <a href="/admin/notifications">Notifications</a>
              <div class="meta">Every notification people were sent.</div>
            </li>
            <li>
              <a href="/admin/post_versions">Post Versions</a>
              <div class="meta">Every saved version of a post.</div>
            </li>
            <li>
              <a href="/admin/post_tokens">Post Tokens</a>
              <div class="meta">Notes, questions and debates on posts.</div>
            </li>
            <li>
              <a href="/admin/connections">Connections</a>
              <div class="meta">Who is friends with whom.</div>
            </li>
            <li>
              <a href="/admin/answers">Answers</a>
              <div class="meta">People's answers to the survey questions.</div>
            </li>
            <li>
              <a href="/admin/feedback">Feedback</a>
              <div class="meta">What people sent with the Feedback form.</div>
            </li>
            <li>
              <a href="/admin/invitations">Invitations</a>
              <div class="meta">Invite Friend emails waiting to become accounts.</div>
            </li>
            <li>
              <a href="/admin/blocked_ips">Blocked IPs</a>
              <div class="meta">Internet addresses that are blocked.</div>
            </li>
            <li>
              <a href="/admin/button-images">Button Images</a>
              <div class="meta">Pictures used on buttons.</div>
            </li>
          </ul>
        </>
      );
      return screen(c, kit, "Admin Area", body);
    });

    // The Posts list, or Deleted Posts with ?deleted_at=true.
    const postsList = async (c: Context, actor: Actor, base: string) => {
      const search = (c.req.query("search") ?? "").trim().slice(0, 200);
      const deleted = c.req.query("deleted_at") === "true";
      const orderRaw = c.req.query("order") ?? "";
      const order = (ADMIN_ORDERS as readonly string[]).includes(orderRaw) ? orderRaw : "";
      const desc = c.req.query("direction") === "desc";
      const page = Math.max(1, Math.min(100000, Number(c.req.query("page")) || 1));
      const lead = /^(\w+):\s*(.*)$/.exec(search);
      const filter = lead !== null && FILTERS.includes(lead[1] ?? "") ? (lead[1] ?? "") : "";
      const words = filter === "" ? search : (lead?.[2] ?? "").trim();
      const { posts, more } = await adminPosts(kit.db, {
        words,
        filter,
        deleted,
        order,
        desc,
        page,
      });
      const who = await names(posts.map((p) => p.ownerId));
      const link = (changes: Record<string, string>) => {
        const p = new URLSearchParams();
        if (search !== "") p.set("search", search);
        if (deleted) p.set("deleted_at", "true");
        if (order !== "") {
          p.set("order", order);
          p.set("direction", desc ? "desc" : "asc");
        }
        for (const [k, v] of Object.entries(changes)) p.set(k, v);
        const q = p.toString();
        return q === "" ? base : `${base}?${q}`;
      };
      const heads: [string, string][] = [
        ["post_type", "Post Type"],
        ["title", "Title"],
        ["deletions", "Deletions"],
        ["private", "Private"],
        ["user", "User"],
        ["disabled", "Disabled"],
        ["editing_disabled", "Editing Disabled"],
        ["layering_disabled", "Layering Disabled"],
      ];
      const show = (p: AdminPost) => `/admin/posts/${p.number}${deleted ? "?deleted_at=true" : ""}`;
      const canChange = allowed(actor, "posts.admin-edit");
      const body = (
        <>
          <p>
            <a href="/admin">Admin Area</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="notice info center" role="note">
            Type quick_share:, private:, public:, curated: or all: in search field to get filtered
            posts.
          </div>
          <div class="admin-head">
            <h1>{deleted ? "Deleted Posts" : "Posts"}</h1>
            <form class="admin-search" method="get" action={base} role="search">
              {deleted ? <input type="hidden" name="deleted_at" value="true" /> : null}
              <label for="admin-search" title="Search">
                <Icon name="search" label="Search" />
              </label>
              <input
                id="admin-search"
                type="search"
                name="search"
                value={search}
                placeholder="Search Posts"
              />
              {search === "" ? null : (
                <a href={deleted ? `${base}?deleted_at=true` : base}>Clear search</a>
              )}
            </form>
            {canChange ? (
              <a class="button button-main" href="/admin/posts/new">
                New post
              </a>
            ) : null}
            {deleted ? null : (
              <a class="button button-main" href={`${base}?deleted_at=true`}>
                Deleted Posts
              </a>
            )}
            {canChange ? (
              <a class="button button-main" href="#upload-posts">
                Upload
              </a>
            ) : null}
          </div>
          {canChange ? (
            <Modal id="upload-posts" title="Upload">
              <form
                method="post"
                action="/admin/posts/upload"
                enctype="multipart/form-data"
                class="admin-upload"
              >
                <label for="csv-file">Upload CSV file only</label>
                <input id="csv-file" type="file" name="csv_file" accept=".csv" />
                <Button label="Upload CSV" />
              </form>
              <p>
                <a class="button button-plain" href="#close">
                  Close
                </a>
              </p>
            </Modal>
          ) : null}
          <div class="chat-table">
            <table class="old-table admin-table">
              <thead>
                <tr>
                  {heads.map(([key, label]) => (
                    <th>
                      <a
                        href={link({
                          order: key,
                          direction: order === key && !desc ? "desc" : "asc",
                          page: "1",
                        })}
                      >
                        {label}
                        {order === key ? ARROWS[desc ? 1 : 0] : ""}
                      </a>
                    </th>
                  ))}
                  {deleted || !canChange ? null : (
                    <>
                      <th></th>
                      <th></th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {posts.map((p) => (
                  <tr>
                    <td>
                      <a href={show(p)}>{oldTypeOf(p.type)}</a>
                    </td>
                    <td>
                      <a href={show(p)}>{p.title}</a>
                    </td>
                    <td>
                      <a href={show(p)}>{count(p.deletions, "deletion")}</a>
                    </td>
                    <td>
                      <a href={show(p)}>{String(p.private)}</a>
                    </td>
                    <td>
                      <a href={show(p)}>{who.get(p.ownerId) ?? ""}</a>
                    </td>
                    <td>
                      <a href={show(p)}>{String(p.switchedOff)}</a>
                    </td>
                    <td>
                      <a href={show(p)}>{String(p.editingOff)}</a>
                    </td>
                    <td>
                      <a href={show(p)}>{String(p.layersOff)}</a>
                    </td>
                    {deleted || !canChange ? null : (
                      <>
                        <td>
                          <a href={`/admin/posts/${p.number}/edit`}>Edit</a>
                        </td>
                        <td>
                          <form
                            method="post"
                            action={`/admin/posts/${p.number}/destroy`}
                            onsubmit="return confirm('Are you sure?')"
                          >
                            <button class="as-link admin-danger" type="submit">
                              Destroy
                            </button>
                          </form>
                        </td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p class="row">
            {page > 1 ? <a href={link({ page: String(page - 1) })}>{ARROWS[2]} Prev</a> : null}
            {page > 1 || more ? <span>{page}</span> : null}
            {more ? <a href={link({ page: String(page + 1) })}>Next {ARROWS[3]}</a> : null}
          </p>
        </>
      );
      return screen(c, kit, deleted ? "Deleted Posts" : "Posts", body);
    };

    router.get("/posts", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.open")) return c.notFound();
      return postsList(c, actor, "/admin/posts");
    });

    // The master admin Posts list, as the old master_admin/posts dashboard: the same columns,
    // search, New post, Deleted Posts, Upload, Edit and Destroy as the admin list.
    router.get("/master-posts", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      return postsList(c, actor, "/admin/master-posts");
    });

    // The master admin Guests list, as the old master_admin/guests dashboard: the guests
    // (visitors) the AI helper saw, with their ID, the internet address of their last message
    // and the AI credits they have left, a search box and Prev/Next pages.
    router.get("/master-guests", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const search = (c.req.query("search") ?? "").trim().slice(0, 200).toLowerCase();
      const page = pageOf(c);
      const all = (await guests(kit.db)).filter(
        (g) => search === "" || g.id.toLowerCase().includes(search) || g.ip.includes(search),
      );
      const shown = all.slice((page - 1) * 20, page * 20);
      const link = (p: number) => {
        const q = new URLSearchParams();
        if (search !== "") q.set("search", search);
        if (p > 1) q.set("page", String(p));
        const s = q.toString();
        return s === "" ? "/admin/master-guests" : `/admin/master-guests?${s}`;
      };
      const body = (
        <>
          <p>
            <a href="/master_admin">Master Admin Area</a>
          </p>
          <div class="admin-head">
            <h1>Guests</h1>
            <form class="admin-search" method="get" action="/admin/master-guests" role="search">
              <label for="admin-search" title="Search">
                <Icon name="search" label="Search" />
              </label>
              <input
                id="admin-search"
                type="search"
                name="search"
                value={search}
                placeholder="Search Guests"
              />
              {search === "" ? null : <a href="/admin/master-guests">Clear search</a>}
            </form>
          </div>
          <div class="chat-table">
            <table class="old-table admin-table">
              <thead>
                <tr>
                  <th>Id</th>
                  <th>Ip</th>
                  <th>Remaining Tokens</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((g) => (
                  <tr>
                    <td>
                      <a href={`/admin/master-guests/${encodeURIComponent(g.id)}`}>{short(g.id)}</a>
                    </td>
                    <td>{g.ip}</td>
                    <td>{g.credits === null ? "N/A" : String(g.credits)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p class="row">
            {page > 1 ? <a href={link(page - 1)}>{ARROWS[2]} Prev</a> : null}
            {page > 1 || all.length > page * 20 ? <span>{page}</span> : null}
            {all.length > page * 20 ? <a href={link(page + 1)}>Next {ARROWS[3]}</a> : null}
          </p>
        </>
      );
      return screen(c, kit, "Guests", body);
    });

    // The New and Edit forms, as the old admin form: Content, User, Post type, the three
    // switches, Title.
    const form = async (
      c: Context,
      actor: Actor,
      post: AdminPost | null,
      v: { title: string; body: string; type: PostType; ownerId: string },
      v2: { off: boolean; editing: boolean; layers: boolean },
      problem = "",
    ) => {
      const people = await everyone(kit.db);
      const master = allowed(actor, "posts.switch-off");
      const heading = post === null ? "New Post" : `Edit ${post.title}`;
      const action = post === null ? "/admin/posts/new" : `/admin/posts/${post.number}`;
      const body = (
        <>
          <p>
            <a href="/admin/posts">Posts</a>
          </p>
          <div class="admin-head">
            <h1>{heading}</h1>
            {post === null ? null : (
              <a class="button button-main" href={`/admin/posts/${post.number}`}>
                Show {post.title}
              </a>
            )}
          </div>
          {problem === "" ? null : (
            <div class="notice warning" role="alert">
              <h2>1 error prohibited this post from being saved:</h2>
              <ul>
                <li>{problem}</li>
              </ul>
            </div>
          )}
          <form class="admin-form" method="post" action={action}>
            <label for="admin-content">Content</label>
            <PostTextBox html={v.body} {...(post === null ? {} : { postId: post.id })} />
            <Select
              label="User"
              name="user"
              value={v.ownerId}
              choices={[
                { value: "", label: "" },
                ...people.map((p) => ({ value: p.personId, label: p.name })),
              ]}
            />
            <Select
              label="Post type"
              name="post_type"
              value={oldTypeOf(v.type)}
              choices={TYPES.map((t) => ({ value: oldTypeOf(t), label: oldTypeOf(t) }))}
            />
            {master ? <Check label="Disabled" name="off" checked={v2.off} /> : null}
            <Check label="Editing disabled" name="editing" checked={v2.editing} />
            <Check label="Layering disabled" name="layers" checked={v2.layers} />
            <Field label="Title" name="title" value={v.title} />
            <Button label={post === null ? "Create Post" : "Update Post"} />
          </form>
        </>
      );
      return screen(c, kit, heading, body);
    };

    router.get("/posts/new", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit") || actor.personId === null) return c.notFound();
      const values = { title: "", body: "", type: "subject" as PostType, ownerId: actor.personId };
      return form(c, actor, null, values, { off: false, editing: false, layers: false });
    });

    // What the New and Edit forms sent.
    const sent = async (c: Context) => {
      const f = await c.req.parseBody();
      const text = (k: string) => (typeof f[k] === "string" ? f[k] : "");
      return {
        values: {
          title: text("title"),
          body: text("body"),
          type: typeFromOld(text("post_type")) ?? "subject",
          ownerId: text("user"),
        },
        switches: {
          off: f["off"] === "yes",
          editing: f["editing"] === "yes",
          layers: f["layers"] === "yes",
        },
      };
    };

    router.post("/posts/new", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit") || actor.personId === null) return c.notFound();
      const { values, switches } = await sent(c);
      if (values.ownerId === "" || (await nameOf(kit.db, values.ownerId)) === null)
        return form(c, actor, null, values, switches, "User must exist");
      const saved = await adminSave(kit, actor.personId, null, { ...values, parentId: null });
      if (!saved.ok)
        return form(
          c,
          actor,
          null,
          values,
          switches,
          saved.problem || `Blocked word: ${saved.blocked ?? ""}`,
        );
      const made = await adminPost(kit.db, saved.number);
      if (made !== null) {
        const off = allowed(actor, "posts.switch-off") ? switches.off : false;
        await setSwitches(kit.db, made.id, { ...switches, off });
        await record(actor, "post-create", made);
      }
      return c.redirect(
        withNote(`/admin/posts/${saved.number}`, "Post was successfully created."),
        303,
      );
    });

    // CSV upload: one post a row, with columns title, post_type, body, subject, problem, tags.
    router.post("/posts/upload", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit") || actor.personId === null) return c.notFound();
      const f = await c.req.parseBody();
      const file = f["csv_file"];
      if (!(file instanceof File) || file.size === 0)
        return c.redirect(withNote("/admin/posts", "Please select a file"), 303);
      if (file.size > 2 * 1024 * 1024)
        return c.redirect(withNote("/admin/posts", "That file is too big."), 303);
      const rows = csvRows(await file.text());
      const head = (rows[0] ?? []).map((h) => h.trim().toLowerCase());
      const at = (row: string[], key: string) => {
        const i = head.indexOf(key);
        return i < 0 ? "" : (row[i] ?? "").trim();
      };
      let made = 0;
      for (const row of rows.slice(1, 501)) {
        const type = typeFromOld(at(row, "post_type"));
        if (type === null) {
          const note = `Validation failed: Post type is not included in the list (${made} made)`;
          return c.redirect(withNote("/admin/posts", note), 303);
        }
        const subject =
          at(row, "subject") === ""
            ? null
            : await postTitled(kit.db, at(row, "subject"), "subject");
        const problem =
          at(row, "problem") === ""
            ? null
            : await postTitled(kit.db, at(row, "problem"), "problem");
        const parentId =
          type === "problem"
            ? (subject?.id ?? null)
            : type === "idea"
              ? (problem?.id ?? subject?.id ?? null)
              : null;
        const saved = await adminSave(kit, actor.personId, null, {
          title: at(row, "title"),
          body: at(row, "body") || at(row, "title"),
          type,
          ownerId: actor.personId,
          parentId,
          tags: at(row, "tags"),
        });
        if (!saved.ok) {
          const why = saved.problem || `Blocked word: ${saved.blocked ?? ""}`;
          return c.redirect(
            withNote("/admin/posts", `Validation failed: ${why} (${made} made)`),
            303,
          );
        }
        made++;
      }
      await record(actor, "posts-upload", null, `${made} posts made from a CSV file`);
      return c.redirect(withNote("/admin/posts", "CSV file uploaded successfully"), 303);
    });

    // One post's page, as the old admin show page, with Edit, Destroy, and Restore when deleted.
    router.get("/posts/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.open")) return c.notFound();
      const post = await adminPost(kit.db, c.req.param("id"));
      if (post === null) return c.notFound();
      const links = await adminLinks(kit.db, post);
      const flags = await flagsOnPost(kit.db, post.id);
      const deletions = await deletionsOf(kit.db, post.id);
      const who = await names([
        post.ownerId,
        ...links.comments.map((x) => x.personId),
        ...flags.map((x) => x.personId),
        ...deletions.map((x) => x.personId),
      ]);
      const withName = (rows: { personId: string; text: string }[]) =>
        rows.map((r) => ({ personId: who.get(r.personId) ?? "", text: r.text }));
      const canChange = allowed(actor, "posts.admin-edit");
      const parentNumber = (l: Linked | null) => (l === null ? "" : l.number);
      const field = (label: string, value: unknown) => (
        <>
          <dt class="attribute-label">{label}</dt>
          <dd class="attribute-data">{value}</dd>
        </>
      );
      const body = (
        <>
          <p>
            <a href="/admin/posts">Posts</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Show {post.title}</h1>
            {canChange && post.deletedAt === null ? (
              <>
                <a class="button button-main" href={`/admin/posts/${post.number}/edit`}>
                  Edit {post.title}
                </a>
                <form
                  class="inline"
                  method="post"
                  action={`/admin/posts/${post.number}/destroy`}
                  onsubmit="return confirm('Are you sure?')"
                >
                  <button class="button button-danger" type="submit">
                    Destroy
                  </button>
                </form>
              </>
            ) : null}
            {canChange && post.deletedAt !== null ? (
              <form class="inline" method="post" action={`/admin/posts/${post.number}/restore`}>
                <button class="button button-main" type="submit">
                  Restore
                </button>
              </form>
            ) : null}
          </div>
          <dl class="admin-fields">
            {field("Content", <PostText html={post.body} />)}
            {field("User", who.get(post.ownerId) ?? "")}
            {field("Parent subject", <OneLink post={links.parentSubject} />)}
            {field("Child posts", <ManyLinks posts={links.childPosts} />)}
            {field("Problem", <OneLink post={links.problem} />)}
            {field("Ideas", <ManyLinks posts={links.ideas} />)}
            {field("Parent post", <OneLink post={links.parentPost} />)}
            {field("Layers", <ManyLinks posts={links.layers} />)}
            {field(
              "Comments",
              <SmallTable
                head="Body"
                rows={withName(links.comments.map((x) => ({ personId: x.personId, text: x.body })))}
              />,
            )}
            {field("Disabled", String(post.switchedOff))}
            {field("Editing disabled", String(post.editingOff))}
            {field("Layering disabled", String(post.layersOff))}
            {field(
              "Flags",
              <SmallTable
                head="Reason"
                rows={withName(flags.map((x) => ({ personId: x.personId, text: x.reason })))}
              />,
            )}
            {field("Id", post.number)}
            {field("Post type", oldTypeOf(post.type))}
            {field("Title", post.title)}
            {field("Subject", parentNumber(links.parentSubject))}
            {field("Problem", parentNumber(links.problem))}
            {field("Created at", adminTime(post.createdAt))}
            {field("Updated at", adminTime(post.updatedAt))}
            {field("Restore at", adminTime(post.restoreAt))}
            {field("Post", parentNumber(links.parentPost))}
            {field(
              "Deletions",
              <SmallTable
                head="Reason"
                rows={withName(deletions.map((x) => ({ personId: x.personId, text: x.reason })))}
              />,
            )}
          </dl>
          <p>
            <a href={`/posts/${post.number}`}>Open the post</a>
          </p>
        </>
      );
      return screen(c, kit, `Show ${post.title}`, body);
    });

    router.get("/posts/:id/edit", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit")) return c.notFound();
      const post = await adminPost(kit.db, c.req.param("id"));
      if (post === null || post.deletedAt !== null) return c.notFound();
      const values = { title: post.title, body: post.body, type: post.type, ownerId: post.ownerId };
      const switches = { off: post.switchedOff, editing: post.editingOff, layers: post.layersOff };
      return form(c, actor, post, values, switches);
    });

    router.post("/posts/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit") || actor.personId === null) return c.notFound();
      const post = await adminPost(kit.db, c.req.param("id"));
      if (post === null || post.deletedAt !== null) return c.notFound();
      const { values, switches } = await sent(c);
      if (values.ownerId === "" || (await nameOf(kit.db, values.ownerId)) === null)
        return form(c, actor, post, values, switches, "User must exist");
      const saved = await adminSave(kit, actor.personId, post, values);
      if (!saved.ok)
        return form(
          c,
          actor,
          post,
          values,
          switches,
          saved.problem || `Blocked word: ${saved.blocked ?? ""}`,
        );
      const off = allowed(actor, "posts.switch-off") ? switches.off : post.switchedOff;
      await setSwitches(kit.db, post.id, {
        off,
        editing: switches.editing,
        layers: switches.layers,
      });
      const by = { personId: actor.personId, throughAssistant: false };
      await kit.events.emit("admin.post-switches", by, null, {
        postId: post.id,
        off,
        editing: switches.editing,
        layers: switches.layers,
      });
      await record(actor, "post-update", post);
      return c.redirect(
        withNote(`/admin/posts/${post.number}`, "Post was successfully updated."),
        303,
      );
    });

    router.post("/posts/:id/destroy", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit")) return c.notFound();
      const post = await adminPost(kit.db, c.req.param("id"));
      if (post === null) return c.notFound();
      await destroyTree(kit.db, post);
      await record(actor, "post-destroy", post);
      return c.redirect(withNote("/admin/posts", "Post was successfully destroyed."), 303);
    });

    router.post("/posts/:id/restore", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit")) return c.notFound();
      const post = await adminPost(kit.db, c.req.param("id"));
      if (post === null) return c.notFound();
      await restoreTree(kit.db, post);
      await record(actor, "post-restore", post);
      return c.redirect("/admin/posts", 303);
    });

    // A flag with what it is on, while that thing is still there; null once it is gone (the
    // old site removed a flag with the thing it was on).
    type Flagged = Omit<AnyFlag, "kind"> & {
      kind: FlagKind;
      title: string;
      text: string;
      number: string;
      address: string;
    };
    const flagged = async (f: AnyFlag): Promise<Flagged | null> => {
      const post = await postById(kit.db, f.postId);
      if (post === null) return null;
      const base = { ...f, title: post.title, number: post.number };
      if (f.kind === "post")
        return { ...base, text: post.body, address: `/admin/posts/${post.number}` };
      if (f.kind === "comment") {
        const cm = await commentById(kit.db, f.itemId);
        if (cm === null || cm.postId !== post.id) return null;
        return { ...base, text: cm.body, address: `/posts/${post.number}#comments` };
      }
      const v = await versionById(kit.db, f.itemId);
      if (v === null || v.postId !== post.id) return null;
      return { ...base, text: v.body, address: `/versions/${v.id}` };
    };
    const liveFlags = async (): Promise<Flagged[]> => {
      const out: Flagged[] = [];
      for (const f of await allOpenFlags(kit.db)) {
        const g = await flagged(f);
        if (g !== null) out.push(g);
      }
      for (const f of await openGroupFlags(kit.db)) {
        out.push({
          id: f.id,
          kind: "group",
          itemId: f.groupId,
          postId: "",
          personId: f.personId,
          reason: f.reason,
          at: f.at,
          title: f.name,
          text: `${f.name}\n\n${f.about}`,
          number: "",
          address: `/groups/${f.groupId}`,
        });
      }
      return out.sort((a, b) => b.at.getTime() - a.at.getTime() || a.id.localeCompare(b.id));
    };
    const pageOf = (c: Context) => Math.max(1, Math.min(100000, Number(c.req.query("page")) || 1));
    const Pages = (props: { page: number; more: boolean; path: string }) => (
      <p class="row">
        {props.page > 1 ? (
          <a href={`${props.path}?page=${props.page - 1}`}>{ARROWS[2]} Prev</a>
        ) : null}
        {props.page > 1 || props.more ? <span>{props.page}</span> : null}
        {props.more ? <a href={`${props.path}?page=${props.page + 1}`}>Next {ARROWS[3]}</a> : null}
      </p>
    );
    const field = (label: string, value: unknown) => (
      <>
        <dt class="attribute-label">{label}</dt>
        <dd class="attribute-data">{value}</dd>
      </>
    );
    // The eye button and its pop-up showing what a row is about.
    const Peek = (props: { id: string; title: string; html: string; plain?: boolean }) => (
      <>
        <a class="button button-plain admin-peek" href={`#peek-${props.id}`} title="Pereview">
          <Icon name="eye" label="Pereview" />
        </a>
        <Modal id={`peek-${props.id}`} title={props.title}>
          {props.plain === true ? <p>{props.html}</p> : <PostText html={props.html} />}
          <p>
            <a class="button button-plain" href="#close">
              Close
            </a>
          </p>
        </Modal>
      </>
    );

    // Flags, as the old admin Flags list: Id, Reason, User, a look at what was flagged, and a
    // Destroy that removes the flagged thing (and so the flag). Newest first, 20 a page.
    router.get("/flags", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.open")) return c.notFound();
      const page = pageOf(c);
      const all = await liveFlags();
      const shown = all.slice((page - 1) * 20, page * 20);
      const who = await names(shown.map((f) => f.personId));
      const canChange = allowed(actor, "posts.admin-edit");
      const body = (
        <>
          <p>
            <a href="/admin">Admin Area</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Flags</h1>
          </div>
          <div class="chat-table">
            <table class="old-table admin-table">
              <thead>
                <tr>
                  <th>Id</th>
                  <th>Reason</th>
                  <th>User</th>
                  <th class="center">Pereview</th>
                  {canChange ? <th></th> : null}
                </tr>
              </thead>
              <tbody>
                {shown.map((f) => (
                  <tr>
                    <td>
                      <a href={`/admin/flags/${f.id}`}>{short(f.id)}</a>
                    </td>
                    <td>
                      <a href={`/admin/flags/${f.id}`}>{cut(f.reason)}</a>
                    </td>
                    <td>
                      <a href={`/admin/flags/${f.id}`}>{who.get(f.personId) ?? ""}</a>
                    </td>
                    <td class="center">
                      <Peek
                        id={f.id}
                        title={
                          f.kind === "post"
                            ? "Post"
                            : f.kind === "comment"
                              ? "Comment"
                              : f.kind === "group"
                                ? "Group"
                                : "PostVersion"
                        }
                        html={f.text}
                        plain={f.kind === "comment" || f.kind === "group"}
                      />
                    </td>
                    {canChange ? (
                      <td>
                        <form
                          method="post"
                          action={`/admin/flags/${f.id}/delete_flag`}
                          onsubmit="return confirm('Are you sure you want to delete this?')"
                        >
                          <button class="as-link admin-danger" type="submit">
                            Destroy
                          </button>
                        </form>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pages page={page} more={all.length > page * 20} path="/admin/flags" />
        </>
      );
      return screen(c, kit, "Flags", body);
    });

    router.get("/flags/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.open")) return c.notFound();
      const found = (await liveFlags()).find((f) => f.id === c.req.param("id"));
      if (found === undefined) return c.notFound();
      const who = await names([found.personId]);
      const title = `Flag #${short(found.id)}`;
      const body = (
        <>
          <p>
            <a href="/admin/flags">Flags</a>
          </p>
          <div class="admin-head">
            <h1>Show {title}</h1>
          </div>
          <dl class="admin-fields">
            {field(
              "Flagable",
              <a href={found.address}>{flaggedName(found.kind, found.itemId, found.title)}</a>,
            )}
            {field("User", who.get(found.personId) ?? "")}
            {field("Id", short(found.id))}
            {field("Reason", found.reason)}
            {field("Created at", adminTime(found.at))}
            {field("Updated at", adminTime(found.at))}
          </dl>
        </>
      );
      return screen(c, kit, `Show ${title}`, body);
    });

    // The old Destroy on a flag removes the thing that was flagged: a post with everything
    // under it, a comment with its replies, or an old version.
    router.post("/flags/:id/delete_flag", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit") || actor.personId === null) return c.notFound();
      const found = (await liveFlags()).find((f) => f.id === c.req.param("id"));
      if (found === undefined) return c.notFound();
      // A group's flag goes; the group stays (only its owner deletes a group).
      if (found.kind === "group") {
        await dropGroupFlag(kit.db, found.id);
        return c.redirect(withNote("/admin/flags", "Flag was destroyed successfully"), 303);
      }
      const post = await adminPost(kit.db, found.postId);
      if (post === null) return c.notFound();
      let kind = "Post";
      if (found.kind === "post") {
        await destroyTree(kit.db, post);
      } else if (found.kind === "comment") {
        kind = "Comment";
        await removeComment(kit.db, found.itemId);
      } else {
        kind = "PostVersion";
        await dropVersion(found.itemId, actor.personId);
      }
      await record(actor, `flag-destroy-${found.kind}`, post, found.itemId);
      return c.redirect(withNote("/admin/flags", `${kind} was destroyed successfully`), 303);
    });

    // The master admin Flags list, as the old master_admin/flags page: the same columns, the
    // same eye pop-up and the same Destroy as the admin Flags page, but master admins only.
    // The old address /master_admin/flags opens it here.
    router.get("/master-flags", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const page = pageOf(c);
      const all = await liveFlags();
      const shown = all.slice((page - 1) * 20, page * 20);
      const who = await names(shown.map((f) => f.personId));
      const canChange = allowed(actor, "posts.admin-edit");
      const body = (
        <>
          <p>
            <a href="/master_admin">Master Admin Area</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Flags</h1>
          </div>
          <div class="chat-table">
            <table class="old-table admin-table">
              <thead>
                <tr>
                  <th>Id</th>
                  <th>Reason</th>
                  <th>User</th>
                  <th class="center">Pereview</th>
                  {canChange ? <th></th> : null}
                </tr>
              </thead>
              <tbody>
                {shown.map((f) => (
                  <tr>
                    <td>
                      <a href={`/master_admin/flags/${f.id}`}>{short(f.id)}</a>
                    </td>
                    <td>
                      <a href={`/master_admin/flags/${f.id}`}>{cut(f.reason)}</a>
                    </td>
                    <td>
                      <a href={`/master_admin/flags/${f.id}`}>{who.get(f.personId) ?? ""}</a>
                    </td>
                    <td class="center">
                      <Peek
                        id={f.id}
                        title={
                          f.kind === "post"
                            ? "Post"
                            : f.kind === "comment"
                              ? "Comment"
                              : f.kind === "group"
                                ? "Group"
                                : "PostVersion"
                        }
                        html={f.text}
                        plain={f.kind === "comment" || f.kind === "group"}
                      />
                    </td>
                    {canChange ? (
                      <td>
                        <form
                          method="post"
                          action={`/admin/master-flags/${f.id}/delete_flag`}
                          onsubmit="return confirm('Are you sure you want to delete this?')"
                        >
                          <button class="as-link admin-danger" type="submit">
                            Destroy
                          </button>
                        </form>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pages page={page} more={all.length > page * 20} path="/admin/master-flags" />
        </>
      );
      return screen(c, kit, "Flags", body);
    });

    router.get("/master-flags/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const id = c.req.param("id");
      const found = (await liveFlags()).find((f) => f.id === id);
      if (found === undefined) return c.notFound();
      const who = await names([found.personId]);
      const title = `Flag #${short(found.id)}`;
      const body = (
        <>
          <p>
            <a href="/master_admin/flags">Flags</a>
          </p>
          <div class="admin-head">
            <h1>Show {title}</h1>
          </div>
          <dl class="admin-fields">
            {field(
              "Flagable",
              <a href={found.address}>{flaggedName(found.kind, found.itemId, found.title)}</a>,
            )}
            {field("User", who.get(found.personId) ?? "")}
            {field("Id", short(found.id))}
            {field("Reason", found.reason)}
            {field("Created at", adminTime(found.at))}
            {field("Updated at", adminTime(found.at))}
          </dl>
        </>
      );
      return screen(c, kit, `Show ${title}`, body);
    });

    // The old Destroy on a flag removes the thing that was flagged, as on the admin Flags page.
    router.post("/master-flags/:id/delete_flag", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open") || actor.personId === null) return c.notFound();
      const id = c.req.param("id");
      const raw = await openFlagById(kit.db, id);
      if (raw !== null) {
        const post = await adminPost(kit.db, raw.postId);
        if (post === null) return c.notFound();
        let kind = "Post";
        if (raw.kind === "post") {
          await destroyTree(kit.db, post);
        } else if (raw.kind === "comment") {
          kind = "Comment";
          await removeComment(kit.db, raw.itemId);
        } else {
          kind = "PostVersion";
          await dropVersion(raw.itemId, actor.personId);
        }
        await record(actor, `flag-destroy-${raw.kind}`, post, raw.itemId);
        return c.redirect(
          withNote("/admin/master-flags", `${kind} was destroyed successfully`),
          303,
        );
      }
      const group = (await openGroupFlags(kit.db)).find((f) => f.id === id);
      if (group === undefined) return c.notFound();
      await dropGroupFlag(kit.db, id);
      return c.redirect(withNote("/admin/master-flags", "Flag was destroyed successfully"), 303);
    });

    // Destroys an old version. As on the old site, the post then shows its newest version left,
    // and a post with no versions left is deleted by its writer.
    const dropVersion = async (versionId: string, by: string): Promise<boolean> => {
      const gone = await removeVersion(kit.db, versionId);
      if (gone === null) return false;
      const post = await postById(kit.db, gone.postId);
      if (post === null) return true;
      if (gone.newest !== null) await showOlderText(kit.db, post.id, gone.newest.body);
      else await deleteTree(kit.db, post, post.ownerId === "" ? by : post.ownerId);
      return true;
    };

    // One deletion record's page, as the old admin show page: Id, Deletable, Reason, User,
    // Created at, Updated at, with Edit and Destroy buttons.
    router.get("/deletions/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.open")) return c.notFound();
      const d = await deletionById(kit.db, c.req.param("id"));
      if (d === null) return c.notFound();
      const post = await adminPost(kit.db, d.postId);
      const who = await names([d.personId]);
      const title = `Deletion #${short(d.id)}`;
      const canChange = allowed(actor, "posts.admin-edit");
      const body = (
        <>
          <p>
            <a href="/admin/deletions">Deletions</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Show {title}</h1>
            {canChange ? (
              <>
                <a class="button button-main" href={`/admin/deletions/${d.id}/edit`}>
                  Edit {title}
                </a>
                <form
                  class="inline"
                  method="post"
                  action={`/admin/deletions/${d.id}/destroy`}
                  onsubmit="return confirm('Are you sure?')"
                >
                  <button class="button button-danger" type="submit">
                    Destroy
                  </button>
                </form>
              </>
            ) : null}
          </div>
          <dl class="admin-fields">
            {field("Id", short(d.id))}
            {field(
              "Deletable",
              post === null ? "" : <a href={`/admin/posts/${post.number}`}>{post.title}</a>,
            )}
            {field("Reason", d.reason)}
            {field("User", who.get(d.personId) ?? "")}
            {field("Created at", adminTime(d.at))}
            {field("Updated at", adminTime(d.at))}
          </dl>
        </>
      );
      return screen(c, kit, `Show ${title}`, body);
    });

    // The old Destroy on a deletion record removes the record itself (the post stays deleted).
    router.post("/deletions/:id/destroy", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit") || actor.personId === null) return c.notFound();
      const d = await deletionById(kit.db, c.req.param("id"));
      if (d === null) return c.notFound();
      const post = await adminPost(kit.db, d.postId);
      await removeDeletion(kit.db, d.id);
      await record(actor, "deletion-destroy", post, d.id);
      return c.redirect(withNote("/admin/deletions", "Deletion was successfully destroyed."), 303);
    });

    // One blocked IP record's page, as the old admin show page: Id, Ip, Note,
    // Created at, Updated at, with Edit and Destroy buttons.
    // Registered before the :id pages, which would take "new" as an ID.
    router.get("/blocked_ips/new", (c) => blockedIpNew(c));
    router.get("/users/new", (c) => userForm(c, null));
    router.get("/blocked_ips/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.open")) return c.notFound();
      const b = await blockedIp(kit.db, c.req.param("id"));
      if (b === null) return c.notFound();
      const title = `Blocked IP #${short(b.id)}`;
      const canChange = allowed(actor, "posts.admin-edit");
      const body = (
        <>
          <p>
            <a href="/admin/blocked_ips">Blocked IPs</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Show {title}</h1>
            {canChange ? (
              <>
                <a class="button button-main" href={`/admin/blocked_ips/${b.id}/edit`}>
                  Edit {title}
                </a>
                <form
                  class="inline"
                  method="post"
                  action={`/admin/blocked_ips/${b.id}/destroy`}
                  onsubmit="return confirm('Are you sure?')"
                >
                  <button class="button button-danger" type="submit">
                    Destroy
                  </button>
                </form>
              </>
            ) : null}
          </div>
          <dl class="admin-fields">
            {field("Id", short(b.id))}
            {field("Ip", b.ip)}
            {field("Note", b.note)}
            {field("Created at", adminTime(b.at))}
            {field("Updated at", adminTime(b.at))}
          </dl>
        </>
      );
      return screen(c, kit, `Show ${title}`, body);
    });

    // The old Destroy on a blocked IP record removes the record itself.
    router.post("/blocked_ips/:id/destroy", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit") || actor.personId === null) return c.notFound();
      const b = await blockedIp(kit.db, c.req.param("id"));
      if (b === null) return c.notFound();
      await removeBlockedIp(kit.db, b.id);
      await record(actor, "blocked-ip-destroy", null, b.id);
      return c.redirect(withNote("/admin", "Blocked IP was successfully destroyed."), 303);
    });

    // Deletion Requests, as the old admin list: Id, Post Version, Reason, Version Author (the
    // old heading; it shows who asked), a look at the version, and a Destroy that deletes it.
    router.get("/deletion_requests", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.open")) return c.notFound();
      const page = pageOf(c);
      const all = await deleteAsks(kit.db);
      const shown = all.slice((page - 1) * 20, page * 20);
      const who = await names(shown.map((a) => a.personId));
      const canDelete = allowed(actor, "versions.delete");
      const body = (
        <>
          <p>
            <a href="/admin">Admin Area</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Deletion Requests</h1>
          </div>
          <div class="chat-table">
            <table class="old-table admin-table">
              <thead>
                <tr>
                  <th>Id</th>
                  <th>Post Version</th>
                  <th>Reason</th>
                  <th>Version Author</th>
                  <th class="center">Pereview</th>
                  {canDelete ? <th></th> : null}
                </tr>
              </thead>
              <tbody>
                {shown.map((a) => (
                  <tr>
                    <td>
                      <a href={`/admin/deletion_requests/${a.id}`}>{short(a.id)}</a>
                    </td>
                    <td>
                      <a href={`/versions/${a.version.id}`}>PostVersion #{short(a.version.id)}</a>
                    </td>
                    <td>
                      <a href={`/admin/deletion_requests/${a.id}`}>{cut(a.reason)}</a>
                    </td>
                    <td>
                      <a href={`/admin/deletion_requests/${a.id}`}>{who.get(a.personId) ?? ""}</a>
                    </td>
                    <td class="center">
                      <Peek id={a.id} title="Post version" html={a.version.body} />
                    </td>
                    {canDelete ? (
                      <td>
                        <form
                          method="post"
                          action={`/admin/deletion_requests/${a.id}/delete_post_version/${a.version.id}`}
                          onsubmit="return confirm('Are you sure you want to delete this post version?')"
                        >
                          <button class="as-link admin-danger" type="submit">
                            Destroy
                          </button>
                        </form>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pages page={page} more={all.length > page * 20} path="/admin/deletion_requests" />
        </>
      );
      return screen(c, kit, "Deletion Requests", body);
    });

    router.get("/deletion_requests/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.open")) return c.notFound();
      const a = await deleteAskById(kit.db, c.req.param("id"));
      if (a === null) return c.notFound();
      const who = await names([a.personId]);
      const title = `DeletionRequest #${short(a.id)}`;
      const body = (
        <>
          <p>
            <a href="/admin/deletion_requests">Deletion Requests</a>
          </p>
          <div class="admin-head">
            <h1>Show {title}</h1>
          </div>
          <dl class="admin-fields">
            {field("Id", short(a.id))}
            {field(
              "Post version",
              <a href={`/versions/${a.version.id}`}>PostVersion #{short(a.version.id)}</a>,
            )}
            {field("Reason", a.reason)}
            {field("User", who.get(a.personId) ?? "")}
            {field("Created at", adminTime(a.at))}
            {field("Updated at", adminTime(a.at))}
          </dl>
        </>
      );
      return screen(c, kit, `Show ${title}`, body);
    });

    router.post("/deletion_requests/:id/delete_post_version/:versionId", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "versions.delete") || actor.personId === null) return c.notFound();
      const a = await deleteAskById(kit.db, c.req.param("id"));
      if (a === null || a.version.id !== c.req.param("versionId")) return c.notFound();
      const post = await adminPost(kit.db, a.version.postId);
      await dropVersion(a.version.id, actor.personId);
      await record(actor, "version-destroy", post, a.version.id);
      return c.redirect(
        withNote("/admin/deletion_requests", "Post version was destroyed successfully"),
        303,
      );
    });

    // One person's page, as the old admin Users show page: Send confirmation, Profile, Edit and
    // User History buttons, the person's fields, and the Comment form. The old page's fields
    // this copy has no data for are left out (see docs/rebuild/look-over.md).
    router.get("/users/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.open")) return c.notFound();
      const person = await personDetails(kit.db, c.req.param("id"));
      if (person === null) return c.notFound();
      const email = (await kit.auth.emailOfPerson(person.personId)) ?? "";
      const canChange = allowed(actor, "posts.admin-edit");
      // Master admins see what this person did as an admin, as on the old master admin page.
      const history = allowed(actor, "admin-record.read")
        ? await adminHistory(person.personId)
        : null;
      const title = `Show ${person.name}`;
      const body = (
        <>
          <p>
            <a href="/admin">Admin Area</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>{title}</h1>
            <button type="button" class="button button-plain" disabled>
              Send confirmation
            </button>
            <a
              class="button button-main"
              href={`/posts/feed?uuid=${person.personId}`}
              target="_blank"
              rel="noreferrer"
            >
              Profile
            </a>
            {canChange ? (
              <a class="button button-main" href={`/admin/users/${person.personId}/edit`}>
                Edit {person.name}
              </a>
            ) : null}
            <a class="button button-main" href={`/admin/users/${person.personId}/user_history`}>
              User History
            </a>
            {history === null ? null : (
              <a
                class="button button-main"
                href={`/master_admin/user_ai_histories/show?user_id=${person.personId}`}
              >
                AI Chat History
              </a>
            )}
          </div>
          <dl class="admin-fields">
            {field("Id", short(person.personId))}
            {field("Email", email)}
            {field("Name", person.name)}
            {field("Admin", String(person.level === "admin"))}
            {field("Master admin", String(person.level === "master_admin"))}
            {field("Disabled", String(person.deleted))}
            {field("About", person.about)}
            {field("Location", person.location)}
            {field("Created at", adminTime(person.joinedAt))}
            {field("Old id", person.oldUuid ?? "")}
            {person.comment === "" ? null : field("Comment", person.comment)}
          </dl>
          <form
            class="admin-form"
            method="post"
            action={`/admin/users/${person.personId}/comment_user`}
          >
            <label for="admin-comment">
              {person.comment === "" ? "Add Comment" : "Update Comment"}
            </label>
            <textarea id="admin-comment" name="comment" rows={2}></textarea>
            <Button label={person.comment === "" ? "Add Comment" : "Update Comment"} />
          </form>
          {history === null ? null : (
            <AdminHistoryList
              lines={history}
              name={person.name}
              page={pageOf(c)}
              path={`/admin/users/${person.personId}`}
            />
          )}
        </>
      );
      return screen(c, kit, title, body);
    });

    // The Comment form on a person's page, as the old comment_user action: it saves the note
    // and goes back to the page with a notice.
    router.post("/users/:id/comment_user", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit") || actor.personId === null) return c.notFound();
      const person = await personDetails(kit.db, c.req.param("id"));
      if (person === null) return c.notFound();
      const f = await c.req.parseBody();
      const comment = typeof f["comment"] === "string" ? f["comment"] : "";
      const saved = await setPersonComment(kit.db, person.personId, comment);
      await record(actor, "user-comment", null, person.personId);
      const said = saved ? "Comment was added successfully" : "Comment was not added successfully";
      return c.redirect(withNote(`/admin/users/${person.personId}`, said), 303);
    });

    // One person's history, as the old admin user_history page: the person's name and History
    // heading, a Show User button, a search form (From, To, Items per page, Search, Clear
    // Search) and a list of what the person did, newest first. The old page read the
    // public_activity table; this copy keeps no such table, so the closest record of what a
    // person did is the versions they saved (see docs/rebuild/look-over.md).
    router.get("/users/:id/user_history", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.open")) return c.notFound();
      const person = await personDetails(kit.db, c.req.param("id"));
      if (person === null) return c.notFound();
      const per = perOf(c.req.query("per"));
      const page = pageOf(c);
      const from = c.req.query("start_date") ?? "";
      const to = c.req.query("end_date") ?? "";
      const all = await historyOf(kit.db, person.personId);
      const shown = inDates(all, from, to);
      const slice = shown.slice((page - 1) * per, page * per);
      const title = `${person.name} History`;
      const body = (
        <>
          <p>
            <a href="/admin">Admin Area</a>
          </p>
          <div class="admin-head">
            <h1>{title}</h1>
            <a class="button button-main" href={`/admin/users/${person.personId}`}>
              Show User
            </a>
          </div>
          <form
            class="admin-form"
            method="get"
            action={`/admin/users/${person.personId}/user_history`}
          >
            <label for="start_date">From:</label>
            <input id="start_date" name="start_date" type="date" value={from} />
            <label for="end_date">To:</label>
            <input id="end_date" name="end_date" type="date" value={to} />
            <Select
              label="Items per page:"
              name="per"
              value={String(per)}
              choices={["10", "20", "50", "100"].map((n) => ({ value: n, label: n }))}
            />
            <Button label="Search" />
            <a class="button button-plain" href={`/admin/users/${person.personId}/user_history`}>
              Clear Search
            </a>
          </form>
          <dl class="admin-fields">
            {slice.map((h) => (
              <>
                <dt class="attribute-label">{adminTime(h.at)}</dt>
                <dd class="attribute-data">
                  <strong>{person.name}</strong> updated a post{" "}
                  <a href={`/admin/posts/${h.postId}`}>{h.title}</a>.
                </dd>
              </>
            ))}
          </dl>
          <Pages
            page={page}
            more={shown.length > page * per}
            path={`/admin/users/${person.personId}/user_history?per=${per}&start_date=${from}&end_date=${to}`}
          />
        </>
      );
      return screen(c, kit, title, body);
    });

    // Answers, as the old admin Answers list: Id, User, Body columns, a checkbox on each row
    // and a select-all box, a Bulk Delete submit, a Delete All Answers button and a New answer
    // button. The old page read Answer rows (a user's answer to a question); this copy keeps
    // survey answers, so each row is one survey answer (see docs/rebuild/look-over.md).
    router.get("/answers", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "survey.read-answers")) return c.notFound();
      const page = pageOf(c);
      const all = await adminAnswers(kit.db);
      const shown = all.slice((page - 1) * 20, page * 20);
      const who = await names(shown.map((a) => a.personId));
      const canChange = allowed(actor, "posts.admin-edit");
      const body = (
        <>
          <p>
            <a href="/admin">Admin Area</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Answers</h1>
            {canChange ? (
              <form
                class="inline"
                method="post"
                action="/admin/answers/all_delete"
                onsubmit="return confirm('Are you sure you want to delete all answers?')"
              >
                <button class="button button-main" type="submit">
                  Delete All Answers
                </button>
              </form>
            ) : null}
            {canChange ? (
              <a class="button button-main" href="/admin/answers/new">
                New answer
              </a>
            ) : null}
          </div>
          <form method="post" action="/admin/answers/bulk_delete">
            <div class="chat-table">
              <table class="old-table admin-table">
                <thead>
                  <tr>
                    <th>Id</th>
                    <th>User</th>
                    <th>Body</th>
                    <th>
                      <input type="checkbox" id="select-all-checkbox" />
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((a) => (
                    <tr>
                      <td>
                        <a href={`/admin/answers/${a.id}`}>{short(a.id)}</a>
                      </td>
                      <td>
                        <a href={`/admin/answers/${a.id}`}>{who.get(a.personId) ?? ""}</a>
                      </td>
                      <td>
                        <a href={`/admin/answers/${a.id}`}>{cut(a.body)}</a>
                      </td>
                      <td>
                        <input type="checkbox" name="answers_ids[]" value={a.id} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {canChange ? (
              <p>
                <button class="button button-main" type="submit">
                  Bulk Delete
                </button>
              </p>
            ) : null}
          </form>
          <Pages page={page} more={all.length > page * 20} path="/admin/answers" />
        </>
      );
      return screen(c, kit, "Answers", body);
    });

    // Bulk Delete removes the chosen answers, as the old controller did.
    router.post("/answers/bulk_delete", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit") || actor.personId === null) return c.notFound();
      const f = await c.req.parseBody({ all: true });
      const raw = f["answers_ids[]"];
      const ids = (Array.isArray(raw) ? raw : raw === undefined ? [] : [raw]).filter(
        (x): x is string => typeof x === "string",
      );
      if (ids.length === 0) return c.redirect("/admin/answers", 303);
      await deleteAnswers(kit.db, ids);
      await record(actor, "answers-bulk-delete", null, `${ids.length} answers`);
      return c.redirect(
        withNote("/admin/answers", "Selected answers have been deleted successfully."),
        303,
      );
    });

    // Delete All Answers removes every answer, as the old controller did.
    router.post("/answers/all_delete", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit") || actor.personId === null) return c.notFound();
      await deleteAllAnswers(kit.db);
      await record(actor, "answers-delete-all", null, "");
      return c.redirect(
        withNote("/admin/answers", "All answers have been deleted successfully."),
        303,
      );
    });

    // One answer's page, as the old admin Answers show page: the answer's fields, an Edit
    // button and a Destroy button. The old page read an Answer row (user, body); this copy
    // keeps survey answers, so the question's words stand in for the old body (see
    // docs/rebuild/look-over.md).
    router.get("/answers/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "survey.read-answers")) return c.notFound();
      const answer = await adminAnswer(kit.db, c.req.param("id"));
      if (answer === null) return c.notFound();
      const who = await names([answer.personId]);
      const canChange = allowed(actor, "posts.admin-edit");
      const title = `Show Answer ${short(answer.id)}`;
      const body = (
        <>
          <p>
            <a href="/admin">Admin Area</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>{title}</h1>
            {canChange ? (
              <a class="button button-main" href={`/admin/answers/${answer.id}/edit`}>
                Edit Answer
              </a>
            ) : null}
            {canChange ? (
              <form
                class="inline"
                method="post"
                action={`/admin/answers/${answer.id}/destroy`}
                onsubmit="return confirm('Are you sure?')"
              >
                <button class="button button-danger" type="submit">
                  Destroy
                </button>
              </form>
            ) : null}
          </div>
          <dl class="admin-fields">
            {field("Id", short(answer.id))}
            {field("User", who.get(answer.personId) ?? "")}
            {field("Question", answer.question)}
            {field("Body", answer.body)}
            {field("Created at", adminTime(answer.at))}
          </dl>
        </>
      );
      return screen(c, kit, title, body);
    });

    // Destroy on an answer's page removes it, as the old controller did, and goes back to the
    // Answers list with a notice.
    router.post("/answers/:id/destroy", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit") || actor.personId === null) return c.notFound();
      const answer = await adminAnswer(kit.db, c.req.param("id"));
      if (answer === null) return c.notFound();
      await deleteAnswers(kit.db, [answer.id]);
      await record(actor, "answer-destroy", null, answer.id);
      return c.redirect(withNote("/admin/answers", "Answer was successfully destroyed."), 303);
    });

    // The Blocked IPs edit form, as the old admin page: the address and a note, with an Update
    // button. The old page read a BlockedIp row; this copy keeps them in the moderation room,
    // so the admin room calls that room's functions (see docs/rebuild/look-over.md).
    router.get("/blocked_ips/:id/edit", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "moderation.banned-words")) return c.notFound();
      const blocked = await blockedIp(kit.db, c.req.param("id"));
      if (blocked === null) return c.notFound();
      const title = `Edit Blocked IP ${short(blocked.id)}`;
      const body = (
        <>
          <p>
            <a href="/admin">Admin Area</a>
          </p>
          <div class="admin-head">
            <h1>{title}</h1>
            <a class="button button-main" href={`/admin/blocked_ips/${blocked.id}`}>
              Show Blocked IP
            </a>
          </div>
          <form class="admin-form" method="post" action={`/admin/blocked_ips/${blocked.id}`}>
            <Field label="Ip" name="ip" value={blocked.ip} />
            <Field label="Note" name="note" value={blocked.note} />
            <Button label="Update Blocked IP" />
          </form>
        </>
      );
      return screen(c, kit, title, body);
    });

    // What the edit form sent: the address and the note.
    router.post("/blocked_ips/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "moderation.banned-words") || actor.personId === null)
        return c.notFound();
      const blocked = await blockedIp(kit.db, c.req.param("id"));
      if (blocked === null) return c.notFound();
      const f = await c.req.parseBody();
      const text = (k: string) => (typeof f[k] === "string" ? f[k] : "");
      await saveBlockedIp(kit.db, blocked.id, text("ip"), text("note"));
      await record(actor, "blocked-ip-update", null, blocked.id);
      return c.redirect(
        withNote(`/admin/blocked_ips/${blocked.id}`, "Blocked IP was successfully updated."),
        303,
      );
    });

    // Feedbacks, as the old admin Feedback list: Id, User, the answers (each Question, its
    // Answer and Comment), and Created at, with a Destroy that removes the feedback. Newest
    // first, 20 a page.
    router.get("/feedback", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.open")) return c.notFound();
      const page = pageOf(c);
      const all = await feedbacksForAdmin(kit.db);
      const shown = all.slice((page - 1) * 20, page * 20);
      const who = await names(shown.map((f) => f.personId));
      const canChange = allowed(actor, "posts.admin-edit");
      const body = (
        <>
          <p>
            <a href="/admin">Admin Area</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Feedbacks</h1>
          </div>
          <div class="chat-table">
            <table class="old-table admin-table">
              <thead>
                <tr>
                  <th>Id</th>
                  <th>User</th>
                  <th>Feedback responses</th>
                  <th>Created at</th>
                  {canChange ? <th></th> : null}
                </tr>
              </thead>
              <tbody>
                {shown.map((f) => (
                  <tr>
                    <td>{short(f.id)}</td>
                    <td>{who.get(f.personId) ?? ""}</td>
                    <td>
                      {f.answers.map((a) => (
                        <>
                          <span>Question: {a.question}</span>
                          <br />
                          {a.answer === "" ? null : (
                            <>
                              <span>Answer: {a.answer}</span>
                              <br />
                            </>
                          )}
                          {a.comment === "" ? null : (
                            <>
                              <span>Comment: {a.comment}</span>
                              <br />
                            </>
                          )}
                        </>
                      ))}
                    </td>
                    <td>{adminTime(f.at)}</td>
                    {canChange ? (
                      <td>
                        <form
                          method="post"
                          action={`/admin/feedback/${f.id}/destroy`}
                          onsubmit="return confirm('Are you sure you want to delete this?')"
                        >
                          <button class="as-link admin-danger" type="submit">
                            Destroy
                          </button>
                        </form>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pages page={page} more={all.length > page * 20} path="/admin/feedback" />
        </>
      );
      return screen(c, kit, "Feedbacks", body);
    });

    // Destroy on a feedback removes it, as the old admin Destroy did.
    router.post("/feedback/:id/destroy", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit") || actor.personId === null) return c.notFound();
      const gone = await dropFeedback(kit.db, c.req.param("id"));
      if (!gone) return c.notFound();
      await record(actor, "feedback-destroy", null, c.req.param("id"));
      return c.redirect(withNote("/admin/feedback", "Feedback was successfully destroyed."), 303);
    });

    // ---- Button images, as the old admin Button Images list ----
    // The old site's dashboard: the list shows Id, Name and Page name; one record's page shows
    // its picture, Id, Name, Page name, Created at and Updated at; the New and Edit forms take
    // Name, Page name and a picture. The picture was Active Storage; here it is a file key.
    type ButtonImage = {
      id: string;
      name: string;
      pageName: string;
      avatarKey: string | null;
      avatarType: string | null;
      createdAt: Date;
      updatedAt: Date;
    };
    type ButtonImageRow = {
      id: string;
      name: string;
      page_name: string;
      avatar_key: string | null;
      avatar_type: string | null;
      created_at: Date;
      updated_at: Date;
    };
    const buttonImageFromRow = (r: ButtonImageRow): ButtonImage => ({
      id: r.id,
      name: r.name,
      pageName: r.page_name,
      avatarKey: r.avatar_key,
      avatarType: r.avatar_type,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    });
    const buttonImages = async (): Promise<ButtonImage[]> => {
      const rows = await kit.db.sql<ButtonImageRow[]>`
        select id, name, page_name, avatar_key, avatar_type, created_at, updated_at
        from admin_button_images order by created_at desc, id limit 500
      `;
      return rows.map(buttonImageFromRow);
    };
    const buttonImageById = async (id: string): Promise<ButtonImage | null> => {
      if (!isId(id)) return null;
      const rows = await kit.db.sql<ButtonImageRow[]>`
        select id, name, page_name, avatar_key, avatar_type, created_at, updated_at
        from admin_button_images where id = ${id}
      `;
      const r = rows[0];
      return r === undefined ? null : buttonImageFromRow(r);
    };
    // A JPEG or PNG picture of a sensible size, as the old site's Active Storage took.
    const buttonPictureType = (bytes: Uint8Array): string | null => {
      if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
      if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47)
        return "image/png";
      return null;
    };
    // Keeps an uploaded picture, replacing the old one. Returns false when the file is not a
    // JPEG or PNG picture of a sensible size.
    const saveButtonPicture = async (
      id: string,
      form: Record<string, unknown>,
    ): Promise<boolean> => {
      const f = form["avatar"];
      if (!(f instanceof File) || f.size === 0) return true;
      if (f.size > 3 * 1024 * 1024) return false;
      const bytes = new Uint8Array(await f.arrayBuffer());
      const type = buttonPictureType(bytes);
      if (type === null) return false;
      const key = `admin/button-images/${id}/avatar-${newId()}`;
      await kit.files.put(key, { bytes, type });
      const before = await kit.db.sql<{ avatar_key: string | null }[]>`
        select avatar_key from admin_button_images where id = ${id}
      `;
      await kit.db.sql`
        update admin_button_images
        set avatar_key = ${key}, avatar_type = ${type}, updated_at = now()
        where id = ${id}
      `;
      const old = before[0]?.avatar_key;
      if (old !== undefined && old !== null) await kit.files.remove(old);
      return true;
    };
    // The New and Edit forms, as the old admin form: Name, Page name and a picture.
    const buttonImageForm = (
      c: Context,
      image: ButtonImage | null,
      v: { name: string; pageName: string },
      problem = "",
    ) => {
      const heading = image === null ? "New Button Image" : `Edit ${image.name}`;
      const action =
        image === null ? "/admin/button-images/new" : `/admin/button-images/${image.id}`;
      const body = (
        <>
          <p>
            <a href="/admin/button-images">Button Images</a>
          </p>
          <div class="admin-head">
            <h1>{heading}</h1>
            {image === null ? null : (
              <a class="button button-main" href={`/admin/button-images/${image.id}`}>
                Show {image.name}
              </a>
            )}
          </div>
          {problem === "" ? null : (
            <div class="notice warning" role="alert">
              <h2>1 error prohibited this button image from being saved:</h2>
              <ul>
                <li>{problem}</li>
              </ul>
            </div>
          )}
          <form class="admin-form" method="post" action={action} enctype="multipart/form-data">
            <Field label="Name" name="name" value={v.name} />
            <Field label="Page name" name="page_name" value={v.pageName} />
            <div class="field">
              <label for="button-avatar">Avatar</label>
              <input id="button-avatar" type="file" name="avatar" accept="image/jpeg, image/png" />
            </div>
            <Button label={image === null ? "Create Button image" : "Update Button image"} />
          </form>
        </>
      );
      return screen(c, kit, heading, body);
    };

    // The list: Id, Name and Page name, newest first, 20 a page.
    router.get("/button-images", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.open")) return c.notFound();
      const page = pageOf(c);
      const all = await buttonImages();
      const shown = all.slice((page - 1) * 20, page * 20);
      const canChange = allowed(actor, "posts.admin-edit");
      const body = (
        <>
          <p>
            <a href="/admin">Admin Area</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Button Images</h1>
            {canChange ? (
              <a class="button button-main" href="/admin/button-images/new">
                New button image
              </a>
            ) : null}
          </div>
          <div class="chat-table">
            <table class="old-table admin-table">
              <thead>
                <tr>
                  <th>Id</th>
                  <th>Name</th>
                  <th>Page name</th>
                  {canChange ? <th></th> : null}
                  {canChange ? <th></th> : null}
                </tr>
              </thead>
              <tbody>
                {shown.map((b) => (
                  <tr>
                    <td>
                      <a href={`/admin/button-images/${b.id}`}>{short(b.id)}</a>
                    </td>
                    <td>
                      <a href={`/admin/button-images/${b.id}`}>{b.name}</a>
                    </td>
                    <td>
                      <a href={`/admin/button-images/${b.id}`}>{b.pageName}</a>
                    </td>
                    {canChange ? (
                      <td>
                        <a href={`/admin/button-images/${b.id}/edit`}>Edit</a>
                      </td>
                    ) : null}
                    {canChange ? (
                      <td>
                        <form
                          method="post"
                          action={`/admin/button-images/${b.id}/destroy`}
                          onsubmit="return confirm('Are you sure you want to delete this?')"
                        >
                          <button class="as-link admin-danger" type="submit">
                            Destroy
                          </button>
                        </form>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pages page={page} more={all.length > page * 20} path="/admin/button-images" />
        </>
      );
      return screen(c, kit, "Button Images", body);
    });

    router.get("/button-images/new", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit")) return c.notFound();
      return buttonImageForm(c, null, { name: "", pageName: "" });
    });

    // One record's page: its picture, Id, Name, Page name, Created at and Updated at.
    router.get("/button-images/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.open")) return c.notFound();
      const b = await buttonImageById(c.req.param("id"));
      if (b === null) return c.notFound();
      const canChange = allowed(actor, "posts.admin-edit");
      const body = (
        <>
          <p>
            <a href="/admin/button-images">Button Images</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Show {b.name}</h1>
            {canChange ? (
              <>
                <a class="button button-main" href={`/admin/button-images/${b.id}/edit`}>
                  Edit {b.name}
                </a>
                <form
                  class="inline"
                  method="post"
                  action={`/admin/button-images/${b.id}/destroy`}
                  onsubmit="return confirm('Are you sure you want to delete this?')"
                >
                  <button class="button button-danger" type="submit">
                    Destroy
                  </button>
                </form>
              </>
            ) : null}
          </div>
          <dl class="admin-fields">
            {field(
              "Avatar",
              b.avatarKey === null ? (
                ""
              ) : (
                <img src={`/admin/button-images/${b.id}/avatar`} alt={b.name} />
              ),
            )}
            {field("Id", short(b.id))}
            {field("Name", b.name)}
            {field("Page name", b.pageName)}
            {field("Created at", adminTime(b.createdAt))}
            {field("Updated at", adminTime(b.updatedAt))}
          </dl>
        </>
      );
      return screen(c, kit, `Show ${b.name}`, body);
    });

    // The record's picture.
    router.get("/button-images/:id/avatar", async (c) => {
      const b = await buttonImageById(c.req.param("id"));
      if (b === null || b.avatarKey === null) return c.notFound();
      const file = await kit.files.get(b.avatarKey);
      if (file === null) return c.notFound();
      return c.body(new Uint8Array(file.bytes), 200, {
        "content-type": file.type,
        "cache-control": "private, max-age=86400",
      });
    });

    router.post("/button-images/new", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit") || actor.personId === null) return c.notFound();
      const form = await c.req.parseBody();
      const name = String(form["name"] ?? "").trim();
      const pageName = String(form["page_name"] ?? "").trim();
      if (name === "") return buttonImageForm(c, null, { name, pageName }, "Name can't be blank");
      const id = newId();
      await kit.db.sql`
        insert into admin_button_images (id, name, page_name)
        values (${id}, ${name}, ${pageName})
      `;
      if (!(await saveButtonPicture(id, form)))
        return buttonImageForm(c, null, { name, pageName }, "Avatar must be a JPEG or PNG picture");
      await record(actor, "button-image-create", null, id);
      return c.redirect(
        withNote(`/admin/button-images/${id}`, "Button image was successfully created."),
        303,
      );
    });

    router.get("/button-images/:id/edit", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit")) return c.notFound();
      const b = await buttonImageById(c.req.param("id"));
      if (b === null) return c.notFound();
      return buttonImageForm(c, b, { name: b.name, pageName: b.pageName });
    });

    router.post("/button-images/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit") || actor.personId === null) return c.notFound();
      const b = await buttonImageById(c.req.param("id"));
      if (b === null) return c.notFound();
      const form = await c.req.parseBody();
      const name = String(form["name"] ?? "").trim();
      const pageName = String(form["page_name"] ?? "").trim();
      if (name === "") return buttonImageForm(c, b, { name, pageName }, "Name can't be blank");
      await kit.db.sql`
        update admin_button_images
        set name = ${name}, page_name = ${pageName}, updated_at = now()
        where id = ${b.id}
      `;
      if (!(await saveButtonPicture(b.id, form)))
        return buttonImageForm(c, b, { name, pageName }, "Avatar must be a JPEG or PNG picture");
      await record(actor, "button-image-update", null, b.id);
      return c.redirect(
        withNote(`/admin/button-images/${b.id}`, "Button image was successfully updated."),
        303,
      );
    });

    // Destroy removes the record and its picture, as the old admin Destroy did.
    router.post("/button-images/:id/destroy", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit") || actor.personId === null) return c.notFound();
      const b = await buttonImageById(c.req.param("id"));
      if (b === null) return c.notFound();
      if (b.avatarKey !== null) await kit.files.remove(b.avatarKey);
      await kit.db.sql`delete from admin_button_images where id = ${b.id}`;
      await record(actor, "button-image-destroy", null, b.id);
      return c.redirect(
        withNote("/admin/button-images", "Button image was successfully destroyed."),
        303,
      );
    });

    // Users, as the old master admin Users list: Id, Name, Email, Level and Created at, with
    // Edit and Destroy on each row and a New user button. Newest first, 20 a page.
    // The Users list, as the old admin and master admin Users lists: the master admin one is
    // also the front page of the Master Admin Area, under its menu.
    const usersTable = async (c: Context, actor: Actor, path: string) => {
      const page = pageOf(c);
      const all = await usersForAdmin(kit.db);
      const shown = all.slice((page - 1) * 20, page * 20);
      const canChange = allowed(actor, "posts.admin-edit");
      return (
        <>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Users</h1>
            <a class="button button-main" href="/admin/users/new">
              New user
            </a>
          </div>
          <div class="chat-table">
            <table class="old-table admin-table">
              <thead>
                <tr>
                  <th>Id</th>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Level</th>
                  <th>Created at</th>
                  {canChange ? <th></th> : null}
                </tr>
              </thead>
              <tbody>
                {shown.map((u) => (
                  <tr>
                    <td>
                      <a href={`/admin/users/${u.personId}`}>{short(u.personId)}</a>
                    </td>
                    <td>
                      <a href={`/admin/users/${u.personId}`}>{u.name}</a>
                    </td>
                    <td>
                      <a href={`/admin/users/${u.personId}`}>{u.email}</a>
                    </td>
                    <td>
                      <a href={`/admin/users/${u.personId}`}>{u.level}</a>
                    </td>
                    <td>
                      <a href={`/admin/users/${u.personId}`}>{adminTime(u.joinedAt)}</a>
                    </td>
                    {canChange ? (
                      <td>
                        <form
                          method="post"
                          action={`/admin/users/${u.personId}/destroy`}
                          onsubmit="return confirm('Are you sure you want to delete this?')"
                        >
                          <button class="as-link admin-danger" type="submit">
                            Destroy
                          </button>
                        </form>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pages page={page} more={all.length > page * 20} path={path} />
        </>
      );
    };

    router.get("/users", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.open")) return c.notFound();
      const body = (
        <>
          <p>
            <a href="/admin">Admin Area</a>
          </p>
          {await usersTable(c, actor, "/admin/users")}
        </>
      );
      return screen(c, kit, "Users", body);
    });

    // The Master Admin Area (the old master_admin root, Tony's way: like the Admin Area, a list
    // of what master admins can see and do, the master-admin-only part first).
    router.get("/master", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const body = (
        <>
          <p>
            <a href="/admin">Admin Area</a>
          </p>
          <h1>Master Admin Area</h1>
          <h2>Only master admins</h2>
          <MasterList links={MASTER_ONLY} />
          <h2>Also in the Admin Area</h2>
          <MasterList links={MASTER_SHARED} />
        </>
      );
      return screen(c, kit, "Master Admin Area", body);
    });

    // Destroy removes the person, as the old admin Destroy did.
    router.post("/users/:id/destroy", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit") || actor.personId === null) return c.notFound();
      const gone = await dropUser(kit.db, c.req.param("id"));
      if (!gone) return c.notFound();
      await record(actor, "user-destroy", null, c.req.param("id"));
      return c.redirect(withNote("/admin/users", "User was successfully destroyed."), 303);
    });

    // Questions, as the old master admin Questions list (dashboards/question): Id, Body and
    // Created at, with a Destroy that removes the question. Newest first, 20 a page.
    router.get("/questions", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const page = pageOf(c);
      const all = await questionsForAdmin(kit.db);
      const shown = all.slice((page - 1) * 20, page * 20);
      const canChange = allowed(actor, "posts.admin-edit");
      const body = (
        <>
          <p>
            <a href="/master_admin">Master Admin Area</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Questions</h1>
          </div>
          <div class="chat-table">
            <table class="old-table admin-table">
              <thead>
                <tr>
                  <th>Id</th>
                  <th>Body</th>
                  <th>Created at</th>
                  {canChange ? <th></th> : null}
                </tr>
              </thead>
              <tbody>
                {shown.map((q) => (
                  <tr>
                    <td>{short(q.id)}</td>
                    <td>{q.body}</td>
                    <td>{adminTime(q.at)}</td>
                    {canChange ? (
                      <td>
                        <form
                          method="post"
                          action={`/admin/questions/${q.id}/destroy`}
                          onsubmit="return confirm('Are you sure you want to delete this?')"
                        >
                          <button class="as-link admin-danger" type="submit">
                            Destroy
                          </button>
                        </form>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pages page={page} more={all.length > page * 20} path="/admin/questions" />
        </>
      );
      return screen(c, kit, "Questions", body);
    });

    // Destroy on a question removes it, as the old master admin Destroy did.
    router.post("/questions/:id/destroy", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit") || actor.personId === null) return c.notFound();
      const gone = await dropQuestion(kit.db, c.req.param("id"));
      if (!gone) return c.notFound();
      await record(actor, "question-destroy", null, c.req.param("id"));
      return c.redirect(withNote("/admin/questions", "Question was successfully destroyed."), 303);
    });

    // Everything one admin did, or every admin with null, newest first: needpedia.org's own
    // admin history and this copy's admin record (which keeps everything admins do here).
    const adminHistory = async (personId: string | null): Promise<HistoryLine[]> => {
      const mine = (await kit.adminRecord.entriesBy(personId)).map((e): HistoryLine => ({
        id: e.id,
        shown: short(e.id),
        personId: e.personId,
        at: e.at,
        action: e.action,
        ip: "",
        message: e.note,
        lead: e.throughAssistant ? "through the AI helper:" : "",
        linkText: e.action.replace(/-/g, " "),
        linkHref: `/admin/admin-histories/${e.id}`,
        tail: e.note === "" ? "" : `'${cut(e.note, 120)}'`,
      }));
      const old = await oldHistories(kit.db, personId);
      return [...mine, ...old].sort((a, b) => b.at.getTime() - a.at.getTime());
    };

    // The Admin History on a person's page for master admins, as the old master admin user page
    // listed it: one card a line, the admin's name and what they did, the time, the admin's
    // internet address when known. Five a page.
    const AdminHistoryList = (props: {
      lines: HistoryLine[];
      name: string;
      page: number;
      path: string;
    }) => {
      const shown = props.lines.slice((props.page - 1) * 5, props.page * 5);
      if (shown.length === 0) return null;
      return (
        <>
          <h2 class="center">Admin History</h2>
          {shown.map((h) => (
            <div class="card admin-history">
              <div>
                {props.name} {h.lead === "" ? "" : `${h.lead} `}
                {h.linkHref === "" ? (
                  <span>{h.linkText}</span>
                ) : (
                  <a href={h.linkHref}>{h.linkText}</a>
                )}
                {h.tail === "" ? "" : ` ${h.tail}`}
              </div>
              <span class="meta">{adminTime(h.at)}</span>
              {h.ip === "" ? null : (
                <div>
                  <strong>Admin iP:</strong> {h.ip}
                </div>
              )}
            </div>
          ))}
          <Pages page={props.page} more={props.lines.length > props.page * 5} path={props.path} />
        </>
      );
    };

    // Admin Histories, as the old master admin list (dashboards/admin_history): Id, User,
    // Action, Ip address and Message, newest first, 20 a page, each opening its show page.
    router.get("/admin-histories", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin-record.read")) return c.notFound();
      const page = pageOf(c);
      const all = await adminHistory(null);
      const shown = all.slice((page - 1) * 20, page * 20);
      const who = await names(shown.map((h) => h.personId));
      const body = (
        <>
          <p>
            <a href="/master_admin">Master Admin Area</a>
          </p>
          <div class="admin-head">
            <h1>Admin Histories</h1>
          </div>
          <div class="chat-table">
            <table class="old-table admin-table">
              <thead>
                <tr>
                  <th>Id</th>
                  <th>User</th>
                  <th>Action</th>
                  <th>Ip address</th>
                  <th>Message</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((h) => (
                  <tr>
                    <td>
                      <a href={`/admin/admin-histories/${h.id}`}>{h.shown}</a>
                    </td>
                    <td>
                      <a href={`/admin/users/${h.personId}`}>{who.get(h.personId) ?? ""}</a>
                    </td>
                    <td>{h.action}</td>
                    <td>{h.ip}</td>
                    <td>{cut(h.message)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pages page={page} more={all.length > page * 20} path="/master_admin/admin_histories" />
        </>
      );
      return screen(c, kit, "Admin Histories", body);
    });

    // One admin history entry, as the old master admin Admin Histories show page. One of this
    // copy's admin record shows Id, User, Level, Action, Target, Note and Created at; one
    // copied from needpedia.org shows the old fields: Id, Action, Ip address, Message, Target
    // id, Target type, Admin, Created at and Updated at.
    router.get("/admin-histories/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin-record.read")) return c.notFound();
      const id = c.req.param("id");
      const entry = await kit.adminRecord.entry(id);
      const old = entry === null && isId(id) ? await oldHistoryById(kit.db, id) : null;
      if (entry === null && old === null) return c.notFound();
      const who = await names([entry?.personId ?? old?.personId ?? ""]);
      const fields =
        entry !== null ? (
          <dl class="admin-fields">
            {field("Id", short(entry.id))}
            {field("User", who.get(entry.personId) ?? "")}
            {field("Level", entry.level)}
            {field("Action", entry.action)}
            {field("Target", entry.target === null ? "" : short(entry.target.id))}
            {field("Note", entry.note)}
            {field("Created at", adminTime(entry.at))}
          </dl>
        ) : old !== null ? (
          <dl class="admin-fields">
            {field("Id", old.shown)}
            {field("Action", old.action)}
            {field("Ip address", old.ip)}
            {field("Message", old.message)}
            {field(
              "Target id",
              old.linkHref === "" ? old.linkText : <a href={old.linkHref}>{old.linkText}</a>,
            )}
            {field("Target type", old.targetType)}
            {field(
              "Admin",
              <a href={`/admin/users/${old.personId}`}>{who.get(old.personId) ?? ""}</a>,
            )}
            {field("Created at", adminTime(old.at))}
            {field("Updated at", adminTime(old.updatedAt))}
          </dl>
        ) : null;
      const body = (
        <>
          <p>
            <a href="/master_admin">Master Admin Area</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Show Admin History</h1>
          </div>
          {fields}
        </>
      );
      return screen(c, kit, "Show Admin History", body);
    });

    // Announcements, as the old master admin Announcements list (dashboards/announcement):
    // Id, Type, Name, Description and Published at, with a Destroy that removes the
    // announcement. Newest first, 20 a page.
    router.get("/announcements", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const page = pageOf(c);
      const all = await announcementsForAdmin(kit.db);
      const shown = all.slice((page - 1) * 20, page * 20);
      const canChange = allowed(actor, "posts.admin-edit");
      const body = (
        <>
          <p>
            <a href="/master_admin">Master Admin Area</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Announcements</h1>
          </div>
          <div class="chat-table">
            <table class="old-table admin-table">
              <thead>
                <tr>
                  <th>Id</th>
                  <th>Type</th>
                  <th>Name</th>
                  <th>Description</th>
                  <th>Published at</th>
                  {canChange ? <th></th> : null}
                </tr>
              </thead>
              <tbody>
                {shown.map((a) => (
                  <tr>
                    <td>{short(a.id)}</td>
                    <td>{a.type}</td>
                    <td>{a.name}</td>
                    <td>{a.description}</td>
                    <td>{adminTime(a.at)}</td>
                    {canChange ? (
                      <td>
                        <form
                          method="post"
                          action={`/admin/announcements/${a.id}/destroy`}
                          onsubmit="return confirm('Are you sure you want to delete this?')"
                        >
                          <button class="as-link admin-danger" type="submit">
                            Destroy
                          </button>
                        </form>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pages page={page} more={all.length > page * 20} path="/admin/announcements" />
        </>
      );
      return screen(c, kit, "Announcements", body);
    });

    // Destroy on an announcement removes it, as the old master admin Destroy did.
    router.post("/announcements/:id/destroy", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit") || actor.personId === null) return c.notFound();
      const gone = await dropAnnouncement(kit.db, c.req.param("id"));
      if (!gone) return c.notFound();
      await record(actor, "announcement-destroy", null, c.req.param("id"));
      return c.redirect(
        withNote("/admin/announcements", "Announcement was successfully destroyed."),
        303,
      );
    });

    // Deletions, as the old master admin Deletions list (dashboards/deletion): Id, Post, User,
    // Reason and Created at, with a Destroy that removes the Deletions line. Newest first,
    // 20 a page.
    router.get("/deletions", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const page = pageOf(c);
      const all = await deletionsForAdmin(kit.db);
      const shown = all.slice((page - 1) * 20, page * 20);
      const who = await names(shown.map((d) => d.personId));
      const canChange = allowed(actor, "posts.admin-edit");
      const body = (
        <>
          <p>
            <a href="/master_admin">Master Admin Area</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Deletions</h1>
          </div>
          <div class="chat-table">
            <table class="old-table admin-table">
              <thead>
                <tr>
                  <th>Id</th>
                  <th>Post</th>
                  <th>User</th>
                  <th>Reason</th>
                  <th>Created at</th>
                  {canChange ? <th></th> : null}
                </tr>
              </thead>
              <tbody>
                {shown.map((d) => (
                  <tr>
                    <td>{short(d.id)}</td>
                    <td>
                      {d.postNumber === "" ? (
                        short(d.postId)
                      ) : (
                        <a href={`/admin/posts/${d.postNumber}`}>{d.postTitle}</a>
                      )}
                    </td>
                    <td>{who.get(d.personId) ?? ""}</td>
                    <td>{d.reason}</td>
                    <td>{adminTime(d.at)}</td>
                    {canChange ? (
                      <td>
                        <form
                          method="post"
                          action={`/admin/deletions/${d.id}/destroy`}
                          onsubmit="return confirm('Are you sure you want to delete this?')"
                        >
                          <button class="as-link admin-danger" type="submit">
                            Destroy
                          </button>
                        </form>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pages page={page} more={all.length > page * 20} path="/admin/deletions" />
        </>
      );
      return screen(c, kit, "Deletions", body);
    });

    // The master admin Webhook Settings page, as the old master_admin/webhooks page: one
    // card with a tick box for taking in posts and a Save button. The old address
    // /master_admin/webhooks opens it here.
    router.get("/webhooks", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "webhooks-api.manage")) return c.notFound();
      const on = await receivingEnabled(kit.db);
      const body = (
        <>
          <p>
            <a href="/master_admin">Master Admin Area</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="card align-content-around text-center">
            <h2>Webhook Settings</h2>
            <form method="post" action="/admin/webhooks/update_settings">
              <div>
                <Check label="Enable receiving posts" name="receiving_enabled" checked={on} />
              </div>
              <div>
                <Button label="Save" />
              </div>
            </form>
          </div>
        </>
      );
      return screen(c, kit, "Webhook Settings", body);
    });

    // The old Save turns taking in posts on or off, then says the settings were updated.
    router.post("/webhooks/update_settings", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "webhooks-api.manage")) return c.notFound();
      const form = await c.req.parseBody();
      await setReceivingEnabled(kit.db, form.receiving_enabled === "yes");
      return c.redirect(withNote("/admin/webhooks", "Webhook settings updated."), 303);
    });

    // The old master admin How Tos list: Id, Title, Body, Created at, with New, Edit, Destroy.
    // The entries themselves are site content, kept by the site-pages room.
    const howToForm = (h: { id: string; title: string; body: string } | null) => (
      <form method="post" action={h === null ? "/admin/how-tos" : `/admin/how-tos/${h.id}`}>
        <Field label="Title" name="title" value={h?.title ?? ""} />
        <label>Body</label>
        <PostTextBox html={h?.body ?? ""} />
        <button class="button button-main" type="submit">
          {h === null ? "Create How to" : "Update How to"}
        </button>
      </form>
    );
    router.get("/how-tos", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const rows = await howTos(kit.db);
      const body = (
        <>
          <p>
            <a href="/master_admin">Master Admin Area</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>How Tos</h1>
            <a class="button button-main" href="/master_admin/how_tos/new">
              New how to
            </a>
          </div>
          <table class="old-table admin-table">
            <thead>
              <tr>
                <th>Id</th>
                <th>Title</th>
                <th>Body</th>
                <th>Created at</th>
                <th></th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((h) => (
                <tr>
                  <td>{short(h.id)}</td>
                  <td>{h.title.length > 50 ? h.title.slice(0, 50) + "..." : h.title}</td>
                  <td>{cut(h.body)}</td>
                  <td>{adminTime(h.created_at)}</td>
                  <td>
                    <a href={`/admin/how-tos/${h.id}/edit`}>Edit</a>
                  </td>
                  <td>
                    <form
                      method="post"
                      action={`/admin/how-tos/${h.id}/destroy`}
                      onsubmit="return confirm('Are you sure?')"
                    >
                      <button class="as-link admin-danger" type="submit">
                        Destroy
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      );
      return screen(c, kit, "How Tos", body);
    });
    router.get("/how-tos/new", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const body = (
        <>
          <p>
            <a href="/master_admin/how_tos">How Tos</a>
          </p>
          <h1>New How to</h1>
          {howToForm(null)}
        </>
      );
      return screen(c, kit, "New How to", body);
    });
    router.get("/how-tos/:id/edit", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const id = c.req.param("id");
      if (!isId(id)) return c.notFound();
      const h = await howToById(kit.db, id);
      if (h === null) return c.notFound();
      const body = (
        <>
          <p>
            <a href="/master_admin/how_tos">How Tos</a>
          </p>
          <h1>Edit How to #{short(h.id)}</h1>
          {howToForm(h)}
        </>
      );
      return screen(c, kit, "Edit How to", body);
    });
    const saveHowToForm = async (c: Context, id: string | null) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const form = await c.req.parseBody();
      const title = (typeof form.title === "string" ? form.title : "").trim().slice(0, 2000);
      const raw = (typeof form.body === "string" ? form.body : "").trim();
      const back = (note: string) => c.redirect(withNote("/admin/how-tos", note), 303);
      if (title === "" || raw === "") return back("Title and Body can't be blank");
      const checked = await kit.doorIn.takeIn(raw + " " + title, "site");
      if (!checked.ok) return back("That content is not allowed.");
      await saveHowTo(kit.db, id, title, toPostHtml(raw));
      return back(
        id === null ? "How to was successfully created." : "How to was successfully updated.",
      );
    };
    router.post("/how-tos", (c) => saveHowToForm(c, null));
    router.post("/how-tos/:id", (c) => {
      const id = c.req.param("id");
      return isId(id) ? saveHowToForm(c, id) : c.notFound();
    });
    router.post("/how-tos/:id/destroy", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const id = c.req.param("id");
      if (!isId(id)) return c.notFound();
      await destroyHowTo(kit.db, id);
      return c.redirect(withNote("/admin/how-tos", "How to was successfully destroyed."), 303);
    });

    // The old master admin Preformatted Messages list: Id, Title, Body, Created at, with New,
    // Edit and Destroy. The entries themselves are site content, kept by the site-pages room.
    const preformattedForm = (m: { id: string; title: string; body: string } | null) => (
      <form
        method="post"
        action={
          m === null ? "/admin/preformatted-messages" : `/admin/preformatted-messages/${m.id}`
        }
      >
        <Field label="Title" name="title" value={m?.title ?? ""} />
        <label>Body</label>
        <PostTextBox html={m?.body ?? ""} />
        <button class="button button-main" type="submit">
          {m === null ? "Create Preformatted message" : "Update Preformatted message"}
        </button>
      </form>
    );
    router.get("/preformatted-messages", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const rows = await preformattedMessages(kit.db);
      const body = (
        <>
          <p>
            <a href="/master_admin">Master Admin Area</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Preformatted Messages</h1>
            <a class="button button-main" href="/master_admin/preformatted_messages/new">
              New preformatted message
            </a>
          </div>
          <table class="old-table admin-table">
            <thead>
              <tr>
                <th>Id</th>
                <th>Title</th>
                <th>Body</th>
                <th>Created at</th>
                <th></th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr>
                  <td>{short(m.id)}</td>
                  <td>{m.title.length > 50 ? m.title.slice(0, 50) + "..." : m.title}</td>
                  <td>{cut(m.body)}</td>
                  <td>{adminTime(m.created_at)}</td>
                  <td>
                    <a href={`/admin/preformatted-messages/${m.id}/edit`}>Edit</a>
                  </td>
                  <td>
                    <form
                      method="post"
                      action={`/admin/preformatted-messages/${m.id}/destroy`}
                      onsubmit="return confirm('Are you sure?')"
                    >
                      <button class="as-link admin-danger" type="submit">
                        Destroy
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      );
      return screen(c, kit, "Preformatted Messages", body);
    });
    router.get("/preformatted-messages/new", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const body = (
        <>
          <p>
            <a href="/master_admin/preformatted_messages">Preformatted Messages</a>
          </p>
          <h1>New Preformatted message</h1>
          {preformattedForm(null)}
        </>
      );
      return screen(c, kit, "New Preformatted message", body);
    });
    router.get("/preformatted-messages/:id/edit", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const id = c.req.param("id");
      if (!isId(id)) return c.notFound();
      const m = await preformattedMessageById(kit.db, id);
      if (m === null) return c.notFound();
      const body = (
        <>
          <p>
            <a href="/master_admin/preformatted_messages">Preformatted Messages</a>
          </p>
          <h1>Edit Preformatted message #{short(m.id)}</h1>
          {preformattedForm(m)}
        </>
      );
      return screen(c, kit, "Edit Preformatted message", body);
    });
    const savePreformattedForm = async (c: Context, id: string | null) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const form = await c.req.parseBody();
      const title = (typeof form.title === "string" ? form.title : "").trim().slice(0, 2000);
      const raw = (typeof form.body === "string" ? form.body : "").trim();
      const back = (note: string) =>
        c.redirect(withNote("/admin/preformatted-messages", note), 303);
      if (title === "" || raw === "") return back("Title and Body can't be blank");
      const checked = await kit.doorIn.takeIn(raw + " " + title, "site");
      if (!checked.ok) return back("That content is not allowed.");
      await savePreformattedMessage(kit.db, id, title, toPostHtml(raw));
      return back(
        id === null
          ? "Preformatted message was successfully created."
          : "Preformatted message was successfully updated.",
      );
    };
    router.post("/preformatted-messages", (c) => savePreformattedForm(c, null));
    router.post("/preformatted-messages/:id", (c) => {
      const id = c.req.param("id");
      return isId(id) ? savePreformattedForm(c, id) : c.notFound();
    });
    router.post("/preformatted-messages/:id/destroy", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const id = c.req.param("id");
      if (!isId(id)) return c.notFound();
      await destroyPreformattedMessage(kit.db, id);
      return c.redirect(
        withNote(
          "/admin/preformatted-messages",
          "Preformatted message was successfully destroyed.",
        ),
        303,
      );
    });

    // The old master admin Home Video list (dashboards/home_video): every home page video, 20 a
    // page, with a Destroy that removes it. The old page's exact columns were not in this repo,
    // so the fields follow the Administrate default for a HomeVideo: Id, Title, Url, Created at,
    // Updated at.
    // The old master admin Settings list (dashboards/setting): the site-wide settings record,
    // with its freeze switches and the nuclear note, and New, Edit and Destroy.
    const settingForm = (
      c: Context,
      r: Setting | null,
      v: {
        freezeAccounts: boolean;
        freezePosts: boolean;
        activeNuclearNote: boolean;
        nuclearNote: string;
      },
    ) => {
      const heading = r === null ? "New Setting" : `Edit Setting #${short(r.id)}`;
      const action = r === null ? "/admin/settings/new" : `/admin/settings/${r.id}`;
      const body = (
        <>
          <p>
            <a href="/admin/settings">Settings</a>
          </p>
          <div class="admin-head">
            <h1>{heading}</h1>
            {r === null ? null : (
              <a class="button button-main" href={`/admin/settings/${r.id}`}>
                Show Setting #{short(r.id)}
              </a>
            )}
          </div>
          <form class="admin-form" method="post" action={action}>
            <Check
              label="Freeze accounts activity"
              name="freeze_accounts_activity"
              checked={v.freezeAccounts}
            />
            <Check
              label="Freeze posts activity"
              name="freeze_posts_activity"
              checked={v.freezePosts}
            />
            <Check
              label="Active nuclear note"
              name="active_nuclear_note"
              checked={v.activeNuclearNote}
            />
            <TextArea label="Nuclear note" name="nuclear_note" value={v.nuclearNote} />
            <Button label={r === null ? "Create Setting" : "Update Setting"} />
          </form>
        </>
      );
      return screen(c, kit, heading, body);
    };

    router.get("/settings", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const page = pageOf(c);
      const all = await settings(kit.db);
      const shown = all.slice((page - 1) * 20, page * 20);
      const canChange = allowed(actor, "posts.admin-edit");
      const body = (
        <>
          <p>
            <a href="/master_admin">Master Admin Area</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Settings</h1>
            {canChange ? (
              <a class="button button-main" href="/admin/settings/new">
                New setting
              </a>
            ) : null}
          </div>
          <div class="chat-table">
            <table class="old-table admin-table">
              <thead>
                <tr>
                  <th>Id</th>
                  <th>Freeze accounts activity</th>
                  <th>Freeze posts activity</th>
                  <th>Created at</th>
                  {canChange ? <th></th> : null}
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr>
                    <td>
                      <a href={`/admin/settings/${r.id}`}>{short(r.id)}</a>
                    </td>
                    <td>
                      <a href={`/admin/settings/${r.id}`}>
                        {r.freeze_accounts_activity ? "Yes" : "No"}
                      </a>
                    </td>
                    <td>
                      <a href={`/admin/settings/${r.id}`}>
                        {r.freeze_posts_activity ? "Yes" : "No"}
                      </a>
                    </td>
                    <td>{adminTime(r.created_at)}</td>
                    {canChange ? (
                      <td>
                        <form
                          method="post"
                          action={`/admin/settings/${r.id}/destroy`}
                          onsubmit="return confirm('Are you sure?')"
                        >
                          <button class="as-link admin-danger" type="submit">
                            Destroy
                          </button>
                        </form>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pages page={page} more={all.length > page * 20} path="/admin/settings" />
        </>
      );
      return screen(c, kit, "Settings", body);
    });

    // One setting's page, as the old Administrate show page: Id, Freeze accounts activity,
    // Freeze posts activity, Active nuclear note, Nuclear note, Created at, Updated at, with
    // Edit and Destroy buttons.
    router.get("/settings/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const r = await settingById(kit.db, c.req.param("id"));
      if (r === null) return c.notFound();
      const title = `Setting #${short(r.id)}`;
      const canChange = allowed(actor, "posts.admin-edit");
      const body = (
        <>
          <p>
            <a href="/admin/settings">Settings</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Show {title}</h1>
            {canChange ? (
              <>
                <a class="button button-main" href={`/admin/settings/${r.id}/edit`}>
                  Edit {title}
                </a>
                <form
                  class="inline"
                  method="post"
                  action={`/admin/settings/${r.id}/destroy`}
                  onsubmit="return confirm('Are you sure?')"
                >
                  <button class="button button-danger" type="submit">
                    Destroy
                  </button>
                </form>
              </>
            ) : null}
          </div>
          <dl class="admin-fields">
            {field("Id", short(r.id))}
            {field("Freeze accounts activity", r.freeze_accounts_activity ? "Yes" : "No")}
            {field("Freeze posts activity", r.freeze_posts_activity ? "Yes" : "No")}
            {field("Active nuclear note", r.active_nuclear_note ? "Yes" : "No")}
            {field("Nuclear note", r.nuclear_note)}
            {field("Created at", adminTime(r.created_at))}
            {field("Updated at", adminTime(r.updated_at))}
          </dl>
        </>
      );
      return screen(c, kit, `Show ${title}`, body);
    });

    router.get("/settings/new", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit")) return c.notFound();
      return settingForm(c, null, {
        freezeAccounts: false,
        freezePosts: false,
        activeNuclearNote: false,
        nuclearNote: "",
      });
    });

    router.get("/settings/:id/edit", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit")) return c.notFound();
      const r = await settingById(kit.db, c.req.param("id"));
      if (r === null) return c.notFound();
      return settingForm(c, r, {
        freezeAccounts: r.freeze_accounts_activity,
        freezePosts: r.freeze_posts_activity,
        activeNuclearNote: r.active_nuclear_note,
        nuclearNote: r.nuclear_note,
      });
    });

    // What the New and Edit forms sent.
    const settingValues = (form: Record<string, unknown>) => ({
      freezeAccounts: form["freeze_accounts_activity"] === "yes",
      freezePosts: form["freeze_posts_activity"] === "yes",
      activeNuclearNote: form["active_nuclear_note"] === "yes",
      nuclearNote: typeof form["nuclear_note"] === "string" ? form["nuclear_note"] : "",
    });

    router.post("/settings/new", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit") || actor.personId === null) return c.notFound();
      const v = settingValues(await c.req.parseBody());
      const id = await addSetting(kit.db, v);
      await record(actor, "setting-create", null, id);
      return c.redirect(
        withNote(`/admin/settings/${id}`, "Setting was successfully created."),
        303,
      );
    });

    router.post("/settings/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit") || actor.personId === null) return c.notFound();
      const r = await settingById(kit.db, c.req.param("id"));
      if (r === null) return c.notFound();
      const v = settingValues(await c.req.parseBody());
      await writeSetting(kit.db, r.id, v);
      await record(actor, "setting-update", null, r.id);
      return c.redirect(
        withNote(`/admin/settings/${r.id}`, "Setting was successfully updated."),
        303,
      );
    });

    router.post("/settings/:id/destroy", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit") || actor.personId === null) return c.notFound();
      const r = await settingById(kit.db, c.req.param("id"));
      if (r === null) return c.notFound();
      await removeSetting(kit.db, r.id);
      await record(actor, "setting-destroy", null, r.id);
      return c.redirect(withNote("/admin/settings", "Setting was successfully destroyed."), 303);
    });

    router.get("/home_videos", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const page = pageOf(c);
      const all = await homeVideos(kit.db);
      const shown = all.slice((page - 1) * 20, page * 20);
      const canChange = allowed(actor, "posts.admin-edit");
      const body = (
        <>
          <p>
            <a href="/master_admin">Master Admin Area</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Home Videos</h1>
          </div>
          <div class="chat-table">
            <table class="old-table admin-table">
              <thead>
                <tr>
                  <th>Id</th>
                  <th>Title</th>
                  <th>Url</th>
                  <th>Created at</th>
                  <th>Updated at</th>
                  {canChange ? <th></th> : null}
                </tr>
              </thead>
              <tbody>
                {shown.map((v) => (
                  <tr>
                    <td>
                      <a href={`/admin/home_videos/${v.id}`}>{short(v.id)}</a>
                    </td>
                    <td>
                      <a href={`/admin/home_videos/${v.id}`}>{v.title}</a>
                    </td>
                    <td>
                      <a href={`/admin/home_videos/${v.id}`}>{cut(v.url)}</a>
                    </td>
                    <td>{adminTime(v.created_at)}</td>
                    <td>{adminTime(v.updated_at)}</td>
                    {canChange ? (
                      <td>
                        <form
                          method="post"
                          action={`/admin/home_videos/${v.id}/destroy`}
                          onsubmit="return confirm('Are you sure?')"
                        >
                          <button class="as-link admin-danger" type="submit">
                            Destroy
                          </button>
                        </form>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pages page={page} more={all.length > page * 20} path="/admin/home_videos" />
        </>
      );
      return screen(c, kit, "Home Videos", body);
    });

    // One home video's page, as the old Administrate show page: Id, Title, Url, Created at,
    // Updated at, with a Destroy button.
    router.get("/home_videos/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const v = await homeVideoById(kit.db, c.req.param("id"));
      if (v === null) return c.notFound();
      const title = `Home Video #${short(v.id)}`;
      const canChange = allowed(actor, "posts.admin-edit");
      const field = (label: string, value: unknown) => (
        <>
          <dt class="attribute-label">{label}</dt>
          <dd class="attribute-data">{value}</dd>
        </>
      );
      const body = (
        <>
          <p>
            <a href="/admin/home_videos">Home Videos</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Show {title}</h1>
            {canChange ? (
              <form
                class="inline"
                method="post"
                action={`/admin/home_videos/${v.id}/destroy`}
                onsubmit="return confirm('Are you sure?')"
              >
                <button class="button button-danger" type="submit">
                  Destroy
                </button>
              </form>
            ) : null}
          </div>
          <dl class="admin-fields">
            {field("Id", short(v.id))}
            {field("Title", v.title)}
            {field("Url", v.url)}
            {field("Created at", adminTime(v.created_at))}
            {field("Updated at", adminTime(v.updated_at))}
          </dl>
        </>
      );
      return screen(c, kit, `Show ${title}`, body);
    });

    // The old Destroy on a home video removes the record and returns to the list.
    router.post("/home_videos/:id/destroy", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit") || actor.personId === null) return c.notFound();
      const v = await homeVideoById(kit.db, c.req.param("id"));
      if (v === null) return c.notFound();
      await removeHomeVideo(kit.db, v.id);
      await record(actor, "home-video-destroy", null, v.id);
      return c.redirect(
        withNote("/admin/home_videos", "Home video was successfully destroyed."),
        303,
      );
    });

    // The old master admin Impact list (dashboards/impact): every achievement or badge, 20 a
    // page, with the person who earned it and a Destroy that removes it. The old page's exact
    // columns were not in this repo, so the fields follow the Administrate default for an
    // Impact: Id, Badge, Description, User, Created at, Updated at.
    router.get("/impacts", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const page = pageOf(c);
      const all = await impacts(kit.db);
      const shown = all.slice((page - 1) * 20, page * 20);
      const who = await names(shown.map((i) => i.personId));
      const canChange = allowed(actor, "posts.admin-edit");
      const body = (
        <>
          <p>
            <a href="/master_admin">Master Admin Area</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Impacts</h1>
          </div>
          <div class="chat-table">
            <table class="old-table admin-table">
              <thead>
                <tr>
                  <th>Id</th>
                  <th>Badge</th>
                  <th>Description</th>
                  <th>User</th>
                  <th>Created at</th>
                  <th>Updated at</th>
                  {canChange ? <th></th> : null}
                </tr>
              </thead>
              <tbody>
                {shown.map((i) => (
                  <tr>
                    <td>
                      <a href={`/admin/impacts/${i.id}`}>{short(i.id)}</a>
                    </td>
                    <td>
                      <a href={`/admin/impacts/${i.id}`}>{i.badge}</a>
                    </td>
                    <td>
                      <a href={`/admin/impacts/${i.id}`}>{cut(i.description)}</a>
                    </td>
                    <td>
                      <a href={`/admin/impacts/${i.id}`}>{who.get(i.personId) ?? ""}</a>
                    </td>
                    <td>{adminTime(i.at)}</td>
                    <td>{adminTime(i.at)}</td>
                    {canChange ? (
                      <td>
                        <form
                          method="post"
                          action={`/admin/impacts/${i.id}/destroy`}
                          onsubmit="return confirm('Are you sure?')"
                        >
                          <button class="as-link admin-danger" type="submit">
                            Destroy
                          </button>
                        </form>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pages page={page} more={all.length > page * 20} path="/admin/impacts" />
        </>
      );
      return screen(c, kit, "Impacts", body);
    });

    // One impact's page, as the old Administrate show page: Id, Badge, Description, User,
    // Created at, Updated at, with a Destroy button.
    router.get("/impacts/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const i = await impactById(kit.db, c.req.param("id"));
      if (i === null) return c.notFound();
      const who = await names([i.personId]);
      const title = `Impact #${short(i.id)}`;
      const canChange = allowed(actor, "posts.admin-edit");
      const body = (
        <>
          <p>
            <a href="/admin/impacts">Impacts</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Show {title}</h1>
            {canChange ? (
              <form
                class="inline"
                method="post"
                action={`/admin/impacts/${i.id}/destroy`}
                onsubmit="return confirm('Are you sure?')"
              >
                <button class="button button-danger" type="submit">
                  Destroy
                </button>
              </form>
            ) : null}
          </div>
          <dl class="admin-fields">
            {field("Id", short(i.id))}
            {field("Badge", i.badge)}
            {field("Description", i.description)}
            {field("User", who.get(i.personId) ?? "")}
            {field("Created at", adminTime(i.at))}
            {field("Updated at", adminTime(i.at))}
          </dl>
        </>
      );
      return screen(c, kit, `Show ${title}`, body);
    });

    // The old Destroy on an impact removes the record and returns to the list.
    router.post("/impacts/:id/destroy", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit") || actor.personId === null) return c.notFound();
      const i = await impactById(kit.db, c.req.param("id"));
      if (i === null) return c.notFound();
      await removeImpact(kit.db, i.id);
      await record(actor, "impact-destroy", null, i.id);
      return c.redirect(withNote("/admin/impacts", "Impact was successfully destroyed."), 303);
    });

    // One questionnaire's page, as the old master admin show page: Id, Name, Description,
    // Created at, Updated at, with Edit and Destroy buttons.
    router.get("/questionnaires/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const q = await questionnaireById(kit.db, c.req.param("id"));
      if (q === null) return c.notFound();
      const title = `Questionnaire #${short(q.id)}`;
      const canChange = allowed(actor, "posts.admin-edit");
      const body = (
        <>
          <p>
            <a href="/master_admin">Master Admin Area</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Show {title}</h1>
            {canChange ? (
              <>
                <a class="button button-main" href={`/admin/questionnaires/${q.id}/edit`}>
                  Edit {title}
                </a>
                <form
                  class="inline"
                  method="post"
                  action={`/admin/questionnaires/${q.id}/destroy`}
                  onsubmit="return confirm('Are you sure?')"
                >
                  <button class="button button-danger" type="submit">
                    Destroy
                  </button>
                </form>
              </>
            ) : null}
          </div>
          <dl class="admin-fields">
            {field("Id", short(q.id))}
            {field("Name", q.name)}
            {field("Description", q.description)}
            {field("Created at", adminTime(q.at))}
            {field("Updated at", adminTime(q.updatedAt))}
          </dl>
        </>
      );
      return screen(c, kit, `Show ${title}`, body);
    });

    // The old Destroy on a questionnaire removes the record itself.
    router.post("/questionnaires/:id/destroy", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit") || actor.personId === null) return c.notFound();
      const q = await questionnaireById(kit.db, c.req.param("id"));
      if (q === null) return c.notFound();
      await removeQuestionnaire(kit.db, q.id);
      await record(actor, "questionnaire-destroy", null, q.id);
      return c.redirect(withNote("/admin", "Questionnaire was successfully destroyed."), 303);
    });

    // The old admin TokenAnsDebate pages (dashboards/token_ans_debate): the answers to
    // questions and the arguments in debates, each with the token it answers, the person and
    // the post. The old list showed Content, Post token, User and Post, 20 a page.
    const replyTitle = (r: AdminReply) => `TokenAnsDebate #${short(r.id)}`;
    const replyForm = async (
      c: Context,
      r: AdminReply | null,
      v: { body: string; side: string; personId: string; tokenId: string },
      problem = "",
    ) => {
      const people = await everyone(kit.db);
      const heading = r === null ? "New TokenAnsDebate" : `Edit ${replyTitle(r)}`;
      const action =
        r === null ? "/admin/token_ans_debates/new" : `/admin/token_ans_debates/${r.id}`;
      const body = (
        <>
          <p>
            <a href="/admin/token_ans_debates">Token Ans Debates</a>
          </p>
          <div class="admin-head">
            <h1>{heading}</h1>
            {r === null ? null : (
              <a class="button button-main" href={`/admin/token_ans_debates/${r.id}`}>
                Show {replyTitle(r)}
              </a>
            )}
          </div>
          {problem === "" ? null : (
            <div class="notice warning" role="alert">
              <h2>1 error prohibited this token ans debate from being saved:</h2>
              <ul>
                <li>{problem}</li>
              </ul>
            </div>
          )}
          <form class="admin-form" method="post" action={action}>
            <TextArea label="Content" name="content" value={v.body} />
            <Select
              label="User"
              name="user"
              value={v.personId}
              choices={[
                { value: "", label: "" },
                ...people.map((p) => ({ value: p.personId, label: p.name })),
              ]}
            />
            <Select
              label="Debate type"
              name="debate_type"
              value={v.side}
              choices={[
                { value: "", label: "" },
                { value: "answer", label: "answer" },
                { value: "for", label: "for" },
                { value: "neutral", label: "neutral" },
                { value: "against", label: "against" },
              ]}
            />
            <Field label="Post token" name="post_token" value={v.tokenId} />
            <Button label={r === null ? "Create TokenAnsDebate" : "Update TokenAnsDebate"} />
          </form>
        </>
      );
      return screen(c, kit, heading, body);
    };

    router.get("/token_ans_debates", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.open")) return c.notFound();
      const page = pageOf(c);
      const all = await allReplies(kit.db);
      const shown = all.slice((page - 1) * 20, page * 20);
      const who = await names(shown.map((r) => r.personId));
      const canChange = allowed(actor, "posts.admin-edit");
      const body = (
        <>
          <p>
            <a href="/admin">Admin Area</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Token Ans Debates</h1>
            {canChange ? (
              <a class="button button-main" href="/admin/token_ans_debates/new">
                New token ans debate
              </a>
            ) : null}
          </div>
          <div class="chat-table">
            <table class="old-table admin-table">
              <thead>
                <tr>
                  <th>Content</th>
                  <th>Post token</th>
                  <th>User</th>
                  <th>Post</th>
                  {canChange ? <th></th> : null}
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr>
                    <td>
                      <a href={`/admin/token_ans_debates/${r.id}`}>{cut(r.body)}</a>
                    </td>
                    <td>
                      <a href={`/admin/token_ans_debates/${r.id}`}>
                        {`${TOKEN_NAMES[r.tokenKind]} #${short(r.tokenId)}`}
                      </a>
                    </td>
                    <td>
                      <a href={`/admin/token_ans_debates/${r.id}`}>{who.get(r.personId) ?? ""}</a>
                    </td>
                    <td>
                      <a href={`/admin/token_ans_debates/${r.id}`}>{short(r.postId)}</a>
                    </td>
                    {canChange ? (
                      <td>
                        <form
                          method="post"
                          action={`/admin/token_ans_debates/${r.id}/destroy`}
                          onsubmit="return confirm('Are you sure?')"
                        >
                          <button class="as-link admin-danger" type="submit">
                            Destroy
                          </button>
                        </form>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pages page={page} more={all.length > page * 20} path="/admin/token_ans_debates" />
        </>
      );
      return screen(c, kit, "Token Ans Debates", body);
    });

    router.get("/token_ans_debates/new", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit")) return c.notFound();
      return replyForm(c, null, { body: "", side: "", personId: "", tokenId: "" });
    });

    router.post("/token_ans_debates/new", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit") || actor.personId === null) return c.notFound();
      const form = await c.req.parseBody();
      const v = {
        body: typeof form["content"] === "string" ? form["content"] : "",
        side: typeof form["debate_type"] === "string" ? form["debate_type"] : "",
        personId: typeof form["user"] === "string" ? form["user"] : "",
        tokenId: typeof form["post_token"] === "string" ? form["post_token"] : "",
      };
      if (v.personId === "" || (await nameOf(kit.db, v.personId)) === null)
        return replyForm(c, null, v, "User must exist");
      if (!["answer", "for", "neutral", "against"].includes(v.side))
        return replyForm(c, null, v, "Debate type is not included in the list");
      const made = await addReply(kit.db, v.tokenId, v.personId, v.side, v.body);
      if (made === null) return replyForm(c, null, v, "Post token must exist");
      await record(actor, "token-ans-debate-create", null, made);
      return c.redirect(
        withNote("/admin/token_ans_debates", "TokenAnsDebate was successfully created."),
        303,
      );
    });

    router.get("/token_ans_debates/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.open")) return c.notFound();
      const r = await replyById(kit.db, c.req.param("id"));
      if (r === null) return c.notFound();
      const who = await names([r.personId]);
      const post = await adminPost(kit.db, r.postId);
      const title = replyTitle(r);
      const canChange = allowed(actor, "posts.admin-edit");
      const body = (
        <>
          <p>
            <a href="/admin/token_ans_debates">Token Ans Debates</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Show {title}</h1>
            {canChange ? (
              <>
                <a class="button button-main" href={`/admin/token_ans_debates/${r.id}/edit`}>
                  Edit {title}
                </a>
                <form
                  class="inline"
                  method="post"
                  action={`/admin/token_ans_debates/${r.id}/destroy`}
                  onsubmit="return confirm('Are you sure?')"
                >
                  <button class="button button-danger" type="submit">
                    Destroy
                  </button>
                </form>
              </>
            ) : null}
          </div>
          <dl class="admin-fields">
            {field("Content", <PostText html={r.body} />)}
            {field(
              "Post token",
              <a href={`/tokens/${r.tokenId}`}>
                {`${TOKEN_NAMES[r.tokenKind]} #${short(r.tokenId)}`}
              </a>,
            )}
            {field("User", who.get(r.personId) ?? "")}
            {field(
              "Post",
              post === null ? "" : <a href={`/admin/posts/${post.number}`}>{post.title}</a>,
            )}
            {field("Likes", String(r.ups))}
            {field("Flags", String(r.downs))}
            {field("Id", short(r.id))}
            {field("Debate type", r.side)}
            {field("Created at", adminTime(r.at))}
            {field("Updated at", adminTime(r.at))}
          </dl>
        </>
      );
      return screen(c, kit, `Show ${title}`, body);
    });

    router.get("/token_ans_debates/:id/edit", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit")) return c.notFound();
      const r = await replyById(kit.db, c.req.param("id"));
      if (r === null) return c.notFound();
      return replyForm(c, r, {
        body: r.body,
        side: r.side,
        personId: r.personId,
        tokenId: r.tokenId,
      });
    });

    router.post("/token_ans_debates/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit") || actor.personId === null) return c.notFound();
      const r = await replyById(kit.db, c.req.param("id"));
      if (r === null) return c.notFound();
      const form = await c.req.parseBody();
      const v = {
        body: typeof form["content"] === "string" ? form["content"] : "",
        side: typeof form["debate_type"] === "string" ? form["debate_type"] : "",
        personId: typeof form["user"] === "string" ? form["user"] : "",
        tokenId: typeof form["post_token"] === "string" ? form["post_token"] : "",
      };
      if (v.personId === "" || (await nameOf(kit.db, v.personId)) === null)
        return replyForm(c, r, v, "User must exist");
      await writeReply(kit.db, r.id, v.body);
      await record(actor, "token-ans-debate-update", null, r.id);
      return c.redirect(
        withNote(`/admin/token_ans_debates/${r.id}`, "TokenAnsDebate was successfully updated."),
        303,
      );
    });

    router.post("/token_ans_debates/:id/destroy", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit") || actor.personId === null) return c.notFound();
      const r = await replyById(kit.db, c.req.param("id"));
      if (r === null) return c.notFound();
      await removeReply(kit.db, r.id);
      await record(actor, "token-ans-debate-destroy", null, r.id);
      return c.redirect(
        withNote("/admin/token_ans_debates", "TokenAnsDebate was successfully destroyed."),
        303,
      );
    });

    // Invitations, as the old admin list: Email, Invited by, Created at, and a Destroy that
    // removes the invitation waiting to become an account.
    router.get("/invitations", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.open")) return c.notFound();
      const page = pageOf(c);
      const all = await invites(kit.db);
      const shown = all.slice((page - 1) * 20, page * 20);
      const who = await names(shown.map((a) => a.invitedBy));
      const canChange = allowed(actor, "posts.admin-edit");
      const body = (
        <>
          <p>
            <a href="/admin">Admin Area</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Invitations</h1>
          </div>
          <div class="chat-table">
            <table class="old-table admin-table">
              <thead>
                <tr>
                  <th>Email</th>
                  <th>Invited by</th>
                  <th>Created at</th>
                  {canChange ? <th></th> : null}
                </tr>
              </thead>
              <tbody>
                {shown.map((a) => (
                  <tr>
                    <td>
                      <a href={`/admin/invitations/${encodeURIComponent(a.email)}`}>{a.email}</a>
                    </td>
                    <td>
                      <a href={`/admin/invitations/${encodeURIComponent(a.email)}`}>
                        {who.get(a.invitedBy) ?? ""}
                      </a>
                    </td>
                    <td>
                      <a href={`/admin/invitations/${encodeURIComponent(a.email)}`}>
                        {adminTime(a.madeAt)}
                      </a>
                    </td>
                    {canChange ? (
                      <td>
                        <form
                          method="post"
                          action={`/admin/invitations/${encodeURIComponent(a.email)}/destroy`}
                          onsubmit="return confirm('Are you sure?')"
                        >
                          <button class="as-link admin-danger" type="submit">
                            Destroy
                          </button>
                        </form>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pages page={page} more={all.length > page * 20} path="/admin/invitations" />
        </>
      );
      return screen(c, kit, "Invitations", body);
    });

    router.get("/invitations/:email", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.open")) return c.notFound();
      const email = c.req.param("email");
      const found = (await invites(kit.db)).find((a) => a.email === email);
      if (found === undefined) return c.notFound();
      const who = await names([found.invitedBy]);
      const title = `Invitation #${short(found.email)}`;
      const body = (
        <>
          <p>
            <a href="/admin/invitations">Invitations</a>
          </p>
          <div class="admin-head">
            <h1>Show {title}</h1>
          </div>
          <dl class="admin-fields">
            {field("Email", found.email)}
            {field("Invited by", who.get(found.invitedBy) ?? "")}
            {field("Created at", adminTime(found.madeAt))}
          </dl>
        </>
      );
      return screen(c, kit, `Show ${title}`, body);
    });

    router.post("/invitations/:email/destroy", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit")) return c.notFound();
      const email = c.req.param("email");
      const gone = await dropInvite(kit.db, email);
      if (!gone) return c.notFound();
      await record(actor, "invitation-destroy", null, email);
      return c.redirect(
        withNote("/admin/invitations", "Invitation was successfully destroyed."),
        303,
      );
    });

    // Admin Notices, as the old master_admin/admin_notices dashboard: the notices master
    // admins write, with their words, whether they are active, and New, Edit and Destroy.
    // Newest first, 20 a page.
    type Notice = {
      id: string;
      notice: string;
      active: boolean;
      created_at: Date;
      updated_at: Date;
    };
    const notices = async (): Promise<Notice[]> =>
      kit.db.sql<Notice[]>`
        select id, notice, active, created_at, updated_at from admin_notices
        order by created_at desc, id limit 500
      `;
    const noticeById = async (id: string): Promise<Notice | null> => {
      const rows = await kit.db.sql<Notice[]>`
        select id, notice, active, created_at, updated_at from admin_notices where id = ${id}
      `;
      return rows[0] ?? null;
    };
    const NoticeForm = (props: { n: Notice | null }) => (
      <form
        method="post"
        action={props.n === null ? "/admin/notices" : `/admin/notices/${props.n.id}`}
      >
        <TextArea label="Notice" name="notice" value={props.n?.notice ?? ""} />
        <Check label="Active" name="active" checked={props.n?.active ?? false} />
        <Button label={props.n === null ? "Create Admin notice" : "Update Admin notice"} />
      </form>
    );

    router.get("/notices", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const page = pageOf(c);
      const all = await notices();
      const shown = all.slice((page - 1) * 20, page * 20);
      const canChange = allowed(actor, "posts.admin-edit");
      const body = (
        <>
          <p>
            <a href="/master_admin">Master Admin Area</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Admin Notices</h1>
            {canChange ? (
              <a class="button button-main" href="/admin/notices/new">
                New admin notice
              </a>
            ) : null}
          </div>
          <div class="chat-table">
            <table class="old-table admin-table">
              <thead>
                <tr>
                  <th>Id</th>
                  <th>Notice</th>
                  <th>Active</th>
                  <th>Created at</th>
                  <th>Updated at</th>
                  {canChange ? (
                    <>
                      <th></th>
                      <th></th>
                    </>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {shown.map((n) => (
                  <tr>
                    <td>
                      <a href={`/admin/notices/${n.id}`}>{short(n.id)}</a>
                    </td>
                    <td>
                      <a href={`/admin/notices/${n.id}`}>{cut(n.notice)}</a>
                    </td>
                    <td>
                      <a href={`/admin/notices/${n.id}`}>{String(n.active)}</a>
                    </td>
                    <td>
                      <a href={`/admin/notices/${n.id}`}>{adminTime(n.created_at)}</a>
                    </td>
                    <td>
                      <a href={`/admin/notices/${n.id}`}>{adminTime(n.updated_at)}</a>
                    </td>
                    {canChange ? (
                      <>
                        <td>
                          <a href={`/admin/notices/${n.id}/edit`}>Edit</a>
                        </td>
                        <td>
                          <form
                            method="post"
                            action={`/admin/notices/${n.id}/destroy`}
                            onsubmit="return confirm('Are you sure?')"
                          >
                            <button class="as-link admin-danger" type="submit">
                              Destroy
                            </button>
                          </form>
                        </td>
                      </>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pages page={page} more={all.length > page * 20} path="/admin/notices" />
        </>
      );
      return screen(c, kit, "Admin Notices", body);
    });

    router.get("/notices/new", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit")) return c.notFound();
      const body = (
        <>
          <p>
            <a href="/admin/notices">Admin Notices</a>
          </p>
          <h1>New Admin notice</h1>
          <NoticeForm n={null} />
        </>
      );
      return screen(c, kit, "New Admin notice", body);
    });

    router.get("/notices/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const n = await noticeById(c.req.param("id"));
      if (n === null) return c.notFound();
      const canChange = allowed(actor, "posts.admin-edit");
      const title = `Admin notice #${short(n.id)}`;
      const body = (
        <>
          <p>
            <a href="/admin/notices">Admin Notices</a>
          </p>
          <div class="admin-head">
            <h1>Show {title}</h1>
            {canChange ? (
              <>
                <a class="button button-main" href={`/admin/notices/${n.id}/edit`}>
                  Edit {title}
                </a>
                <form
                  class="inline"
                  method="post"
                  action={`/admin/notices/${n.id}/destroy`}
                  onsubmit="return confirm('Are you sure?')"
                >
                  <button class="button button-danger" type="submit">
                    Destroy
                  </button>
                </form>
              </>
            ) : null}
          </div>
          <dl class="admin-fields">
            {field("Notice", n.notice)}
            {field("Active", String(n.active))}
            {field("Created at", adminTime(n.created_at))}
            {field("Updated at", adminTime(n.updated_at))}
          </dl>
        </>
      );
      return screen(c, kit, `Show ${title}`, body);
    });

    router.get("/notices/:id/edit", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit")) return c.notFound();
      const n = await noticeById(c.req.param("id"));
      if (n === null) return c.notFound();
      const body = (
        <>
          <p>
            <a href="/admin/notices">Admin Notices</a>
          </p>
          <h1>Edit Admin notice #{short(n.id)}</h1>
          <NoticeForm n={n} />
        </>
      );
      return screen(c, kit, "Edit Admin notice", body);
    });

    const saveNotice = async (c: Context, id: string | null) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit")) return c.notFound();
      const f = await c.req.parseBody();
      const notice = (typeof f["notice"] === "string" ? f["notice"] : "").trim().slice(0, 5000);
      const active = f["active"] === "yes";
      const back = (note: string) => c.redirect(withNote("/admin/notices", note), 303);
      if (notice === "") return back("Notice can't be blank");
      if (id === null) {
        const made = newId();
        await kit.db.sql`
          insert into admin_notices (id, notice, active) values (${made}, ${notice}, ${active})
        `;
        await record(actor, "admin-notice-create", null, notice);
        return back("Admin notice was successfully created.");
      }
      await kit.db.sql`
        update admin_notices set notice = ${notice}, active = ${active},
          updated_at = clock_timestamp()
        where id = ${id}
      `;
      await record(actor, "admin-notice-update", null, notice);
      return back("Admin notice was successfully updated.");
    };

    router.post("/notices", (c) => saveNotice(c, null));
    router.post("/notices/:id", (c) => {
      const id = c.req.param("id");
      return isId(id) ? saveNotice(c, id) : c.notFound();
    });
    router.post("/notices/:id/destroy", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit")) return c.notFound();
      const id = c.req.param("id");
      if (!isId(id)) return c.notFound();
      await kit.db.sql`delete from admin_notices where id = ${id}`;
      await record(actor, "admin-notice-destroy", null, id);
      return c.redirect(
        withNote("/admin/notices", "Admin notice was successfully destroyed."),
        303,
      );
    });
    // User Assistant Documents, as the old master_admin/user_assistant_documents dashboard:
    // the documents the AI helper writes for people, with their title, change log, description,
    // the PDF file itself, who they are for, and New, Edit and Destroy. Newest first, 20 a page.
    type Doc = {
      id: string;
      title: string;
      description: string;
      change_log: string;
      file_type: string;
      file_key: string | null;
      person_id: string | null;
      created_at: Date;
      updated_at: Date;
    };
    const docs = async (): Promise<Doc[]> =>
      kit.db.sql<Doc[]>`
        select id, title, description, change_log, file_type, file_key, person_id,
          created_at, updated_at
        from admin_user_assistant_documents order by created_at desc, id limit 500
      `;
    const docById = async (id: string): Promise<Doc | null> => {
      const rows = await kit.db.sql<Doc[]>`
        select id, title, description, change_log, file_type, file_key, person_id,
          created_at, updated_at
        from admin_user_assistant_documents where id = ${id}
      `;
      return rows[0] ?? null;
    };
    const DocForm = (props: { d: Doc | null }) => (
      <form
        class="admin-form"
        method="post"
        enctype="multipart/form-data"
        action={props.d === null ? "/admin/user-documents" : `/admin/user-documents/${props.d.id}`}
      >
        <Field label="Title" name="title" value={props.d?.title ?? ""} />
        <TextArea label="Description" name="description" value={props.d?.description ?? ""} />
        <FileField label="File" name="file" accept="application/pdf" />
        <Field label="File type" name="file_type" value={props.d?.file_type ?? ""} />
        <TextArea label="Change log" name="change_log" value={props.d?.change_log ?? ""} />
        <Button
          label={
            props.d === null ? "Create User assistant document" : "Update User assistant document"
          }
        />
      </form>
    );

    router.get("/user-documents", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const page = pageOf(c);
      const all = await docs();
      const shown = all.slice((page - 1) * 20, page * 20);
      const canChange = allowed(actor, "posts.admin-edit");
      const body = (
        <>
          <p>
            <a href="/master_admin">Master Admin Area</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>User Assistant Documents</h1>
            {canChange ? (
              <a class="button button-main" href="/admin/user-documents/new">
                New user assistant document
              </a>
            ) : null}
          </div>
          <div class="chat-table">
            <table class="old-table admin-table">
              <thead>
                <tr>
                  <th>Id</th>
                  <th>Title</th>
                  <th>Change log</th>
                  {canChange ? (
                    <>
                      <th></th>
                      <th></th>
                    </>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {shown.map((d) => (
                  <tr>
                    <td>
                      <a href={`/admin/user-documents/${d.id}`}>{short(d.id)}</a>
                    </td>
                    <td>
                      <a href={`/admin/user-documents/${d.id}`}>{cut(d.title)}</a>
                    </td>
                    <td>
                      <a href={`/admin/user-documents/${d.id}`}>{cut(d.change_log)}</a>
                    </td>
                    {canChange ? (
                      <>
                        <td>
                          <a href={`/admin/user-documents/${d.id}/edit`}>Edit</a>
                        </td>
                        <td>
                          <form
                            method="post"
                            action={`/admin/user-documents/${d.id}/destroy`}
                            onsubmit="return confirm('Are you sure?')"
                          >
                            <button class="as-link admin-danger" type="submit">
                              Destroy
                            </button>
                          </form>
                        </td>
                      </>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pages page={page} more={all.length > page * 20} path="/admin/user-documents" />
        </>
      );
      return screen(c, kit, "User Assistant Documents", body);
    });

    router.get("/user-documents/new", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit")) return c.notFound();
      const body = (
        <>
          <p>
            <a href="/admin/user-documents">User Assistant Documents</a>
          </p>
          <h1>New User assistant document</h1>
          <DocForm d={null} />
        </>
      );
      return screen(c, kit, "New User assistant document", body);
    });

    router.get("/user-documents/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const d = await docById(c.req.param("id"));
      if (d === null) return c.notFound();
      const canChange = allowed(actor, "posts.admin-edit");
      const who = d.person_id === null ? "" : ((await nameOf(kit.db, d.person_id)) ?? "");
      const title = `User assistant document #${short(d.id)}`;
      const body = (
        <>
          <p>
            <a href="/admin/user-documents">User Assistant Documents</a>
          </p>
          <div class="admin-head">
            <h1>Show {title}</h1>
            {canChange ? (
              <>
                <a class="button button-main" href={`/admin/user-documents/${d.id}/edit`}>
                  Edit {title}
                </a>
                <form
                  class="inline"
                  method="post"
                  action={`/admin/user-documents/${d.id}/destroy`}
                  onsubmit="return confirm('Are you sure?')"
                >
                  <button class="button button-danger" type="submit">
                    Destroy
                  </button>
                </form>
              </>
            ) : null}
          </div>
          <dl class="admin-fields">
            {field("Id", short(d.id))}
            {field("Change log", d.change_log)}
            {field("Description", d.description)}
            {field(
              "File",
              d.file_key === null ? (
                ""
              ) : (
                <a href={`/admin/user-documents/${d.id}/file`}>{d.file_type || "file"}</a>
              ),
            )}
            {field("Title", d.title)}
            {field("User", who)}
            {field("Created at", adminTime(d.created_at))}
            {field("Updated at", adminTime(d.updated_at))}
          </dl>
        </>
      );
      return screen(c, kit, `Show ${title}`, body);
    });

    // The document's own file, as the old show page linked to it.
    router.get("/user-documents/:id/file", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const d = await docById(c.req.param("id"));
      if (d === null || d.file_key === null) return c.notFound();
      const file = await kit.files.get(d.file_key);
      if (file === null) return c.notFound();
      return c.body(new Uint8Array(file.bytes), 200, {
        "content-type": file.type,
        "cache-control": "private, max-age=86400",
      });
    });

    router.get("/user-documents/:id/edit", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit")) return c.notFound();
      const d = await docById(c.req.param("id"));
      if (d === null) return c.notFound();
      const body = (
        <>
          <p>
            <a href="/admin/user-documents">User Assistant Documents</a>
          </p>
          <h1>Edit User assistant document #{short(d.id)}</h1>
          <DocForm d={d} />
        </>
      );
      return screen(c, kit, "Edit User assistant document", body);
    });

    const saveDoc = async (c: Context, id: string | null) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit")) return c.notFound();
      const f = await c.req.parseBody();
      const text = (k: string) => (typeof f[k] === "string" ? f[k] : "").trim().slice(0, 5000);
      const title = text("title");
      const description = text("description");
      const changeLog = text("change_log");
      const fileType = text("file_type");
      const back = (note: string) => c.redirect(withNote("/admin/user-documents", note), 303);
      if (title === "") return back("Title can't be blank");
      const made = id ?? newId();
      const before = id === null ? null : await docById(id);
      let fileKey = before?.file_key ?? null;
      const file = f["file"];
      if (file instanceof File && file.size > 0) {
        if (file.size > 10 * 1024 * 1024) return back("That file is too big.");
        const bytes = new Uint8Array(await file.arrayBuffer());
        const key = `admin/user-assistant-documents/${made}/file-${newId()}`;
        await kit.files.put(key, { bytes, type: file.type || "application/pdf" });
        if (fileKey !== null) await kit.files.remove(fileKey);
        fileKey = key;
      }
      if (id === null) {
        await kit.db.sql`
          insert into admin_user_assistant_documents
            (id, title, description, change_log, file_type, file_key, person_id)
          values (${made}, ${title}, ${description}, ${changeLog}, ${fileType}, ${fileKey},
            ${actor.personId})
        `;
        await record(actor, "user-assistant-document-create", null, title);
        return back("User assistant document was successfully created.");
      }
      await kit.db.sql`
        update admin_user_assistant_documents set title = ${title}, description = ${description},
          change_log = ${changeLog}, file_type = ${fileType}, file_key = ${fileKey},
          updated_at = clock_timestamp()
        where id = ${id}
      `;
      await record(actor, "user-assistant-document-update", null, title);
      return back("User assistant document was successfully updated.");
    };

    router.post("/user-documents", (c) => saveDoc(c, null));
    router.post("/user-documents/:id", (c) => {
      const id = c.req.param("id");
      return isId(id) ? saveDoc(c, id) : c.notFound();
    });
    router.post("/user-documents/:id/destroy", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit")) return c.notFound();
      const id = c.req.param("id");
      if (!isId(id)) return c.notFound();
      const d = await docById(id);
      if (d !== null && d.file_key !== null) await kit.files.remove(d.file_key);
      await kit.db.sql`delete from admin_user_assistant_documents where id = ${id}`;
      await record(actor, "user-assistant-document-destroy", null, id);
      return c.redirect(
        withNote("/admin/user-documents", "User assistant document was successfully destroyed."),
        303,
      );
    });

    // User Gigs, as the old admin dashboard over the user_gigs join table: a table of every
    // row (which person accepted which gig, and when), a search box, sortable headings, and
    // Show and Destroy on each row.
    const GIG_ORDERS = ["user", "gig", "created_at"] as const;
    const GIG_HEADS: [string, string][] = [
      ["user", "User"],
      ["gig", "Gig"],
      ["created_at", "Created at"],
    ];
    router.get("/user_gigs", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.open")) return c.notFound();
      const search = (c.req.query("search") ?? "").trim().slice(0, 200).toLowerCase();
      const orderRaw = c.req.query("order") ?? "";
      const order = (GIG_ORDERS as readonly string[]).includes(orderRaw) ? orderRaw : "";
      const desc = c.req.query("direction") === "desc";
      const page = pageOf(c);
      const all = await adminUserGigs(kit.db);
      const words = all.filter(
        (g) =>
          search === "" ||
          g.user.toLowerCase().includes(search) ||
          g.gigTitle.toLowerCase().includes(search),
      );
      const sorted = [...words].sort((a, b) => {
        const pick = (g: (typeof words)[number]): string | number =>
          order === "user"
            ? g.user
            : order === "gig"
              ? g.gigTitle
              : order === "created_at"
                ? g.at.getTime()
                : 0;
        const x = pick(a);
        const y = pick(b);
        const cmp =
          typeof x === "number" && typeof y === "number"
            ? x - y
            : String(x).localeCompare(String(y));
        return desc ? -cmp : cmp;
      });
      const shown = sorted.slice((page - 1) * 20, page * 20);
      const link = (changes: Record<string, string>) => {
        const p = new URLSearchParams();
        if (search !== "") p.set("search", search);
        if (order !== "") {
          p.set("order", order);
          p.set("direction", desc ? "desc" : "asc");
        }
        for (const [k, v] of Object.entries(changes)) p.set(k, v);
        const q = p.toString();
        return q === "" ? "/admin/user_gigs" : `/admin/user_gigs?${q}`;
      };
      const canChange = allowed(actor, "posts.admin-edit");
      const body = (
        <>
          <p>
            <a href="/admin">Admin Area</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>User Gigs</h1>
            <form class="admin-search" method="get" action="/admin/user_gigs" role="search">
              <label for="admin-search" title="Search">
                <Icon name="search" label="Search" />
              </label>
              <input
                id="admin-search"
                type="search"
                name="search"
                value={search}
                placeholder="Search User Gigs"
              />
              {search === "" ? null : <a href="/admin/user_gigs">Clear search</a>}
            </form>
          </div>
          <div class="chat-table">
            <table class="old-table admin-table">
              <thead>
                <tr>
                  {GIG_HEADS.map(([key, label]) => (
                    <th>
                      <a
                        href={link({
                          order: key,
                          direction: order === key && !desc ? "desc" : "asc",
                          page: "1",
                        })}
                      >
                        {label}
                        {order === key ? ARROWS[desc ? 1 : 0] : ""}
                      </a>
                    </th>
                  ))}
                  <th></th>
                  {canChange ? <th></th> : null}
                </tr>
              </thead>
              <tbody>
                {shown.map((g) => (
                  <tr>
                    <td>
                      <a href={`/admin/user_gigs/${g.id}`}>{g.user}</a>
                    </td>
                    <td>
                      <a href={`/admin/user_gigs/${g.id}`}>{g.gigTitle}</a>
                    </td>
                    <td>
                      <a href={`/admin/user_gigs/${g.id}`}>{adminTime(g.at)}</a>
                    </td>
                    <td>
                      <a href={`/admin/user_gigs/${g.id}`}>Show</a>
                    </td>
                    {canChange ? (
                      <td>
                        <form
                          method="post"
                          action={`/admin/user_gigs/${g.id}/destroy`}
                          onsubmit="return confirm('Are you sure?')"
                        >
                          <button class="as-link admin-danger" type="submit">
                            Destroy
                          </button>
                        </form>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pages page={page} more={sorted.length > page * 20} path="/admin/user_gigs" />
        </>
      );
      return screen(c, kit, "User Gigs", body);
    });

    // One UserGig row's page, as the old admin show page.
    router.get("/user_gigs/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.open")) return c.notFound();
      const g = await adminUserGig(kit.db, c.req.param("id"));
      if (g === null) return c.notFound();
      const title = `UserGig #${short(g.id)}`;
      const body = (
        <>
          <p>
            <a href="/admin/user_gigs">User Gigs</a>
          </p>
          <div class="admin-head">
            <h1>Show {title}</h1>
          </div>
          <dl class="admin-fields">
            {field("User", g.user)}
            {field("Gig", <a href={`/bartering/gigs/${g.gigId}`}>{g.gigTitle}</a>)}
            {field("Created at", adminTime(g.at))}
            {field("Updated at", adminTime(g.at))}
          </dl>
        </>
      );
      return screen(c, kit, `Show ${title}`, body);
    });

    router.post("/user_gigs/:id/destroy", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit")) return c.notFound();
      const g = await adminUserGig(kit.db, c.req.param("id"));
      if (g === null) return c.notFound();
      await adminDestroyUserGig(kit.db, g.id);
      await record(actor, "user-gig-destroy", null, g.id);
      return c.redirect(withNote("/admin/user_gigs", "UserGig was successfully destroyed."), 303);
    });

    // Email Templates, as the old admin dashboard over the email_templates table: a table of
    // every template (Id, Name, Subject, Created at, Updated at), with Show, Edit and Destroy,
    // and a New email template button. The wording itself is kept by the email-wording room.
    const TEMPLATE_HEADS: [string, string][] = [
      ["id", "Id"],
      ["name", "Name"],
      ["subject", "Subject"],
      ["created_at", "Created at"],
      ["updated_at", "Updated at"],
    ];
    router.get("/email_templates", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.open")) return c.notFound();
      const page = pageOf(c);
      const all = await emailTemplates(kit.db);
      const shown = all.slice((page - 1) * 20, page * 20);
      const canChange = allowed(actor, "posts.admin-edit");
      const body = (
        <>
          <p>
            <a href="/admin">Admin Area</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Email Templates</h1>
            {canChange ? (
              <a class="button button-main" href="/admin/email_templates/new">
                New email template
              </a>
            ) : null}
          </div>
          <div class="chat-table">
            <table class="old-table admin-table">
              <thead>
                <tr>
                  {TEMPLATE_HEADS.map(([, label]) => (
                    <th>{label}</th>
                  ))}
                  <th></th>
                  {canChange ? (
                    <>
                      <th></th>
                      <th></th>
                    </>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {shown.map((t) => (
                  <tr>
                    <td>
                      <a href={`/admin/email_templates/${t.id}`}>{short(t.id)}</a>
                    </td>
                    <td>
                      <a href={`/admin/email_templates/${t.id}`}>{t.name}</a>
                    </td>
                    <td>
                      <a href={`/admin/email_templates/${t.id}`}>{cut(t.subject)}</a>
                    </td>
                    <td>
                      <a href={`/admin/email_templates/${t.id}`}>{adminTime(t.at)}</a>
                    </td>
                    <td>
                      <a href={`/admin/email_templates/${t.id}`}>{adminTime(t.at)}</a>
                    </td>
                    <td>
                      <a href={`/admin/email_templates/${t.id}`}>Show</a>
                    </td>
                    {canChange ? (
                      <>
                        <td>
                          <a href={`/admin/email_templates/${t.id}/edit`}>Edit</a>
                        </td>
                        <td>
                          <form
                            method="post"
                            action={`/admin/email_templates/${t.id}/destroy`}
                            onsubmit="return confirm('Are you sure?')"
                          >
                            <button class="as-link admin-danger" type="submit">
                              Destroy
                            </button>
                          </form>
                        </td>
                      </>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pages page={page} more={all.length > page * 20} path="/admin/email_templates" />
        </>
      );
      return screen(c, kit, "Email Templates", body);
    });

    // The New and Edit forms, as the old admin form: Name, Subject, Body.
    const templateForm = async (
      c: Context,
      t: { id: string; name: string; subject: string; body: string } | null,
      v: { name: string; subject: string; body: string },
      problem = "",
    ) => {
      const heading = t === null ? "New Email Template" : `Edit ${t.name}`;
      const action = t === null ? "/admin/email_templates/new" : `/admin/email_templates/${t.id}`;
      const body = (
        <>
          <p>
            <a href="/admin/email_templates">Email Templates</a>
          </p>
          <div class="admin-head">
            <h1>{heading}</h1>
            {t === null ? null : (
              <a class="button button-main" href={`/admin/email_templates/${t.id}`}>
                Show {t.name}
              </a>
            )}
          </div>
          {problem === "" ? null : (
            <div class="notice warning" role="alert">
              <h2>1 error prohibited this email template from being saved:</h2>
              <ul>
                <li>{problem}</li>
              </ul>
            </div>
          )}
          <form class="admin-form" method="post" action={action}>
            <Field label="Name" name="name" value={v.name} />
            <Field label="Subject" name="subject" value={v.subject} />
            <TextArea label="Body" name="body" value={v.body} big />
            <Button label={t === null ? "Create Email template" : "Update Email template"} />
          </form>
        </>
      );
      return screen(c, kit, heading, body);
    };

    const sentTemplate = async (c: Context) => {
      const form = await c.req.formData();
      const at = (name: string) => String(form.get(name) ?? "").slice(0, 20000);
      return { name: at("name"), subject: at("subject"), body: at("body") };
    };

    router.get("/email_templates/new", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit")) return c.notFound();
      return templateForm(c, null, { name: "", subject: "", body: "" });
    });

    router.post("/email_templates/new", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit")) return c.notFound();
      const v = await sentTemplate(c);
      if (v.name === "") return templateForm(c, null, v, "Name can't be blank");
      const id = await addEmailTemplate(kit.db, v);
      await record(actor, "email-template-create", null, id);
      return c.redirect(
        withNote(`/admin/email_templates/${id}`, "Email template was successfully created."),
        303,
      );
    });

    router.get("/email_templates/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.open")) return c.notFound();
      const t = await emailTemplate(kit.db, c.req.param("id"));
      if (t === null) return c.notFound();
      const canChange = allowed(actor, "posts.admin-edit");
      const body = (
        <>
          <p>
            <a href="/admin/email_templates">Email Templates</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Show {t.name}</h1>
            {canChange ? (
              <>
                <a class="button button-main" href={`/admin/email_templates/${t.id}/edit`}>
                  Edit {t.name}
                </a>
                <form
                  class="inline"
                  method="post"
                  action={`/admin/email_templates/${t.id}/destroy`}
                  onsubmit="return confirm('Are you sure?')"
                >
                  <button class="button button-danger" type="submit">
                    Destroy
                  </button>
                </form>
              </>
            ) : null}
          </div>
          <dl class="admin-fields">
            {field("Id", short(t.id))}
            {field("Name", t.name)}
            {field("Subject", t.subject)}
            {field("Body", <PostText html={t.body} />)}
            {field("Created at", adminTime(t.at))}
            {field("Updated at", adminTime(t.at))}
          </dl>
        </>
      );
      return screen(c, kit, `Show ${t.name}`, body);
    });

    router.get("/email_templates/:id/edit", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit")) return c.notFound();
      const t = await emailTemplate(kit.db, c.req.param("id"));
      if (t === null) return c.notFound();
      return templateForm(c, t, { name: t.name, subject: t.subject, body: t.body });
    });

    router.post("/email_templates/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit")) return c.notFound();
      const t = await emailTemplate(kit.db, c.req.param("id"));
      if (t === null) return c.notFound();
      const v = await sentTemplate(c);
      if (v.name === "") return templateForm(c, t, v, "Name can't be blank");
      await saveEmailTemplate(kit.db, t.id, v);
      await record(actor, "email-template-update", null, t.id);
      return c.redirect(
        withNote(`/admin/email_templates/${t.id}`, "Email template was successfully updated."),
        303,
      );
    });

    router.post("/email_templates/:id/destroy", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit")) return c.notFound();
      const t = await emailTemplate(kit.db, c.req.param("id"));
      if (t === null) return c.notFound();
      await removeEmailTemplate(kit.db, t.id);
      await record(actor, "email-template-destroy", null, t.id);
      return c.redirect(
        withNote("/admin/email_templates", "Email template was successfully destroyed."),
        303,
      );
    });

    // Webhook Configurations, as the old master admin dashboard over the webhook_configurations
    // table: a table of every webhook (Id, Url, Created at, Updated at), with Show, Edit and
    // Destroy, and a New webhook configuration button. The addresses are kept by the
    // webhooks-api room.
    const WEBHOOK_HEADS: [string, string][] = [
      ["id", "Id"],
      ["url", "Url"],
      ["created_at", "Created at"],
      ["updated_at", "Updated at"],
    ];
    router.get("/webhook_configurations", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const page = pageOf(c);
      const all = await webhookConfigurations(kit.db);
      const shown = all.slice((page - 1) * 20, page * 20);
      const canChange = allowed(actor, "posts.admin-edit");
      const body = (
        <>
          <p>
            <a href="/master_admin">Master Admin Area</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Webhook Configurations</h1>
            {canChange ? (
              <a class="button button-main" href="/admin/webhook_configurations/new">
                New webhook configuration
              </a>
            ) : null}
          </div>
          <div class="chat-table">
            <table class="old-table admin-table">
              <thead>
                <tr>
                  {WEBHOOK_HEADS.map(([, label]) => (
                    <th>{label}</th>
                  ))}
                  <th></th>
                  {canChange ? (
                    <>
                      <th></th>
                      <th></th>
                    </>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {shown.map((w) => (
                  <tr>
                    <td>
                      <a href={`/admin/webhook_configurations/${w.id}`}>{short(w.id)}</a>
                    </td>
                    <td>
                      <a href={`/admin/webhook_configurations/${w.id}`}>{cut(w.url)}</a>
                    </td>
                    <td>
                      <a href={`/admin/webhook_configurations/${w.id}`}>{adminTime(w.at)}</a>
                    </td>
                    <td>
                      <a href={`/admin/webhook_configurations/${w.id}`}>{adminTime(w.at)}</a>
                    </td>
                    <td>
                      <a href={`/admin/webhook_configurations/${w.id}`}>Show</a>
                    </td>
                    {canChange ? (
                      <>
                        <td>
                          <a href={`/admin/webhook_configurations/${w.id}/edit`}>Edit</a>
                        </td>
                        <td>
                          <form
                            method="post"
                            action={`/admin/webhook_configurations/${w.id}/destroy`}
                            onsubmit="return confirm('Are you sure?')"
                          >
                            <button class="as-link admin-danger" type="submit">
                              Destroy
                            </button>
                          </form>
                        </td>
                      </>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pages page={page} more={all.length > page * 20} path="/admin/webhook_configurations" />
        </>
      );
      return screen(c, kit, "Webhook Configurations", body);
    });

    // The New and Edit forms, as the old admin form: Url.
    const webhookForm = async (
      c: Context,
      w: { id: string; url: string } | null,
      v: { url: string },
      problem = "",
    ) => {
      const heading = w === null ? "New Webhook Configuration" : "Edit Webhook Configuration";
      const action =
        w === null ? "/admin/webhook_configurations/new" : `/admin/webhook_configurations/${w.id}`;
      const body = (
        <>
          <p>
            <a href="/admin/webhook_configurations">Webhook Configurations</a>
          </p>
          <div class="admin-head">
            <h1>{heading}</h1>
            {w === null ? null : (
              <a class="button button-main" href={`/admin/webhook_configurations/${w.id}`}>
                Show Webhook Configuration
              </a>
            )}
          </div>
          {problem === "" ? null : (
            <div class="notice warning" role="alert">
              <h2>1 error prohibited this webhook configuration from being saved:</h2>
              <ul>
                <li>{problem}</li>
              </ul>
            </div>
          )}
          <form class="admin-form" method="post" action={action}>
            <Field label="Url" name="url" value={v.url} />
            <Button
              label={w === null ? "Create Webhook configuration" : "Update Webhook configuration"}
            />
          </form>
        </>
      );
      return screen(c, kit, heading, body);
    };

    const sentWebhook = async (c: Context) => {
      const form = await c.req.formData();
      const at = (name: string) => String(form.get(name) ?? "").slice(0, 20000);
      return { url: at("url") };
    };

    router.get("/webhook_configurations/new", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit")) return c.notFound();
      return webhookForm(c, null, { url: "" });
    });

    router.post("/webhook_configurations/new", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit")) return c.notFound();
      const v = await sentWebhook(c);
      if (v.url === "") return webhookForm(c, null, v, "Url can't be blank");
      const id = await addWebhookConfiguration(kit.db, v);
      await record(actor, "webhook-configuration-create", null, id);
      return c.redirect(
        withNote(
          `/admin/webhook_configurations/${id}`,
          "Webhook configuration was successfully created.",
        ),
        303,
      );
    });

    router.get("/webhook_configurations/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const w = await webhookConfiguration(kit.db, c.req.param("id"));
      if (w === null) return c.notFound();
      const canChange = allowed(actor, "posts.admin-edit");
      const body = (
        <>
          <p>
            <a href="/admin/webhook_configurations">Webhook Configurations</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Show Webhook Configuration</h1>
            {canChange ? (
              <>
                <a class="button button-main" href={`/admin/webhook_configurations/${w.id}/edit`}>
                  Edit Webhook Configuration
                </a>
                <form
                  class="inline"
                  method="post"
                  action={`/admin/webhook_configurations/${w.id}/destroy`}
                  onsubmit="return confirm('Are you sure?')"
                >
                  <button class="button button-danger" type="submit">
                    Destroy
                  </button>
                </form>
              </>
            ) : null}
          </div>
          <dl class="admin-fields">
            {field("Id", short(w.id))}
            {field("Url", w.url)}
            {field("Created at", adminTime(w.at))}
            {field("Updated at", adminTime(w.at))}
          </dl>
        </>
      );
      return screen(c, kit, "Show Webhook Configuration", body);
    });

    router.get("/webhook_configurations/:id/edit", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit")) return c.notFound();
      const w = await webhookConfiguration(kit.db, c.req.param("id"));
      if (w === null) return c.notFound();
      return webhookForm(c, w, { url: w.url });
    });

    router.post("/webhook_configurations/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit")) return c.notFound();
      const w = await webhookConfiguration(kit.db, c.req.param("id"));
      if (w === null) return c.notFound();
      const v = await sentWebhook(c);
      if (v.url === "") return webhookForm(c, w, v, "Url can't be blank");
      await saveWebhookConfiguration(kit.db, w.id, v);
      await record(actor, "webhook-configuration-update", null, w.id);
      return c.redirect(
        withNote(
          `/admin/webhook_configurations/${w.id}`,
          "Webhook configuration was successfully updated.",
        ),
        303,
      );
    });

    router.post("/webhook_configurations/:id/destroy", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit")) return c.notFound();
      const w = await webhookConfiguration(kit.db, c.req.param("id"));
      if (w === null) return c.notFound();
      await removeWebhookConfiguration(kit.db, w.id);
      await record(actor, "webhook-configuration-destroy", null, w.id);
      return c.redirect(
        withNote(
          "/admin/webhook_configurations",
          "Webhook configuration was successfully destroyed.",
        ),
        303,
      );
    });

    // Admin Notifications, as the old master admin dashboard over the admin_notifications
    // table: a table of every notice (Id, Message, User, Created at, Updated at), with Show,
    // Edit and Destroy, and a New admin notification button. The rows are kept by the
    // notifications room.
    const NOTICE_HEADS: [string, string][] = [
      ["id", "Id"],
      ["message", "Message"],
      ["user", "User"],
      ["created_at", "Created at"],
      ["updated_at", "Updated at"],
    ];
    router.get("/admin_notifications", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const page = pageOf(c);
      const all = await adminNotices(kit.db);
      const shown = all.slice((page - 1) * 20, page * 20);
      const who = await names(all.map((n) => n.personId ?? ""));
      const canChange = allowed(actor, "posts.admin-edit");
      const body = (
        <>
          <p>
            <a href="/master_admin">Master Admin Area</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Admin Notifications</h1>
            {canChange ? (
              <a class="button button-main" href="/admin/admin_notifications/new">
                New admin notification
              </a>
            ) : null}
          </div>
          <div class="chat-table">
            <table class="old-table admin-table">
              <thead>
                <tr>
                  {NOTICE_HEADS.map(([, label]) => (
                    <th>{label}</th>
                  ))}
                  <th></th>
                  {canChange ? (
                    <>
                      <th></th>
                      <th></th>
                    </>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {shown.map((n) => (
                  <tr>
                    <td>
                      <a href={`/admin/admin_notifications/${n.id}`}>{short(n.id)}</a>
                    </td>
                    <td>
                      <a href={`/admin/admin_notifications/${n.id}`}>{cut(n.message)}</a>
                    </td>
                    <td>
                      <a href={`/admin/admin_notifications/${n.id}`}>
                        {n.personId === null ? "" : (who.get(n.personId) ?? "")}
                      </a>
                    </td>
                    <td>
                      <a href={`/admin/admin_notifications/${n.id}`}>{adminTime(n.at)}</a>
                    </td>
                    <td>
                      <a href={`/admin/admin_notifications/${n.id}`}>{adminTime(n.at)}</a>
                    </td>
                    <td>
                      <a href={`/admin/admin_notifications/${n.id}`}>Show</a>
                    </td>
                    {canChange ? (
                      <>
                        <td>
                          <a href={`/admin/admin_notifications/${n.id}/edit`}>Edit</a>
                        </td>
                        <td>
                          <form
                            method="post"
                            action={`/admin/admin_notifications/${n.id}/destroy`}
                            onsubmit="return confirm('Are you sure?')"
                          >
                            <button class="as-link admin-danger" type="submit">
                              Destroy
                            </button>
                          </form>
                        </td>
                      </>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pages page={page} more={all.length > page * 20} path="/admin/admin_notifications" />
        </>
      );
      return screen(c, kit, "Admin Notifications", body);
    });

    // The New and Edit forms, as the old admin form: Message and User.
    const noticeForm = async (
      c: Context,
      n: { id: string; message: string; personId: string | null } | null,
      v: { message: string; personId: string | null },
      problem = "",
    ) => {
      const heading = n === null ? "New Admin Notification" : `Edit Admin Notification`;
      const action =
        n === null ? "/admin/admin_notifications/new" : `/admin/admin_notifications/${n.id}`;
      const body = (
        <>
          <p>
            <a href="/admin/admin_notifications">Admin Notifications</a>
          </p>
          <div class="admin-head">
            <h1>{heading}</h1>
            {n === null ? null : (
              <a class="button button-main" href={`/admin/admin_notifications/${n.id}`}>
                Show Admin Notification
              </a>
            )}
          </div>
          {problem === "" ? null : (
            <div class="notice warning" role="alert">
              <h2>1 error prohibited this admin notification from being saved:</h2>
              <ul>
                <li>{problem}</li>
              </ul>
            </div>
          )}
          <form class="admin-form" method="post" action={action}>
            <TextArea label="Message" name="message" value={v.message} big />
            <Field label="User" name="user" value={v.personId ?? ""} />
            <Button
              label={n === null ? "Create Admin notification" : "Update Admin notification"}
            />
          </form>
        </>
      );
      return screen(c, kit, heading, body);
    };

    const sentNotice = async (c: Context) => {
      const form = await c.req.formData();
      const at = (name: string) => String(form.get(name) ?? "").slice(0, 20000);
      const user = at("user").trim();
      return { message: at("message"), personId: user === "" ? null : user };
    };

    router.get("/admin_notifications/new", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit")) return c.notFound();
      return noticeForm(c, null, { message: "", personId: null });
    });

    router.post("/admin_notifications/new", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit")) return c.notFound();
      const v = await sentNotice(c);
      if (v.message === "") return noticeForm(c, null, v, "Message can't be blank");
      const id = await addAdminNotice(kit.db, v);
      await record(actor, "admin-notification-create", null, id);
      return c.redirect(
        withNote(
          `/admin/admin_notifications/${id}`,
          "Admin notification was successfully created.",
        ),
        303,
      );
    });

    router.get("/admin_notifications/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const n = await adminNotice(kit.db, c.req.param("id"));
      if (n === null) return c.notFound();
      const canChange = allowed(actor, "posts.admin-edit");
      const who = n.personId === null ? "" : ((await nameOf(kit.db, n.personId)) ?? "");
      const body = (
        <>
          <p>
            <a href="/admin/admin_notifications">Admin Notifications</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Show Admin Notification</h1>
            {canChange ? (
              <>
                <a class="button button-main" href={`/admin/admin_notifications/${n.id}/edit`}>
                  Edit Admin Notification
                </a>
                <form
                  class="inline"
                  method="post"
                  action={`/admin/admin_notifications/${n.id}/destroy`}
                  onsubmit="return confirm('Are you sure?')"
                >
                  <button class="button button-danger" type="submit">
                    Destroy
                  </button>
                </form>
              </>
            ) : null}
          </div>
          <dl class="admin-fields">
            {field("Id", short(n.id))}
            {field("Message", n.message)}
            {field("User", who)}
            {field("Created at", adminTime(n.at))}
            {field("Updated at", adminTime(n.at))}
          </dl>
        </>
      );
      return screen(c, kit, "Show Admin Notification", body);
    });

    router.get("/admin_notifications/:id/edit", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit")) return c.notFound();
      const n = await adminNotice(kit.db, c.req.param("id"));
      if (n === null) return c.notFound();
      return noticeForm(c, n, { message: n.message, personId: n.personId });
    });

    router.post("/admin_notifications/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit")) return c.notFound();
      const n = await adminNotice(kit.db, c.req.param("id"));
      if (n === null) return c.notFound();
      const v = await sentNotice(c);
      if (v.message === "") return noticeForm(c, n, v, "Message can't be blank");
      await saveAdminNotice(kit.db, n.id, v);
      await record(actor, "admin-notification-update", null, n.id);
      return c.redirect(
        withNote(
          `/admin/admin_notifications/${n.id}`,
          "Admin notification was successfully updated.",
        ),
        303,
      );
    });

    router.post("/admin_notifications/:id/destroy", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit")) return c.notFound();
      const n = await adminNotice(kit.db, c.req.param("id"));
      if (n === null) return c.notFound();
      await removeAdminNotice(kit.db, n.id);
      await record(actor, "admin-notification-destroy", null, n.id);
      return c.redirect(
        withNote("/admin/admin_notifications", "Admin notification was successfully destroyed."),
        303,
      );
    });

    // The old Administrate lists, drawn one way: a heading, a search box, a table whose headings
    // sort it, and Show (and Destroy where the old list had it) on each row, 20 a page.
    type DashRow = { id: string; cells: Child[]; keys: (string | number)[]; text: string };
    const dashList = (
      c: Context,
      actor: Actor,
      o: {
        title: string;
        path: string;
        heads: [string, string][];
        rows: DashRow[];
        destroy: boolean;
        add?: string;
        extra?: (r: DashRow) => Child;
      },
    ) => {
      const search = (c.req.query("search") ?? "").trim().slice(0, 200).toLowerCase();
      const orderRaw = c.req.query("order") ?? "";
      const order = o.heads.findIndex(([key]) => key === orderRaw);
      const desc = c.req.query("direction") === "desc";
      const page = pageOf(c);
      const found = o.rows.filter((r) => search === "" || r.text.toLowerCase().includes(search));
      const sorted =
        order < 0
          ? found
          : [...found].sort((a, b) => {
              const x = a.keys[order] ?? "";
              const y = b.keys[order] ?? "";
              const cmp =
                typeof x === "number" && typeof y === "number"
                  ? x - y
                  : String(x).localeCompare(String(y));
              return desc ? -cmp : cmp;
            });
      const shown = sorted.slice((page - 1) * 20, page * 20);
      const link = (changes: Record<string, string>) => {
        const p = new URLSearchParams();
        if (search !== "") p.set("search", search);
        if (order >= 0) {
          p.set("order", o.heads[order]?.[0] ?? "");
          p.set("direction", desc ? "desc" : "asc");
        }
        for (const [k, v] of Object.entries(changes)) p.set(k, v);
        const q = p.toString();
        return q === "" ? o.path : `${o.path}?${q}`;
      };
      const canChange = o.destroy && allowed(actor, "posts.admin-edit");
      const body = (
        <>
          <p>
            <a href="/admin">Admin Area</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>{o.title}</h1>
            <form class="admin-search" method="get" action={o.path} role="search">
              <label for="admin-search" title="Search">
                <Icon name="search" label="Search" />
              </label>
              <input
                id="admin-search"
                type="search"
                name="search"
                value={search}
                placeholder={`Search ${o.title}`}
              />
              {search === "" ? null : <a href={o.path}>Clear search</a>}
            </form>
            {o.add === undefined ? null : (
              <a class="button button-main" href={`${o.path}/new`}>
                {o.add}
              </a>
            )}
          </div>
          <div class="chat-table">
            <table class="old-table admin-table">
              <thead>
                <tr>
                  {o.heads.map(([key, label], i) => (
                    <th>
                      <a
                        href={link({
                          order: key,
                          direction: order === i && !desc ? "desc" : "asc",
                          page: "1",
                        })}
                      >
                        {label}
                        {order === i ? ARROWS[desc ? 1 : 0] : ""}
                      </a>
                    </th>
                  ))}
                  <th></th>
                  {o.extra === undefined ? null : <th></th>}
                  {canChange ? <th></th> : null}
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr>
                    {r.cells.map((cell) => (
                      <td>{cell}</td>
                    ))}
                    <td>
                      <a href={`${o.path}/${r.id}`}>Show</a>
                    </td>
                    {o.extra === undefined ? null : <td>{o.extra(r)}</td>}
                    {canChange ? (
                      <td>
                        <form
                          method="post"
                          action={`${o.path}/${r.id}/destroy`}
                          onsubmit="return confirm('Are you sure?')"
                        >
                          <button class="as-link admin-danger" type="submit">
                            Destroy
                          </button>
                        </form>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p class="row">
            {page > 1 ? <a href={link({ page: String(page - 1) })}>{ARROWS[2]} Prev</a> : null}
            {page > 1 || sorted.length > page * 20 ? <span>{page}</span> : null}
            {sorted.length > page * 20 ? (
              <a href={link({ page: String(page + 1) })}>Next {ARROWS[3]}</a>
            ) : null}
          </p>
        </>
      );
      return screen(c, kit, o.title, body);
    };

    // One record's page, as the old Administrate show page: Show NAME, its fields, a Destroy.
    const dashShow = (
      c: Context,
      actor: Actor,
      o: {
        title: string;
        back: string;
        backLabel: string;
        fields: [string, Child][];
        destroy?: string;
        buttons?: Child;
      },
    ) => {
      const canChange = o.destroy !== undefined && allowed(actor, "posts.admin-edit");
      const body = (
        <>
          <p>
            <a href={o.back}>{o.backLabel}</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Show {o.title}</h1>
            {o.buttons}
            {canChange ? (
              <form method="post" action={o.destroy} onsubmit="return confirm('Are you sure?')">
                <button class="button button-plain admin-danger" type="submit">
                  Destroy
                </button>
              </form>
            ) : null}
          </div>
          <dl class="admin-fields">{o.fields.map(([label, value]) => field(label, value))}</dl>
        </>
      );
      return screen(c, kit, `Show ${o.title}`, body);
    };

    // The Destroy on one row of these lists: removes it and goes back with the old notice.
    const dashDestroy = (
      path: string,
      what: string,
      drop: (id: string) => Promise<boolean>,
      master = false,
    ) =>
      router.post(`${path}/:id/destroy`, async (c) => {
        const actor = await actorOf(kit.db, c);
        if (!allowed(actor, master ? "admin.master-open" : "posts.admin-edit")) return c.notFound();
        const id = c.req.param("id");
        if (!(await drop(id))) return c.notFound();
        await record(actor, `${path.slice(1).replace(/_/g, "-")}-destroy`, null, id);
        return c.redirect(withNote(`/admin${path}`, `${what} was successfully destroyed.`), 303);
      });

    const yes = (b: boolean) => String(b);
    const personLink = (who: Map<string, string>, id: string) => (
      <a href={`/admin/users/${id}`}>{who.get(id) ?? ""}</a>
    );
    const postLink = (title: string, number: string) => (
      <a href={`/admin/posts/${number}`}>{title}</a>
    );
    const opens = async (c: Context, level: "admin.open" | "admin.master-open") => {
      const actor = await actorOf(kit.db, c);
      return allowed(actor, level) ? actor : null;
    };

    // Comments, as the old admin dashboard over the comments table: what each is on, who wrote
    // it, its number and its text, with Show and Destroy.
    router.get("/comments", async (c) => {
      const actor = await opens(c, "admin.open");
      if (actor === null) return c.notFound();
      const all = await adminComments(kit.db);
      const who = await names(all.map((x) => x.personId));
      return dashList(c, actor, {
        title: "Comments",
        path: "/admin/comments",
        heads: [
          ["commentable", "Commentable"],
          ["user", "User"],
          ["id", "Id"],
          ["body", "Body"],
        ],
        destroy: true,
        rows: all.map((x) => ({
          id: x.id,
          cells: [
            postLink(x.postTitle, x.postNumber),
            personLink(who, x.personId),
            short(x.id),
            cut(x.body),
          ],
          keys: [x.postTitle, who.get(x.personId) ?? "", x.id, x.body],
          text: `${x.postTitle} ${who.get(x.personId) ?? ""} ${x.body}`,
        })),
      });
    });
    router.get("/comments/:id", async (c) => {
      const actor = await opens(c, "admin.open");
      if (actor === null) return c.notFound();
      const x = (await adminComments(kit.db, c.req.param("id")))[0];
      if (x === undefined) return c.notFound();
      return dashShow(c, actor, {
        title: `Comment #${short(x.id)}`,
        back: "/admin/comments",
        backLabel: "Comments",
        destroy: `/admin/comments/${x.id}/destroy`,
        fields: [
          ["Commentable", postLink(x.postTitle, x.postNumber)],
          ["User", personLink(await names([x.personId]), x.personId)],
          ["Id", short(x.id)],
          ["Body", x.body],
          ["Created at", adminTime(x.at)],
          ["Updated at", adminTime(x.changedAt)],
        ],
      });
    });
    dashDestroy("/comments", "Comment", async (id) => {
      if ((await adminComments(kit.db, id)).length === 0) return false;
      await removeComment(kit.db, id);
      return true;
    });

    // Gigs, as the old admin dashboard over the gigs table: User, Title, Area tag, Disabled.
    router.get("/gigs", async (c) => {
      const actor = await opens(c, "admin.open");
      if (actor === null) return c.notFound();
      const all = await adminGigs(kit.db);
      const who = await names(all.map((g) => g.personId));
      return dashList(c, actor, {
        title: "Gigs",
        path: "/admin/gigs",
        heads: [
          ["user", "User"],
          ["title", "Title"],
          ["area_tag", "Area tag"],
          ["disabled", "Disabled"],
        ],
        destroy: true,
        rows: all.map((g) => ({
          id: g.id,
          cells: [personLink(who, g.personId), g.title, g.areaTag, yes(g.disabled)],
          keys: [who.get(g.personId) ?? "", g.title, g.areaTag, yes(g.disabled)],
          text: `${who.get(g.personId) ?? ""} ${g.title} ${g.areaTag}`,
        })),
      });
    });
    router.get("/gigs/:id", async (c) => {
      const actor = await opens(c, "admin.open");
      if (actor === null) return c.notFound();
      const g = (await adminGigs(kit.db, c.req.param("id")))[0];
      if (g === undefined) return c.notFound();
      const who = await names([g.personId, ...g.workerIds]);
      const workers =
        g.workerIds.length === 0 ? (
          "None"
        ) : (
          <ul class="admin-many">
            {g.workerIds.map((id) => (
              <li>{personLink(who, id)}</li>
            ))}
          </ul>
        );
      return dashShow(c, actor, {
        title: g.title,
        back: "/admin/gigs",
        backLabel: "Gigs",
        destroy: `/admin/gigs/${g.id}/destroy`,
        fields: [
          ["Body", g.body],
          ["User", personLink(who, g.personId)],
          ["User gigs", count(g.workerIds.length, "user gig")],
          ["Users", workers],
          ["Id", short(g.id)],
          ["Title", <a href={`/bartering/gigs/${g.id}`}>{g.title}</a>],
          ["Area tag", g.areaTag],
          ["Body", g.body],
          ["Amount", g.amount.toFixed(2)],
          ["Created at", adminTime(g.createdAt)],
          ["Updated at", adminTime(g.updatedAt)],
          ["Status", g.status],
          ["Disabled", yes(g.disabled)],
        ],
      });
    });
    dashDestroy("/gigs", "Gig", (id) => adminDestroyGig(kit.db, id));

    // Groups, as the old admin dashboard over the groups table: Id, Name, Flags, Invitations.
    router.get("/groups", async (c) => {
      const actor = await opens(c, "admin.open");
      if (actor === null) return c.notFound();
      const all = await adminGroups(kit.db);
      return dashList(c, actor, {
        title: "Groups",
        path: "/admin/groups",
        heads: [
          ["id", "Id"],
          ["name", "Name"],
          ["flags", "Flags"],
          ["invitations", "Invitations"],
        ],
        destroy: false,
        rows: all.map((g) => ({
          id: g.id,
          cells: [short(g.id), g.name, count(g.flags, "flag"), count(g.invitations, "invitation")],
          keys: [g.id, g.name, g.flags, g.invitations],
          text: g.name,
        })),
      });
    });
    router.get("/groups/:id", async (c) => {
      const actor = await opens(c, "admin.open");
      if (actor === null) return c.notFound();
      const g = (await adminGroups(kit.db, c.req.param("id")))[0];
      if (g === undefined) return c.notFound();
      const who = await names([g.ownerId, ...g.members, ...g.requests]);
      const people = (ids: string[]) =>
        ids.length === 0 ? (
          "None"
        ) : (
          <ul class="admin-many">
            {ids.map((id) => (
              <li>{personLink(who, id)}</li>
            ))}
          </ul>
        );
      return dashShow(c, actor, {
        title: `Group #${g.name}`,
        back: "/admin/groups",
        backLabel: "Groups",
        fields: [
          ["Id", short(g.id)],
          ["Name", <a href={`/groups/${g.id}`}>{g.name}</a>],
          ["User", personLink(who, g.ownerId)],
          ["Requests", people(g.requests)],
          ["Flags", count(g.flags, "flag")],
          ["Invitations", count(g.invitations, "invitation")],
          ["Members", people(g.members)],
          ["Created at", adminTime(g.createdAt)],
          ["Updated at", adminTime(g.createdAt)],
        ],
      });
    });

    // Notifications, as the old admin dashboard over the notifications table: who got each,
    // what it was about, and its number, with Show and Destroy.
    router.get("/notifications", async (c) => {
      const actor = await opens(c, "admin.open");
      if (actor === null) return c.notFound();
      const all = await adminItems(kit.db);
      const who = await names(all.map((n) => n.personId));
      return dashList(c, actor, {
        title: "Notifications",
        path: "/admin/notifications",
        heads: [
          ["recipient", "Recipient"],
          ["notifiable", "Notifiable"],
          ["id", "Id"],
        ],
        destroy: true,
        rows: all.map((n) => ({
          id: n.id,
          cells: [personLink(who, n.personId), cut(n.text), short(n.id)],
          keys: [who.get(n.personId) ?? "", n.text, n.id],
          text: `${who.get(n.personId) ?? ""} ${n.text}`,
        })),
      });
    });
    router.get("/notifications/:id", async (c) => {
      const actor = await opens(c, "admin.open");
      if (actor === null) return c.notFound();
      const n = (await adminItems(kit.db, c.req.param("id")))[0];
      if (n === undefined) return c.notFound();
      return dashShow(c, actor, {
        title: `Notification #${short(n.id)}`,
        back: "/admin/notifications",
        backLabel: "Notifications",
        destroy: `/admin/notifications/${n.id}/destroy`,
        fields: [
          ["Recipient", personLink(await names([n.personId]), n.personId)],
          ["Notifiable", <a href={n.link}>{n.text}</a>],
          ["Id", short(n.id)],
          ["Read", yes(n.seen)],
          ["Created at", adminTime(n.at)],
        ],
      });
    });
    dashDestroy("/notifications", "Notification", (id) => adminDropItem(kit.db, id));

    // Post Versions, as the old admin dashboard over the post_versions table: Id, Active and
    // the flags on each version.
    router.get("/post_versions", async (c) => {
      const actor = await opens(c, "admin.open");
      if (actor === null) return c.notFound();
      const all = (await adminVersions(kit.db)).filter((v) => !v.removed);
      const flags = (await allOpenFlags(kit.db)).filter((f) => f.kind === "version");
      const flagsOn = (id: string) => flags.filter((f) => f.itemId === id).length;
      return dashList(c, actor, {
        title: "Post Versions",
        path: "/admin/post_versions",
        heads: [
          ["id", "Id"],
          ["active", "Active"],
          ["flags", "Flags"],
        ],
        destroy: true,
        rows: all.map((v) => ({
          id: v.id,
          cells: [short(v.id), yes(v.active), count(flagsOn(v.id), "flag")],
          keys: [v.id, yes(v.active), flagsOn(v.id)],
          text: `${v.id} ${v.title}`,
        })),
      });
    });
    router.get("/post_versions/:id", async (c) => {
      const actor = await opens(c, "admin.open");
      if (actor === null) return c.notFound();
      const v = (await adminVersions(kit.db, c.req.param("id")))[0];
      if (v === undefined || v.removed) return c.notFound();
      const post = await postById(kit.db, v.postId);
      const flags = (await allOpenFlags(kit.db)).filter(
        (f) => f.kind === "version" && f.itemId === v.id,
      );
      return dashShow(c, actor, {
        title: `PostVersion #${short(v.id)}`,
        back: "/admin/post_versions",
        backLabel: "Post Versions",
        destroy: `/admin/post_versions/${v.id}/destroy`,
        fields: [
          ["Id", short(v.id)],
          ["Active", yes(v.active)],
          ["Content", <PostText html={v.body} />],
          ["Flags", count(flags.length, "flag")],
          ["Modification date", adminTime(v.at)],
          ["Post", post === null ? v.title : postLink(post.title, post.number)],
          ["Restored by", v.restoredFrom === null ? "" : short(v.restoredFrom)],
          ["User", personLink(await names([v.byId]), v.byId)],
          ["Created at", adminTime(v.at)],
          ["Updated at", adminTime(v.at)],
        ],
      });
    });
    router.post("/post_versions/:id/destroy", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit") || actor.personId === null) return c.notFound();
      const id = c.req.param("id");
      if (!(await dropVersion(id, actor.personId))) return c.notFound();
      await record(actor, "post-version-destroy", null, id);
      return c.redirect(
        withNote("/admin/post_versions", "Post version was successfully destroyed."),
        303,
      );
    });

    // Post Tokens, as the old admin dashboard over the post_tokens table: the note, question
    // or debate, who wrote it, its post, and how many answers or arguments it has.
    router.get("/post_tokens", async (c) => {
      const actor = await opens(c, "admin.open");
      if (actor === null) return c.notFound();
      const all = await adminTokens(kit.db);
      const who = await names(all.map((t) => t.personId));
      const titles = new Map<string, { title: string; number: string }>();
      for (const id of new Set(all.map((t) => t.postId))) {
        const p = await postById(kit.db, id);
        titles.set(id, { title: p?.title ?? "", number: p?.number ?? id });
      }
      return dashList(c, actor, {
        title: "Post Tokens",
        path: "/admin/post_tokens",
        heads: [
          ["content", "Content"],
          ["user", "User"],
          ["post", "Post"],
          ["token_ans_debate", "Token ans debate"],
        ],
        destroy: true,
        rows: all.map((t) => {
          const p = titles.get(t.postId) ?? { title: "", number: t.postId };
          return {
            id: t.id,
            cells: [
              cut(t.body),
              personLink(who, t.personId),
              postLink(p.title, p.number),
              count(t.replies, "token ans debate"),
            ],
            keys: [t.body, who.get(t.personId) ?? "", p.title, t.replies],
            text: `${t.body} ${who.get(t.personId) ?? ""} ${p.title}`,
          };
        }),
      });
    });
    router.get("/post_tokens/:id", async (c) => {
      const actor = await opens(c, "admin.open");
      if (actor === null) return c.notFound();
      const t = (await adminTokens(kit.db, c.req.param("id")))[0];
      if (t === undefined) return c.notFound();
      const p = await postById(kit.db, t.postId);
      return dashShow(c, actor, {
        title: `PostToken #${short(t.id)}`,
        back: "/admin/post_tokens",
        backLabel: "Post Tokens",
        destroy: `/admin/post_tokens/${t.id}/destroy`,
        fields: [
          ["Content", t.body],
          ["User", personLink(await names([t.personId]), t.personId)],
          ["Post", p === null ? "" : postLink(p.title, p.number)],
          [
            "Token ans debate",
            <a href="/admin/token_ans_debates">{count(t.replies, "token ans debate")}</a>,
          ],
          ["Id", short(t.id)],
          ["Post token type", t.kind],
          ["Created at", adminTime(t.at)],
          ["Updated at", adminTime(t.at)],
        ],
      });
    });
    dashDestroy("/post_tokens", "Post token", (id) => adminDropToken(kit.db, id));

    // Connections, as the old admin dashboard over the connections table: two people who are
    // friends, with Show and Destroy.
    router.get("/connections", async (c) => {
      const actor = await opens(c, "admin.open");
      if (actor === null) return c.notFound();
      const all = await adminConnections(kit.db);
      const who = await names(all.flatMap((x) => [x.personId, x.friendId]));
      return dashList(c, actor, {
        title: "Connections",
        path: "/admin/connections",
        heads: [
          ["user", "User"],
          ["friend", "Friend"],
          ["id", "Id"],
          ["friend_id", "Friend"],
        ],
        destroy: true,
        rows: all.map((x) => ({
          id: x.id,
          cells: [
            personLink(who, x.personId),
            personLink(who, x.friendId),
            short(x.personId),
            short(x.friendId),
          ],
          keys: [who.get(x.personId) ?? "", who.get(x.friendId) ?? "", x.personId, x.friendId],
          text: `${who.get(x.personId) ?? ""} ${who.get(x.friendId) ?? ""}`,
        })),
      });
    });
    router.get("/connections/:id", async (c) => {
      const actor = await opens(c, "admin.open");
      if (actor === null) return c.notFound();
      const x = (await adminConnections(kit.db, c.req.param("id")))[0];
      if (x === undefined) return c.notFound();
      const who = await names([x.personId, x.friendId]);
      return dashShow(c, actor, {
        title: `Connection #${short(x.personId)}`,
        back: "/admin/connections",
        backLabel: "Connections",
        destroy: `/admin/connections/${x.id}/destroy`,
        fields: [
          ["User", personLink(who, x.personId)],
          ["Friend", personLink(who, x.friendId)],
          ["Id", short(x.personId)],
          ["Friend", short(x.friendId)],
          ["Created at", adminTime(x.at)],
          ["Updated at", adminTime(x.at)],
        ],
      });
    });
    dashDestroy("/connections", "Connection", (id) => adminDropConnection(kit.db, id));

    // Memberships and Requests, as the old admin dashboards over the memberships and requests
    // tables: who is in (or asked to join) which group.
    const groupLink = (m: { groupId: string; groupName: string }) => (
      <a href={`/admin/groups/${m.groupId}`}>{`Group #${m.groupName}`}</a>
    );
    router.get("/membership", async (c) => {
      const actor = await opens(c, "admin.open");
      if (actor === null) return c.notFound();
      const all = await adminMembers(kit.db, "member");
      const who = await names(all.map((m) => m.personId));
      return dashList(c, actor, {
        title: "Memberships",
        path: "/admin/membership",
        heads: [
          ["id", "Id"],
          ["group", "Group"],
          ["role", "Role"],
          ["user", "User"],
        ],
        destroy: true,
        rows: all.map((m) => ({
          id: m.id,
          cells: [short(m.personId), groupLink(m), m.role, personLink(who, m.personId)],
          keys: [m.id, m.groupName, m.role, who.get(m.personId) ?? ""],
          text: `${m.groupName} ${m.role} ${who.get(m.personId) ?? ""}`,
        })),
      });
    });
    router.get("/membership/:id", async (c) => {
      const actor = await opens(c, "admin.open");
      if (actor === null) return c.notFound();
      const m = (await adminMembers(kit.db, "member", c.req.param("id")))[0];
      if (m === undefined) return c.notFound();
      return dashShow(c, actor, {
        title: `Membership #${short(m.personId)}`,
        back: "/admin/membership",
        backLabel: "Memberships",
        destroy: `/admin/membership/${m.id}/destroy`,
        fields: [
          ["Id", short(m.personId)],
          ["Group", groupLink(m)],
          ["Role", m.role],
          ["User", personLink(await names([m.personId]), m.personId)],
          ["Created at", adminTime(m.at)],
          ["Updated at", adminTime(m.at)],
        ],
      });
    });
    dashDestroy("/membership", "Membership", async (id) => {
      if ((await adminMembers(kit.db, "member", id)).length === 0) return false;
      return adminDropMember(kit.db, id);
    });
    router.get("/request", async (c) => {
      const actor = await opens(c, "admin.open");
      if (actor === null) return c.notFound();
      const all = await adminMembers(kit.db, "requested");
      const who = await names(all.map((m) => m.personId));
      return dashList(c, actor, {
        title: "Requests",
        path: "/admin/request",
        heads: [
          ["id", "Id"],
          ["group", "Group"],
          ["user", "User"],
          ["created_at", "Created at"],
        ],
        destroy: true,
        rows: all.map((m) => ({
          id: m.id,
          cells: [short(m.personId), groupLink(m), personLink(who, m.personId), adminTime(m.at)],
          keys: [m.id, m.groupName, who.get(m.personId) ?? "", m.at.getTime()],
          text: `${m.groupName} ${who.get(m.personId) ?? ""}`,
        })),
      });
    });
    router.get("/request/:id", async (c) => {
      const actor = await opens(c, "admin.open");
      if (actor === null) return c.notFound();
      const m = (await adminMembers(kit.db, "requested", c.req.param("id")))[0];
      if (m === undefined) return c.notFound();
      return dashShow(c, actor, {
        title: `Request #${short(m.personId)}`,
        back: "/admin/request",
        backLabel: "Requests",
        destroy: `/admin/request/${m.id}/destroy`,
        fields: [
          ["Id", short(m.personId)],
          ["Group", groupLink(m)],
          ["User", personLink(await names([m.personId]), m.personId)],
          ["Created at", adminTime(m.at)],
          ["Updated at", adminTime(m.at)],
        ],
      });
    });
    dashDestroy("/request", "Request", async (id) => {
      if ((await adminMembers(kit.db, "requested", id)).length === 0) return false;
      return adminDropMember(kit.db, id);
    });

    // Questionnaires, as the old master admin dashboard over the questionnaires table: Id,
    // Title and Created at; each row opens the Questionnaire page, which has its Destroy.
    router.get("/questionnaires", async (c) => {
      const actor = await opens(c, "admin.master-open");
      if (actor === null) return c.notFound();
      const all = await questionnaires(kit.db);
      return dashList(c, actor, {
        title: "Questionnaires",
        path: "/admin/questionnaires",
        heads: [
          ["id", "Id"],
          ["title", "Title"],
          ["created_at", "Created at"],
        ],
        destroy: true,
        rows: all.map((q) => ({
          id: q.id,
          cells: [short(q.id), q.name, adminTime(q.at)],
          keys: [q.id, q.name, q.at.getTime()],
          text: `${q.name} ${q.description}`,
        })),
      });
    });

    // One guest's page, as the old master admin Guest page: Id, Remaining Tokens, Fingerprint,
    // Ip, Uuid, Created at and Updated at, with an AI Chat History button.
    router.get("/master-guests/:id", async (c) => {
      const actor = await opens(c, "admin.master-open");
      if (actor === null) return c.notFound();
      const g = await guestDetails(kit.db, c.req.param("id"));
      if (g === null) return c.notFound();
      return dashShow(c, actor, {
        title: `Guest #${short(g.id)}`,
        back: "/admin/master-guests",
        backLabel: "Guests",
        buttons: (
          <a class="button button-main" href={`/assistants/admin/${g.newestThread}`}>
            AI Chat History
          </a>
        ),
        fields: [
          ["Id", short(g.id)],
          ["Remaining Tokens", g.credits === null ? "" : String(g.credits)],
          ["Fingerprint", ""],
          ["Ip", g.firstIp],
          ["Uuid", g.id],
          ["Created at", adminTime(g.firstAt)],
          ["Updated at", adminTime(g.lastAt)],
        ],
      });
    });

    // Blocked IPs, as the old admin list: Id, Ip and Created at, with an Unblock on each row
    // (it asks first) and a New blocked ip button.
    router.get("/blocked_ips", async (c) => {
      const actor = await opens(c, "admin.open");
      if (actor === null) return c.notFound();
      const all = await blockedIps(kit.db);
      return dashList(c, actor, {
        title: "Blocked Ips",
        path: "/admin/blocked_ips",
        heads: [
          ["id", "Id"],
          ["ip", "Ip"],
          ["created_at", "Created at"],
        ],
        destroy: false,
        add: "New blocked ip",
        rows: all.map((b) => ({
          id: b.id,
          cells: [short(b.id), b.ip, adminTime(b.at)],
          keys: [b.id, b.ip, b.at.getTime()],
          text: `${b.ip} ${b.note}`,
        })),
        extra: (r) => (
          <form
            method="post"
            action={`/admin/blocked_ips/${r.id}/unblock`}
            onsubmit="return confirm('Are you sure you want to unblock this IP address? This action will remove it from the blocked IP list.')"
          >
            <button class="as-link" type="submit">
              Unblock
            </button>
          </form>
        ),
      });
    });
    router.post("/blocked_ips/:id/unblock", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.open")) return c.notFound();
      const b = await blockedIp(kit.db, c.req.param("id"));
      if (b === null) return c.notFound();
      await removeBlockedIp(kit.db, b.id);
      await record(actor, "blocked-ip-unblock", null, b.id);
      return c.redirect(withNote("/admin/blocked_ips", `IP ${b.ip} has been unblocked.`), 303);
    });
    const blockedIpNew = async (c: Context, ip = "", problem = "") => {
      const actor = await opens(c, "admin.open");
      if (actor === null) return c.notFound();
      const body = (
        <>
          <p>
            <a href="/admin/blocked_ips">Blocked Ips</a>
          </p>
          <div class="admin-head">
            <h1>New Blocked Ip</h1>
            <a class="button button-plain" href="/admin/blocked_ips">
              Back
            </a>
          </div>
          {problem === "" ? null : (
            <div class="notice warning" role="alert">
              <h2>1 error prohibited this blocked ip from being saved:</h2>
              <ul>
                <li>{problem}</li>
              </ul>
            </div>
          )}
          <form class="admin-form" method="post" action="/admin/blocked_ips">
            <Field label="Ip" name="ip" value={ip} />
            <Button label="Create Blocked ip" />
          </form>
        </>
      );
      return screen(c, kit, "New Blocked Ip", body);
    };
    router.post("/blocked_ips", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.open")) return c.notFound();
      const f = await c.req.parseBody();
      const ip = (typeof f["ip"] === "string" ? f["ip"] : "").trim().slice(0, 100);
      if (ip === "") return blockedIpNew(c, ip, "Ip can't be blank");
      const id = await addBlockedIp(kit.db, ip, "");
      await record(actor, "blocked-ip-create", null, id);
      return c.redirect(
        withNote(`/admin/blocked_ips/${id}`, "Blocked ip was successfully created."),
        303,
      );
    });

    // The New and Edit User forms, as the old admin user form: Email, Name, Disabled, Admin,
    // Master admin, Password and the Features switches (Invitable is the old Invite Friend).
    // Email and password are set only when the account is made: this copy changes them only
    // for the person themself (see docs/rebuild/pages.md).
    const userForm = async (
      c: Context,
      personId: string | null,
      typed: Record<string, string> = {},
      problem = "",
    ) => {
      const actor = await opens(c, "admin.open");
      if (actor === null) return c.notFound();
      const person = personId === null ? null : await personDetails(kit.db, personId);
      if (personId !== null && person === null) return c.notFound();
      const master = allowed(actor, "admin.master-open");
      const v = (key: string, start: string) => typed[key] ?? start;
      const on = (key: string, start: boolean) =>
        Object.keys(typed).length === 0 ? start : typed[key] === "1";
      const email = person === null ? "" : ((await kit.auth.emailOfPerson(person.personId)) ?? "");
      const invitable = person === null ? false : await canInvite(kit.db, person.personId);
      const heading = person === null ? "New User" : `Edit ${person.name}`;
      const body = (
        <>
          <p>
            <a href="/admin/users">Users</a>
          </p>
          <div class="admin-head">
            <h1>{heading}</h1>
            {person === null ? (
              <a class="button button-plain" href="/admin/users">
                Back
              </a>
            ) : (
              <a class="button button-main" href={`/admin/users/${person.personId}`}>
                Show {person.name}
              </a>
            )}
          </div>
          {problem === "" ? null : (
            <div class="notice warning" role="alert">
              <h2>1 error prohibited this user from being saved:</h2>
              <ul>
                <li>{problem}</li>
              </ul>
            </div>
          )}
          <form
            class="admin-form"
            method="post"
            action={person === null ? "/admin/users" : `/admin/users/${person.personId}`}
          >
            {person === null ? (
              <Field label="Email" name="email" value={v("email", "")} />
            ) : (
              <p>Email: {email}</p>
            )}
            <Field label="Name" name="name" value={v("name", person?.name ?? "")} />
            {person === null ? null : (
              <Check label="Disabled" name="disabled" checked={on("disabled", person.deleted)} />
            )}
            {master ? (
              <>
                <Check
                  label="Admin"
                  name="admin"
                  checked={on("admin", person?.level === "admin")}
                />
                <Check
                  label="Master admin"
                  name="master_admin"
                  checked={on("master_admin", person?.level === "master_admin")}
                />
              </>
            ) : null}
            {person === null ? <Field label="Password" name="password" type="password" /> : null}
            <p>Features</p>
            <Check label="Invitable" name="invitable" checked={on("invitable", invitable)} />
            <Button label={person === null ? "Create User" : "Update User"} />
          </form>
        </>
      );
      return screen(c, kit, heading, body);
    };
    const formOf = async (c: Context): Promise<Record<string, string>> => {
      const f = await c.req.parseBody();
      const out: Record<string, string> = { sent: "1" };
      for (const key of ["email", "name", "password", "disabled", "admin", "master_admin"])
        if (typeof f[key] === "string") out[key] = f[key];
      if (typeof f["invitable"] === "string") out["invitable"] = f["invitable"];
      for (const key of ["disabled", "admin", "master_admin", "invitable"])
        if (out[key] !== undefined) out[key] = "1";
      return out;
    };
    const levelFrom = (typed: Record<string, string>) =>
      typed["master_admin"] === "1" ? "master_admin" : typed["admin"] === "1" ? "admin" : "person";
    router.post("/users", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.open")) return c.notFound();
      const typed = await formOf(c);
      const made = await adminMakePerson(kit, {
        name: typed["name"] ?? "",
        email: typed["email"] ?? "",
        password: typed["password"] ?? "",
      });
      if ("problem" in made) return userForm(c, null, typed, made.problem);
      if (allowed(actor, "admin.master-open") && levelFrom(typed) !== "person")
        await setLevel(kit.db, made.personId, levelFrom(typed));
      await adminSavePerson(kit, made.personId, {
        name: typed["name"] ?? "",
        disabled: false,
        invitable: typed["invitable"] === "1",
      });
      await record(actor, "user-create", null, made.personId);
      return c.redirect(
        withNote(`/admin/users/${made.personId}`, "user  was successfully created."),
        303,
      );
    });
    router.get("/users/:id/edit", (c) => userForm(c, c.req.param("id")));
    router.post("/users/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.open")) return c.notFound();
      const person = await personDetails(kit.db, c.req.param("id"));
      if (person === null) return c.notFound();
      const typed = await formOf(c);
      const problem = await adminSavePerson(kit, person.personId, {
        name: typed["name"] ?? "",
        disabled: typed["disabled"] === "1",
        invitable: typed["invitable"] === "1",
      });
      if (problem !== null) return userForm(c, person.personId, typed, problem);
      const wanted = levelFrom(typed);
      if (
        allowed(actor, "admin.master-open") &&
        wanted !== (await levelOf(kit.db, person.personId))
      )
        await setLevel(kit.db, person.personId, wanted);
      await record(actor, "user-update", null, person.personId);
      return c.redirect(
        withNote(`/admin/users/${person.personId}`, "User was successfully updated."),
        303,
      );
    });
  },
};

// The newest button image with this name on the old Home page that has a picture, as the old
// front page picked it: the address of its picture, or null to use the old built-in button.
export async function homeButton(db: Database, name: string): Promise<string | null> {
  const rows = await db.sql<{ id: string }[]>`
    select id from admin_button_images
    where name = ${name} and page_name = 'Home' and avatar_key is not null
    order by created_at desc, id limit 1
  `;
  const id = rows[0]?.id;
  return id === undefined ? null : `/admin/button-images/${id}/avatar`;
}
