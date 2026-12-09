// Room 20: Admin areas. As on needpedia.org's Admin Area: the Posts list (search with its
// private:, public:, curated:, quick_share: and all: words, columns to sort by, Deleted Posts,
// Upload of a CSV file), one post's page with Edit, Destroy and Restore, the New and Edit
// forms, a link to the banned terms, Flags (each with a look at what was flagged and a Destroy
// that removes it) and Deletion Requests (asks to delete an old version, with a Destroy).
import type { Context } from "hono";
import type { Room } from "../../core/room-kit/offers.ts";
import { actorOf, allowed, type Actor } from "../../core/permissions/offers.ts";
import { isId, makeRef, newId } from "../../core/ids/offers.ts";
import { Button, Check, Field, Icon, Modal, Select } from "../../theme/offers.tsx";
import {
  dropUser,
  everyone,
  nameOf,
  screen,
  userForAdmin,
  usersForAdmin,
} from "../accounts/offers.tsx";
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
  deletionsForAdmin,
  deletionsOf,
  dropDeletion,
  destroyTree,
  oldTypeOf,
  postById,
  postTitled,
  removeComment,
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
import {
  answersForAdmin,
  dropAnswer,
  dropFeedback,
  dropQuestion,
  feedbacksForAdmin,
  questionsForAdmin,
} from "../survey/offers.tsx";

// What a flag can be on: a post, a comment or old version inside one, or a group.
type FlagKind = AnyFlag["kind"] | "group";
import { deleteAskById, deleteAsks, removeVersion, versionById } from "../versions/offers.tsx";
import { announcementsForAdmin, dropAnnouncement } from "../notifications/offers.tsx";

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
                  <a href="/admin/announcements">Announcements</a>
                  <div class="meta">What is new on the site, shown on the What's New page.</div>
                </li>
                <li>
                  <a href="/assistants/prompts">AI Prompts</a>
                  <div class="meta">
                    The instructions each AI helper is given, every version kept.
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

    router.get("/button-images/new", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit")) return c.notFound();
      return buttonImageForm(c, null, { name: "", pageName: "" });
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
    router.get("/users", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const page = pageOf(c);
      const all = await usersForAdmin(kit.db);
      const shown = all.slice((page - 1) * 20, page * 20);
      const canChange = allowed(actor, "posts.admin-edit");
      const body = (
        <>
          <p>
            <a href="/admin">Admin Area</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Users</h1>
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
          <Pages page={page} more={all.length > page * 20} path="/admin/users" />
        </>
      );
      return screen(c, kit, "Users", body);
    });

    // One person's page: Id, Name, Email, Level and Created at, with Edit and Destroy.
    router.get("/users/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const u = await userForAdmin(kit.db, c.req.param("id"));
      if (u === null) return c.notFound();
      const canChange = allowed(actor, "posts.admin-edit");
      const body = (
        <>
          <p>
            <a href="/admin/users">Users</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Show {u.name}</h1>
            {canChange ? (
              <>
                <a class="button button-main" href={`/admin/users/${u.personId}/edit`}>
                  Edit {u.name}
                </a>
                <form
                  class="inline"
                  method="post"
                  action={`/admin/users/${u.personId}/destroy`}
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
            {field("Id", short(u.personId))}
            {field("Name", u.name)}
            {field("Email", u.email)}
            {field("Level", u.level)}
            {field("Created at", adminTime(u.joinedAt))}
          </dl>
        </>
      );
      return screen(c, kit, `Show ${u.name}`, body);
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

    // Answers, as the old master admin Answers list: Id, User, the Question, its Answer and
    // Comment, and Created at, with a Destroy that removes the answer. Newest first, 20 a page.
    router.get("/answers", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.master-open")) return c.notFound();
      const page = pageOf(c);
      const all = await answersForAdmin(kit.db);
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
          </div>
          <div class="chat-table">
            <table class="old-table admin-table">
              <thead>
                <tr>
                  <th>Id</th>
                  <th>User</th>
                  <th>Question</th>
                  <th>Answer</th>
                  <th>Comment</th>
                  <th>Created at</th>
                  {canChange ? <th></th> : null}
                </tr>
              </thead>
              <tbody>
                {shown.map((a) => (
                  <tr>
                    <td>{short(a.id)}</td>
                    <td>{who.get(a.personId) ?? ""}</td>
                    <td>{a.question}</td>
                    <td>{a.answer}</td>
                    <td>{a.comment}</td>
                    <td>{adminTime(a.at)}</td>
                    {canChange ? (
                      <td>
                        <form
                          method="post"
                          action={`/admin/answers/${a.id}/destroy`}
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
          <Pages page={page} more={all.length > page * 20} path="/admin/answers" />
        </>
      );
      return screen(c, kit, "Answers", body);
    });

    // Destroy on an answer removes it, as the old master admin Destroy did.
    router.post("/answers/:id/destroy", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit") || actor.personId === null) return c.notFound();
      const gone = await dropAnswer(kit.db, c.req.param("id"));
      if (!gone) return c.notFound();
      await record(actor, "answer-destroy", null, c.req.param("id"));
      return c.redirect(withNote("/admin/answers", "Answer was successfully destroyed."), 303);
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
            <a href="/admin">Admin Area</a>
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

    // One admin history entry, as the old master admin Admin Histories show page: the record
    // of one thing an admin did, with who did it, what they did and when.
    router.get("/admin-histories/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin-record.read")) return c.notFound();
      const id = c.req.param("id");
      const all = await kit.adminRecord.entries(500);
      const entry = all.find((e) => e.id === id) ?? null;
      if (entry === null) return c.notFound();
      const who = await names([entry.personId]);
      const body = (
        <>
          <p>
            <a href="/admin">Admin Area</a>
          </p>
          <Note text={c.req.query("note")} />
          <div class="admin-head">
            <h1>Show Admin History</h1>
          </div>
          <dl class="admin-fields">
            {field("Id", short(entry.id))}
            {field("User", who.get(entry.personId) ?? "")}
            {field("Level", entry.level)}
            {field("Action", entry.action)}
            {field("Target", entry.target === null ? "" : short(entry.target.id))}
            {field("Note", entry.note)}
            {field("Created at", adminTime(entry.at))}
          </dl>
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
            <a href="/admin">Admin Area</a>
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
            <a href="/admin">Admin Area</a>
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

    // Destroy on a Deletions line removes it, as the old master admin Destroy did.
    router.post("/deletions/:id/destroy", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.admin-edit") || actor.personId === null) return c.notFound();
      const gone = await dropDeletion(kit.db, c.req.param("id"));
      if (!gone) return c.notFound();
      await record(actor, "deletion-destroy", null, c.req.param("id"));
      return c.redirect(withNote("/admin/deletions", "Deletion was successfully destroyed."), 303);
    });
  },
};
