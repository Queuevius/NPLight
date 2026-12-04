// Room 2: Posts. Anyone can read public posts; signed-in people can write them,
// and, like a wiki, edit any public post. Every change is told to the event hub.
import type { Kit, Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { actorOf, allowed } from "../../core/permissions/offers.ts";
import { isId, makeRef, newId } from "../../core/ids/offers.ts";
import { Button, Field, LinkButton, TextArea } from "../../theme/offers.tsx";
import { nameOf, personNamed, screen } from "../accounts/offers.tsx";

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

// A tag is # then letters, numbers or _, such as #PDX. Tags are kept lowercase.
const TAG = /#([\p{L}\p{N}_]{1,50})/gu;

export function tagsIn(text: string): string[] {
  const found = new Set<string>();
  for (const m of text.matchAll(TAG)) found.add((m[1] ?? "").toLowerCase());
  return [...found];
}

async function saveTags(db: Database, id: string, title: string, body: string): Promise<void> {
  await db.sql`delete from posts_tags where post_id = ${id}`;
  for (const tag of tagsIn(`${title} ${body}`)) {
    await db.sql`insert into posts_tags (post_id, tag) values (${id}, ${tag}) on conflict do nothing`;
  }
}

// The newest posts carrying a tag.
export async function postsTagged(db: Database, tag: string, limit = 100): Promise<Post[]> {
  const rows = await db.sql<Row[]>`
    select p.id, p.home, p.owner_id, p.title, p.body, p.created_at, p.updated_at
    from posts_posts p join posts_tags t on t.post_id = p.id
    where t.tag = ${tag.toLowerCase()} order by p.updated_at desc limit ${limit}
  `;
  return rows.map(fromRow);
}

// The newest posts whose title or text holds the words.
export async function postsMatching(db: Database, words: string, limit = 100): Promise<Post[]> {
  const like = `%${words.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
  const rows = await db.sql<Row[]>`
    select id, home, owner_id, title, body, created_at, updated_at
    from posts_posts where title ilike ${like} or body ilike ${like}
    order by updated_at desc limit ${limit}
  `;
  return rows.map(fromRow);
}

// The newest posts one person wrote.
export async function postsBy(db: Database, personId: string, limit = 100): Promise<Post[]> {
  const rows = await db.sql<Row[]>`
    select id, home, owner_id, title, body, created_at, updated_at
    from posts_posts where owner_id = ${personId} order by updated_at desc limit ${limit}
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
        <p>
          <Tagged text={part} />
        </p>
      ))}
    </>
  );
}

// Plain text with each #tag turned into a link to that tag's posts.
function Tagged(props: { text: string }) {
  const out: (string | ReturnType<typeof TagLink>)[] = [];
  let last = 0;
  for (const m of props.text.matchAll(TAG)) {
    const at = m.index ?? 0;
    out.push(props.text.slice(last, at));
    out.push(<TagLink tag={m[1] ?? ""} />);
    last = at + m[0].length;
  }
  out.push(props.text.slice(last));
  return <>{out}</>;
}

function TagLink(props: { tag: string }) {
  return (
    <a class="tag" href={`/posts?tag=${encodeURIComponent(props.tag.toLowerCase())}`}>
      #{props.tag}
    </a>
  );
}

// A list of posts with who wrote each and when it changed.
function PostList(props: { posts: Post[]; names: Map<string, string> }) {
  if (props.posts.length === 0) return <p>No posts found.</p>;
  return (
    <ul class="post-list">
      {props.posts.map((post) => (
        <li>
          <a href={`/posts/${post.id}`}>{post.title}</a>
          <div class="meta">
            {props.names.get(post.ownerId) ?? "someone"}, {when(post.updatedAt)}
          </div>
        </li>
      ))}
    </ul>
  );
}

async function namesFor(db: Database, posts: Post[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  for (const id of new Set(posts.map((p) => p.ownerId))) {
    const name = await nameOf(db, id);
    if (name !== null) names.set(id, name);
  }
  return names;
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
      const canRead = allowed(actor, "posts.read-public");
      const q = (c.req.query("q") ?? "").trim().slice(0, 200);
      let tag = (c.req.query("tag") ?? "").trim().toLowerCase().slice(0, 50);
      if (tag === "" && q.startsWith("#")) tag = q.slice(1).toLowerCase();
      let heading = "All posts";
      let posts: Post[] = [];
      if (canRead && tag !== "") {
        heading = `#${tag}`;
        posts = await postsTagged(kit.db, tag);
      } else if (canRead && q !== "") {
        heading = `Search: ${q}`;
        posts = await postsMatching(kit.db, q);
      } else if (canRead) {
        posts = await newestPosts(kit.db);
      }
      const canWrite = allowed(actor, "posts.create");
      const body = (
        <>
          <h1>{heading}</h1>
          {canWrite ? (
            <LinkButton href="/posts/new" label="Write a post" />
          ) : (
            <p>
              <a href="/accounts/sign-in">Sign in</a> to write a post.
            </p>
          )}
          <PostList posts={posts} names={await namesFor(kit.db, posts)} />
        </>
      );
      return screen(c, kit, heading, body);
    });

    router.get("/by/:name", async (c) => {
      const person = await personNamed(kit.db, c.req.param("name"));
      if (person === null) return c.notFound();
      const posts = await postsBy(kit.db, person.personId);
      const body = (
        <>
          <h1>{person.name}</h1>
          <h2>Posts</h2>
          <PostList posts={posts} names={new Map([[person.personId, person.name]])} />
        </>
      );
      return screen(c, kit, person.name, body);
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
      await saveTags(kit.db, id, checked.title, checked.body);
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
            Written by <a href={`/posts/by/${author}`}>{author}</a>. Changed {when(post.updatedAt)}.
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
      await saveTags(kit.db, post.id, checked.title, checked.body);
      const by = { personId: actor.personId, throughAssistant: false };
      const ref = makeRef(post.home, post.id);
      await kit.events.emit("posts.edited", by, ref, { title: checked.title });
      return c.redirect(`/posts/${post.id}`, 303);
    });
  },
};
