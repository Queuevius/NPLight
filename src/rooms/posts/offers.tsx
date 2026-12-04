// Room 2: Posts. Anyone can read public posts; signed-in people can write them,
// and, like a wiki, edit any public post. Every change is told to the event hub.
import type { Kit, Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { actorOf, allowed } from "../../core/permissions/offers.ts";
import { isId, makeRef, newId } from "../../core/ids/offers.ts";
import { Button, Field, LinkButton, TextArea } from "../../theme/offers.tsx";
import { nameOf, screen } from "../accounts/offers.tsx";

export const MAX_TITLE = 200;

export type Post = {
  id: string;
  home: string;
  ownerId: string;
  title: string;
  body: string;
  createdAt: Date;
  updatedAt: Date;
};

type Row = {
  id: string;
  home: string;
  owner_id: string;
  title: string;
  body: string;
  created_at: Date;
  updated_at: Date;
};

function fromRow(row: Row): Post {
  return {
    id: row.id,
    home: row.home,
    ownerId: row.owner_id,
    title: row.title,
    body: row.body,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// One post by its ID, or null.
export async function postById(db: Database, id: string): Promise<Post | null> {
  if (!isId(id)) return null;
  const rows = await db.sql<Row[]>`
    select id, home, owner_id, title, body, created_at, updated_at
    from posts_posts where id = ${id}
  `;
  const row = rows[0];
  return row === undefined ? null : fromRow(row);
}

// The newest public posts first.
export async function newestPosts(db: Database, limit = 100): Promise<Post[]> {
  const rows = await db.sql<Row[]>`
    select id, home, owner_id, title, body, created_at, updated_at
    from posts_posts order by updated_at desc limit ${limit}
  `;
  return rows.map(fromRow);
}

function text(form: Record<string, unknown>, key: string): string {
  const v = form[key];
  return typeof v === "string" ? v : "";
}

function when(at: Date): string {
  return at.toISOString().slice(0, 16).replace("T", " ");
}

// The body split on blank lines into paragraphs, each shown as plain text.
function Body(props: { body: string }) {
  const parts = props.body.split(/\n\s*\n/);
  return (
    <>
      {parts.map((part) => (
        <p>{part}</p>
      ))}
    </>
  );
}

function PostForm(props: {
  action: string;
  heading: string;
  title: string;
  body: string;
  problem?: string;
}) {
  return (
    <>
      <h1>{props.heading}</h1>
      {props.problem === undefined ? null : <p class="notice">{props.problem}</p>}
      <form method="post" action={props.action}>
        <Field label="Title" name="title" value={props.title} />
        <TextArea label="Post" name="body" value={props.body} />
        <Button label="Save" />
      </form>
    </>
  );
}

// Checks a title and body through the one door for incoming text.
async function checkText(
  kit: Kit,
  title: string,
  body: string,
): Promise<{ ok: true; title: string; body: string } | { ok: false; problem: string }> {
  const t = await kit.doorIn.takeIn(title, "site");
  if (!t.ok) {
    if (t.why === "empty") return { ok: false, problem: "Please give the post a title." };
    return { ok: false, problem: "That title is not allowed." };
  }
  if (t.text.length > MAX_TITLE)
    return { ok: false, problem: `Titles can be ${MAX_TITLE} letters at most.` };
  const b = await kit.doorIn.takeIn(body, "site");
  if (!b.ok) {
    if (b.why === "empty") return { ok: false, problem: "The post is empty." };
    if (b.why === "too-long") return { ok: false, problem: "The post is too long." };
    return { ok: false, problem: "Something in the post is not allowed." };
  }
  return { ok: true, title: t.text, body: b.text };
}

export const room: Room = {
  key: "posts",
  mount(router, kit) {
    router.get("/", async (c) => {
      const actor = await actorOf(kit.db, c);
      const posts = allowed(actor, "posts.read-public") ? await newestPosts(kit.db) : [];
      const canWrite = allowed(actor, "posts.create");
      const body = (
        <>
          <h1>All posts</h1>
          {canWrite ? (
            <LinkButton href="/posts/new" label="Write a post" />
          ) : (
            <p>Sign in to write a post.</p>
          )}
          {posts.length === 0 ? <p>No posts yet.</p> : null}
          <ul class="post-list">
            {posts.map((post) => (
              <li>
                <a href={`/posts/${post.id}`}>{post.title}</a>
                <div class="meta">Changed {when(post.updatedAt)}</div>
              </li>
            ))}
          </ul>
        </>
      );
      return screen(c, kit, "All posts", body);
    });

    router.get("/new", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.create")) return c.redirect("/accounts/sign-in", 303);
      return screen(
        c,
        kit,
        "Write a post",
        <PostForm action="/posts/new" heading="Write a post" title="" body="" />,
      );
    });

    router.post("/new", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.create") || actor.personId === null)
        return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody();
      const title = text(form, "title");
      const body = text(form, "body");
      const checked = await checkText(kit, title, body);
      if (!checked.ok) {
        const again = (
          <PostForm
            action="/posts/new"
            heading="Write a post"
            title={title}
            body={body}
            problem={checked.problem}
          />
        );
        return screen(c, kit, "Write a post", again);
      }
      const id = newId();
      const ref = makeRef(kit.home, id);
      await kit.db.sql`
        insert into posts_posts (id, home, owner_id, title, body)
        values (${id}, ${ref.home}, ${actor.personId}, ${checked.title}, ${checked.body})
      `;
      const by = { personId: actor.personId, throughAssistant: false };
      await kit.events.emit("posts.created", by, ref, { title: checked.title });
      return c.redirect(`/posts/${id}`, 303);
    });

    router.get("/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      const post = await postById(kit.db, c.req.param("id"));
      if (post === null || !allowed(actor, "posts.read-public")) return c.notFound();
      const author = (await nameOf(kit.db, post.ownerId)) ?? "someone";
      const holder = { ownerId: post.ownerId, members: [] };
      const canEdit = allowed(actor, "posts.edit-public", holder);
      const body = (
        <article>
          <h1>{post.title}</h1>
          <div class="meta">
            Written by {author}. Changed {when(post.updatedAt)}.
          </div>
          <Body body={post.body} />
          {canEdit ? (
            <LinkButton href={`/posts/${post.id}/edit`} label="Edit" kind="plain" />
          ) : null}
        </article>
      );
      return screen(c, kit, post.title, body);
    });

    router.get("/:id/edit", async (c) => {
      const actor = await actorOf(kit.db, c);
      const post = await postById(kit.db, c.req.param("id"));
      if (post === null) return c.notFound();
      const holder = { ownerId: post.ownerId, members: [] };
      if (!allowed(actor, "posts.edit-public", holder)) return c.redirect("/accounts/sign-in", 303);
      const form = (
        <PostForm
          action={`/posts/${post.id}/edit`}
          heading="Edit post"
          title={post.title}
          body={post.body}
        />
      );
      return screen(c, kit, "Edit post", form);
    });

    router.post("/:id/edit", async (c) => {
      const actor = await actorOf(kit.db, c);
      const post = await postById(kit.db, c.req.param("id"));
      if (post === null) return c.notFound();
      const holder = { ownerId: post.ownerId, members: [] };
      if (!allowed(actor, "posts.edit-public", holder) || actor.personId === null)
        return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody();
      const title = text(form, "title");
      const body = text(form, "body");
      const checked = await checkText(kit, title, body);
      if (!checked.ok) {
        const again = (
          <PostForm
            action={`/posts/${post.id}/edit`}
            heading="Edit post"
            title={title}
            body={body}
            problem={checked.problem}
          />
        );
        return screen(c, kit, "Edit post", again);
      }
      await kit.db.sql`
        update posts_posts
        set title = ${checked.title}, body = ${checked.body}, updated_at = now(),
            edited_by = ${actor.personId}
        where id = ${post.id}
      `;
      const by = { personId: actor.personId, throughAssistant: false };
      const ref = makeRef(post.home, post.id);
      await kit.events.emit("posts.edited", by, ref, { title: checked.title });
      return c.redirect(`/posts/${post.id}`, 303);
    });
  },
};
