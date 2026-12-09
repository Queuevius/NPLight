// Room 20: Admin areas. As on needpedia.org's Admin Area: the Posts list (search with its
// private:, public:, curated:, quick_share: and all: words, columns to sort by, Deleted Posts,
// Upload of a CSV file), one post's page with Edit, Destroy and Restore, the New and Edit
// forms, a link to the banned terms, Flags (each with a look at what was flagged and a Destroy
// that removes it) and Deletion Requests (asks to delete an old version, with a Destroy).
import type { Context } from "hono";
import type { Room } from "../../core/room-kit/offers.ts";
import { actorOf, allowed, type Actor } from "../../core/permissions/offers.ts";
import { makeRef } from "../../core/ids/offers.ts";
import { Button, Check, Field, Icon, Modal, Select, TextArea } from "../../theme/offers.tsx";
import { everyone, nameOf, screen } from "../accounts/offers.tsx";
import {
  ADMIN_ORDERS,
  PostText,
  PostTextBox,
  TYPES,
  adminLinks,
  adminPost,
  adminPosts,
  adminSave,
  commentById,
  deleteTree,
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
import { allOpenFlags, flagsOnPost, type AnyFlag } from "../reactions/offers.tsx";
import { dropGroupFlag, openGroupFlags } from "../groups/offers.tsx";
import { blockedIpById, removeBlockedIp } from "../moderation/offers.tsx";
import { impactById, impacts, removeImpact } from "../impacts/offers.tsx";
import {
  feedbackById,
  feedbacks,
  questionnaireById,
  removeFeedback,
  removeQuestionnaire,
} from "../survey/offers.tsx";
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

// What a flag can be on: a post, a comment or old version inside one, or a group.
type FlagKind = AnyFlag["kind"] | "group";
import { deleteAskById, deleteAsks, removeVersion, versionById } from "../versions/offers.tsx";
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
      const master = allowed(actor, "admin.master-open");
      const body = (
        <>
          <h1>{master ? "Master Admin Area" : "Admin Area"}</h1>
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
            {master ? (
              <>
                <li>
                  <a href="/assistants/admin">Conversations</a>
                  <div class="meta">Every chat with the AI helper.</div>
                </li>
                <li>
                  <a href="/admin/tutorials">Tutorials</a>
                  <div class="meta">
                    Tutorials on /tutorials: a series of pages with the AI helper explaining each.
                    Write them or have the AI draft them.
                  </div>
                </li>
                <li>
                  <a href="/admin/pop-ups">Pop-ups</a>
                  <div class="meta">
                    The old site's tutorials: a message that pops up once on one page.
                  </div>
                </li>
                <li>
                  <a href="/master_admin/faqs">FAQs</a>
                  <div class="meta">The questions and answers on the FAQs page.</div>
                </li>
                <li>
                  <a href="/assistants/prompts">AI Prompts</a>
                  <div class="meta">
                    The instructions each AI helper is given, every version kept.
                  </div>
                </li>
                <li>
                  <a href="/admin/impacts">Impacts</a>
                  <div class="meta">People's achievements and badges.</div>
                </li>
                <li>
                  <a href="/admin/settings">Settings</a>
                  <div class="meta">
                    The site-wide settings: freeze accounts or posts, and the nuclear note.
                  </div>
                </li>
              </>
            ) : null}
          </ul>
        </>
      );
      return screen(c, kit, "Admin Area", body);
    });

    // The Posts list, or Deleted Posts with ?deleted_at=true.
    router.get("/posts", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.open")) return c.notFound();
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
        return q === "" ? "/admin/posts" : `/admin/posts?${q}`;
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
            <form class="admin-search" method="get" action="/admin/posts" role="search">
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
                <a href={deleted ? "/admin/posts?deleted_at=true" : "/admin/posts"}>Clear search</a>
              )}
            </form>
            {canChange ? (
              <a class="button button-main" href="/admin/posts/new">
                New post
              </a>
            ) : null}
            {deleted ? null : (
              <a class="button button-main" href="/admin/posts?deleted_at=true">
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
      return c.redirect(withNote("/admin", "Deletion was successfully destroyed."), 303);
    });

    // One blocked IP record's page, as the old admin show page: Id, Ip address, Reason,
    // Created at, Updated at, with Edit and Destroy buttons.
    router.get("/blocked_ips/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.open")) return c.notFound();
      const b = await blockedIpById(kit.db, c.req.param("id"));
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
            {field("Ip address", b.ipAddress)}
            {field("Reason", b.reason)}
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
      const b = await blockedIpById(kit.db, c.req.param("id"));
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

    // The old master admin Feedback list (dashboards/feedback): every saved survey, 20 a
    // page, with the person who saved it and a Destroy that removes it. The old page's exact
    // columns were not in this repo, so the fields follow the Administrate default for a
    // Feedback: Id, User, Created at, Updated at.
    router.get("/feedbacks", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const page = pageOf(c);
      const all = await feedbacks(kit.db);
      const shown = all.slice((page - 1) * 20, page * 20);
      const who = await names(shown.map((f) => f.personId));
      const canChange = allowed(actor, "posts.admin-edit");
      const body = (
        <>
          <p>
            <a href="/admin">Master Admin Area</a>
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
                  <th>Created at</th>
                  <th>Updated at</th>
                  {canChange ? <th></th> : null}
                </tr>
              </thead>
              <tbody>
                {shown.map((f) => (
                  <tr>
                    <td>
                      <a href={`/admin/feedbacks/${f.id}`}>{short(f.id)}</a>
                    </td>
                    <td>
                      <a href={`/admin/feedbacks/${f.id}`}>{who.get(f.personId) ?? ""}</a>
                    </td>
                    <td>{adminTime(f.at)}</td>
                    <td>{adminTime(f.at)}</td>
                    {canChange ? (
                      <td>
                        <form
                          method="post"
                          action={`/admin/feedbacks/${f.id}/destroy`}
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
          <Pages page={page} more={all.length > page * 20} path="/admin/feedbacks" />
        </>
      );
      return screen(c, kit, "Feedbacks", body);
    });

    // One feedback's page, as the old Administrate show page: Id, User, Created at, Updated
    // at, with a Destroy button.
    router.get("/feedbacks/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const f = await feedbackById(kit.db, c.req.param("id"));
      if (f === null) return c.notFound();
      const who = await names([f.personId]);
      const title = `Feedback #${short(f.id)}`;
      const canChange = allowed(actor, "posts.admin-edit");
      const body = (
        <>
          <p>
            <a href="/admin/feedbacks">Feedbacks</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Show {title}</h1>
            {canChange ? (
              <form
                class="inline"
                method="post"
                action={`/admin/feedbacks/${f.id}/destroy`}
                onsubmit="return confirm('Are you sure?')"
              >
                <button class="button button-danger" type="submit">
                  Destroy
                </button>
              </form>
            ) : null}
          </div>
          <dl class="admin-fields">
            {field("Id", short(f.id))}
            {field("User", who.get(f.personId) ?? "")}
            {field("Created at", adminTime(f.at))}
            {field("Updated at", adminTime(f.at))}
          </dl>
        </>
      );
      return screen(c, kit, `Show ${title}`, body);
    });

    // The old Destroy on a feedback removes the record and its answers.
    router.post("/feedbacks/:id/destroy", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit") || actor.personId === null) return c.notFound();
      const f = await feedbackById(kit.db, c.req.param("id"));
      if (f === null) return c.notFound();
      await removeFeedback(kit.db, f.id);
      await record(actor, "feedback-destroy", null, f.id);
      return c.redirect(withNote("/admin/feedbacks", "Feedback was successfully destroyed."), 303);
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
            <a href="/admin">Master Admin Area</a>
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
            <a href="/admin">Master Admin Area</a>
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
            <a href="/admin">Master Admin Area</a>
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
            <a href="/admin">Master Admin Area</a>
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
  },
};
