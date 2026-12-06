// Room 20: Admin areas. As on needpedia.org's Admin Area: the Posts list (search with its
// private:, public:, curated:, quick_share: and all: words, columns to sort by, Deleted Posts,
// Upload of a CSV file), one post's page with Edit, Destroy and Restore, the New and Edit
// forms, and a link to the banned terms.
import type { Context } from "hono";
import type { Room } from "../../core/room-kit/offers.ts";
import { actorOf, allowed, type Actor } from "../../core/permissions/offers.ts";
import { makeRef } from "../../core/ids/offers.ts";
import { Button, Check, Field, Icon, Modal, Select } from "../../theme/offers.tsx";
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
  deletionsOf,
  destroyTree,
  oldTypeOf,
  postTitled,
  restoreTree,
  setSwitches,
  typeFromOld,
  type AdminPost,
  type Linked,
  type PostType,
} from "../posts/offers.tsx";
import { flagsOnPost } from "../reactions/offers.tsx";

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
  },
};
