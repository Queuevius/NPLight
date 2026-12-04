// Room 2: Posts. Subjects hold problems, problems hold ideas, and any post can carry layers
// (discussions, expert notes, lived experience). Quick shares stand alone. Like a wiki,
// signed-in people can edit any public post; every saved state is kept by the versions room.
import type { Kit, Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { actorOf, allowed, type Actor } from "../../core/permissions/offers.ts";
import { isId, makeRef, newId } from "../../core/ids/offers.ts";
import { Button, Field, Hidden, LinkButton, Select, TextArea } from "../../theme/offers.tsx";
import { nameOf, personNamed, screen } from "../accounts/offers.tsx";
import { saveVersion, versionById } from "../versions/offers.tsx";
import { ReactionBox, averagesOf, summaryOf } from "../reactions/offers.tsx";
import { TrackButton, isTracking } from "../notifications/offers.tsx";

export const MAX_TITLE = 200;

// The kinds of post, and which kind each must sit under (null means it stands alone).
export const TYPES = ["subject", "problem", "idea", "quick", "layer"] as const;
export type PostType = (typeof TYPES)[number];
const NEEDS: Record<PostType, PostType | "any" | null> = {
  subject: null,
  problem: "subject",
  idea: "problem",
  quick: null,
  layer: "any",
};
const TYPE_NAMES: Record<PostType, string> = {
  subject: "Subject",
  problem: "Problem",
  idea: "Idea",
  quick: "Quick share",
  layer: "Layer",
};
export const LAYER_KINDS = ["discussion", "expert", "lived", "identity", "nvc"] as const;
const LAYER_NAMES: Record<string, string> = {
  discussion: "Discussion",
  expert: "Expert",
  lived: "Lived experience",
  identity: "Identity",
  nvc: "NVC",
};

export type Post = {
  id: string;
  home: string;
  ownerId: string;
  type: PostType;
  parentId: string | null;
  layerKind: string | null;
  title: string;
  body: string;
  createdAt: Date;
  updatedAt: Date;
};

type Row = {
  id: string;
  home: string;
  owner_id: string;
  post_type: string;
  parent_id: string | null;
  layer_kind: string | null;
  title: string;
  body: string;
  created_at: Date;
  updated_at: Date;
};

function asType(value: string): PostType {
  return (TYPES as readonly string[]).includes(value) ? (value as PostType) : "quick";
}

function fromRow(row: Row): Post {
  return {
    id: row.id,
    home: row.home,
    ownerId: row.owner_id,
    type: asType(row.post_type),
    parentId: row.parent_id,
    layerKind: row.layer_kind,
    title: row.title,
    body: row.body,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// One post by its ID, or null. Deleted posts are hidden.
export async function postById(db: Database, id: string): Promise<Post | null> {
  if (!isId(id)) return null;
  const rows = await db.sql<Row[]>`
    select * from posts_posts where id = ${id} and deleted_at is null
  `;
  const row = rows[0];
  return row === undefined ? null : fromRow(row);
}

// The newest posts first, leaving out layers. A type narrows the list.
export async function newestPosts(db: Database, type = "", limit = 100): Promise<Post[]> {
  const rows =
    type !== "" && type !== "layer"
      ? await db.sql<Row[]>`
          select * from posts_posts where deleted_at is null and post_type = ${type}
          order by updated_at desc limit ${limit}
        `
      : await db.sql<Row[]>`
          select * from posts_posts where deleted_at is null and post_type <> 'layer'
          order by updated_at desc limit ${limit}
        `;
  return rows.map(fromRow);
}

// The posts directly under a post, of one type.
export async function childrenOf(db: Database, id: string, type: PostType): Promise<Post[]> {
  const rows = await db.sql<Row[]>`
    select * from posts_posts
    where parent_id = ${id} and post_type = ${type} and deleted_at is null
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

async function saveTags(db: Database, id: string, title: string, body: string): Promise<void> {
  await db.sql`delete from posts_tags where post_id = ${id}`;
  for (const tag of tagsIn(`${title} ${body}`)) {
    await db.sql`insert into posts_tags (post_id, tag) values (${id}, ${tag}) on conflict do nothing`;
  }
}

// The newest posts carrying a tag.
export async function postsTagged(db: Database, tag: string, limit = 100): Promise<Post[]> {
  const rows = await db.sql<Row[]>`
    select p.* from posts_posts p join posts_tags t on t.post_id = p.id
    where t.tag = ${tag.toLowerCase()} and p.deleted_at is null
    order by p.updated_at desc limit ${limit}
  `;
  return rows.map(fromRow);
}

// The newest posts whose title or text holds the words.
export async function postsMatching(db: Database, words: string, limit = 100): Promise<Post[]> {
  const like = `%${words.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
  const rows = await db.sql<Row[]>`
    select * from posts_posts
    where (title ilike ${like} or body ilike ${like}) and deleted_at is null
    order by updated_at desc limit ${limit}
  `;
  return rows.map(fromRow);
}

// The newest posts one person wrote.
export async function postsBy(db: Database, personId: string, limit = 100): Promise<Post[]> {
  const rows = await db.sql<Row[]>`
    select * from posts_posts where owner_id = ${personId} and deleted_at is null
    order by updated_at desc limit ${limit}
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

function kindLabel(post: Post): string {
  if (post.type === "layer") return `${LAYER_NAMES[post.layerKind ?? ""] ?? "Discussion"} layer`;
  return TYPE_NAMES[post.type];
}

// The body split on blank lines into paragraphs, with #tags as links.
function Body(props: { body: string }) {
  return (
    <>
      {props.body.split(/\n\s*\n/).map((part) => (
        <p>
          <Tagged text={part} />
        </p>
      ))}
    </>
  );
}

function Tagged(props: { text: string }) {
  const out: unknown[] = [];
  let last = 0;
  for (const m of props.text.matchAll(TAG)) {
    const at = m.index ?? 0;
    out.push(props.text.slice(last, at));
    const tag = m[1] ?? "";
    out.push(
      <a class="tag" href={`/posts?tag=${encodeURIComponent(tag.toLowerCase())}`}>
        #{tag}
      </a>,
    );
    last = at + m[0].length;
  }
  out.push(props.text.slice(last));
  return <>{out}</>;
}

// A list of posts with their kind, who wrote each and when it changed.
function PostList(props: {
  posts: Post[];
  names: Map<string, string>;
  scores?: Map<string, number>;
}) {
  if (props.posts.length === 0) return <p>Nothing here yet.</p>;
  return (
    <ul class="post-list">
      {props.posts.map((post) => {
        const score = props.scores?.get(post.id);
        return (
          <li>
            <span class="kind">{kindLabel(post)}</span>{" "}
            <a href={`/posts/${post.id}`}>{post.title}</a>
            <div class="meta">
              {props.names.get(post.ownerId) ?? "someone"}, {when(post.updatedAt)}
              {score === undefined ? "" : `, rated ${score.toFixed(1)}`}
            </div>
          </li>
        );
      })}
    </ul>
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

const NEW_CHOICES = [
  { value: "subject", label: "Subject: a topic that problems sit under" },
  { value: "quick", label: "Quick share: a post on its own" },
];
const LAYER_CHOICES = LAYER_KINDS.map((k) => ({ value: k, label: LAYER_NAMES[k] ?? k }));

function PostForm(props: {
  action: string;
  heading: string;
  title: string;
  body: string;
  type?: PostType;
  parent?: Post | null;
  layerKind?: string;
  problem?: string;
}) {
  const parent = props.parent ?? null;
  const type = props.type ?? "subject";
  return (
    <>
      <h1>{props.heading}</h1>
      {parent === null ? null : (
        <p class="meta">
          Under: <a href={`/posts/${parent.id}`}>{parent.title}</a>
        </p>
      )}
      {props.problem === undefined ? null : <p class="notice">{props.problem}</p>}
      <form method="post" action={props.action}>
        {props.action === "/posts/new" && parent === null ? (
          <Select label="Kind of post" name="type" choices={NEW_CHOICES} value={type} />
        ) : (
          <Hidden name="type" value={type} />
        )}
        {parent === null ? null : <Hidden name="parent" value={parent.id} />}
        {type === "layer" && props.action === "/posts/new" ? (
          <Select
            label="Kind of layer"
            name="layer"
            choices={LAYER_CHOICES}
            value={props.layerKind ?? "discussion"}
          />
        ) : null}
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

export const room: Room = {
  key: "posts",
  mount(router, kit) {
    router.get("/", async (c) => {
      const actor = await actorOf(kit.db, c);
      const canRead = allowed(actor, "posts.read-public");
      const q = (c.req.query("q") ?? "").trim().slice(0, 200);
      const type = (c.req.query("type") ?? "").trim();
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
        const known = (TYPES as readonly string[]).includes(type) ? type : "";
        if (known !== "") heading = `${TYPE_NAMES[known as PostType]}s`;
        posts = await newestPosts(kit.db, known);
      }
      const canWrite = allowed(actor, "posts.create");
      const body = (
        <>
          <h1>{heading}</h1>
          <div class="row">
            <a href="/posts">All</a>
            <a href="/posts?type=subject">Subjects</a>
            <a href="/posts?type=problem">Problems</a>
            <a href="/posts?type=idea">Ideas</a>
            <a href="/posts?type=quick">Quick shares</a>
            {canWrite ? <LinkButton href="/posts/new" label="Write a post" /> : null}
          </div>
          {canWrite ? null : (
            <p>
              <a href="/accounts/sign-in">Sign in</a> to write a post.
            </p>
          )}
          <PostList
            posts={posts}
            names={await namesFor(
              kit.db,
              posts.map((p) => p.ownerId),
            )}
          />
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
      const type = asType(c.req.query("type") ?? "subject");
      const parent = await postById(kit.db, c.req.query("parent") ?? "");
      const heading =
        type === "layer"
          ? "Add a layer"
          : parent === null
            ? "Write a post"
            : `Add ${TYPE_NAMES[type].toLowerCase() === "idea" ? "an idea" : "a " + TYPE_NAMES[type].toLowerCase()}`;
      const form = (
        <PostForm
          action="/posts/new"
          heading={heading}
          title=""
          body=""
          type={type}
          parent={parent}
        />
      );
      return screen(c, kit, heading, form);
    });

    router.post("/new", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.create") || actor.personId === null)
        return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody();
      const title = text(form, "title");
      const body = text(form, "body");
      const type = asType(text(form, "type"));
      const parent = await postById(kit.db, text(form, "parent"));
      const layerKind = (LAYER_KINDS as readonly string[]).includes(text(form, "layer"))
        ? text(form, "layer")
        : "discussion";
      const again = (problem: string) =>
        screen(
          c,
          kit,
          "Write a post",
          <PostForm
            action="/posts/new"
            heading="Write a post"
            title={title}
            body={body}
            type={type}
            parent={parent}
            layerKind={layerKind}
            problem={problem}
          />,
        );
      const needs = NEEDS[type];
      if (needs !== null && parent === null)
        return again("This kind of post needs a post above it.");
      if (needs !== null && needs !== "any" && parent?.type !== needs)
        return again(`${TYPE_NAMES[type]}s go under a ${TYPE_NAMES[needs]}.`);
      const checked = await checkText(kit, title, body);
      if (!checked.ok) return again(checked.problem);
      const id = newId();
      const ref = makeRef(kit.home, id);
      const parentId = needs === null ? null : (parent?.id ?? null);
      await kit.db.sql`
        insert into posts_posts (id, home, owner_id, post_type, parent_id, layer_kind, title, body)
        values (${id}, ${ref.home}, ${actor.personId}, ${type}, ${parentId},
          ${type === "layer" ? layerKind : null}, ${checked.title}, ${checked.body})
      `;
      await saveTags(kit.db, id, checked.title, checked.body);
      await saveVersion(kit.db, id, checked.title, checked.body, actor.personId);
      await kit.events.emit("posts.created", by(actor), ref, { title: checked.title, type });
      if (parent !== null && parentId !== null) {
        const kind = type === "layer" ? "posts.layer-added" : "posts.child-added";
        await kit.events.emit(kind, by(actor), makeRef(parent.home, parent.id), {
          title: parent.title,
          link: `/posts/${id}`,
          what: type === "idea" ? "added an idea to" : "added a problem to",
        });
      }
      return c.redirect(`/posts/${id}`, 303);
    });

    router.get("/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      const post = await postById(kit.db, c.req.param("id"));
      if (post === null || !allowed(actor, "posts.read-public")) return c.notFound();
      const holder = { ownerId: post.ownerId, members: [] };
      const canEdit = allowed(actor, "posts.edit-public", holder);
      const canDelete = allowed(actor, "posts.delete-own", holder);
      const canWrite = allowed(actor, "posts.create");
      const trail = await trailOf(kit.db, post);
      const layers = await childrenOf(kit.db, post.id, "layer");
      const childType: PostType | null =
        post.type === "subject" ? "problem" : post.type === "problem" ? "idea" : null;
      let children = childType === null ? [] : await childrenOf(kit.db, post.id, childType);
      const scores = await averagesOf(
        kit.db,
        children.map((p) => p.id),
      );
      if (childType === "idea") {
        children = [...children].sort(
          (a, b) => (scores.get(b.id) ?? -1) - (scores.get(a.id) ?? -1),
        );
      }
      const comments = await kit.db.sql<
        { id: string; person_id: string; body: string; at: Date }[]
      >`
        select id, person_id, body, at from posts_comments
        where post_id = ${post.id} and deleted_at is null order by at
      `;
      const names = await namesFor(kit.db, [
        post.ownerId,
        ...children.map((p) => p.ownerId),
        ...layers.map((p) => p.ownerId),
        ...comments.map((x) => x.person_id),
      ]);
      const author = names.get(post.ownerId) ?? "someone";
      const summary = await summaryOf(kit.db, post.id, actor.personId);
      const tracking =
        actor.personId === null ? false : await isTracking(kit.db, actor.personId, post.id);
      const childName = childType === null ? "" : TYPE_NAMES[childType];
      const body = (
        <article>
          {trail.length === 0 ? null : (
            <p class="trail">
              {trail.map((p, i) => (
                <>
                  {i > 0 ? " / " : ""}
                  <a href={`/posts/${p.id}`}>{p.title}</a>
                </>
              ))}
            </p>
          )}
          <p class="kind">{kindLabel(post)}</p>
          <h1>{post.title}</h1>
          <div class="meta">
            Written by <a href={`/posts/by/${author}`}>{author}</a>. Changed {when(post.updatedAt)}.
          </div>
          <Body body={post.body} />
          <div class="row">
            {canEdit ? (
              <LinkButton href={`/posts/${post.id}/edit`} label="Edit" kind="plain" />
            ) : null}
            <LinkButton href={`/versions/of/${post.id}`} label="History" kind="plain" />
            {actor.personId === null ? null : <TrackButton postId={post.id} tracking={tracking} />}
            {canDelete ? (
              <form method="post" action={`/posts/${post.id}/delete`}>
                <Button label="Delete" kind="danger" />
              </form>
            ) : null}
          </div>
          <ReactionBox postId={post.id} summary={summary} signedIn={actor.personId !== null} />
          {childType === null ? null : (
            <section class="panel">
              <h2>{childName}s</h2>
              <PostList posts={children} names={names} scores={scores} />
              {canWrite ? (
                <LinkButton
                  href={`/posts/new?type=${childType}&parent=${post.id}`}
                  label={`Add ${childType === "idea" ? "an idea" : "a problem"}`}
                />
              ) : null}
            </section>
          )}
          <section class="panel">
            <h2>Layers</h2>
            <PostList posts={layers} names={names} />
            {canWrite ? (
              <LinkButton
                href={`/posts/new?type=layer&parent=${post.id}`}
                label="Add a layer"
                kind="plain"
              />
            ) : null}
          </section>
          <section class="panel">
            <h2>Comments</h2>
            {comments.length === 0 ? <p>No comments yet.</p> : null}
            {comments.map((x) => (
              <div>
                <p class="meta">
                  {names.get(x.person_id) ?? "someone"}, {when(x.at)}
                </p>
                <Body body={x.body} />
              </div>
            ))}
            {canWrite ? (
              <form method="post" action={`/posts/${post.id}/comment`}>
                <TextArea label="Add a comment" name="body" />
                <Button label="Comment" />
              </form>
            ) : null}
          </section>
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
          type={post.type}
        />
      );
      return screen(c, kit, "Edit post", form);
    });

    // Saves new words over a post, keeping the old ones in the history.
    const change = async (actor: Actor, post: Post, title: string, body: string, kind: string) => {
      const personId = actor.personId ?? "";
      await kit.db.sql`
        update posts_posts
        set title = ${title}, body = ${body}, updated_at = now(), edited_by = ${personId}
        where id = ${post.id}
      `;
      await saveTags(kit.db, post.id, title, body);
      await saveVersion(kit.db, post.id, title, body, personId);
      await kit.events.emit(kind, by(actor), makeRef(post.home, post.id), { title });
    };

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
            type={post.type}
            problem={checked.problem}
          />
        );
        return screen(c, kit, "Edit post", again);
      }
      await change(actor, post, checked.title, checked.body, "posts.edited");
      return c.redirect(`/posts/${post.id}`, 303);
    });

    router.post("/:id/restore/:versionId", async (c) => {
      const actor = await actorOf(kit.db, c);
      const post = await postById(kit.db, c.req.param("id"));
      const version = await versionById(kit.db, c.req.param("versionId"));
      if (post === null || version === null || version.postId !== post.id) return c.notFound();
      if (!allowed(actor, "versions.restore") || actor.personId === null)
        return c.redirect("/accounts/sign-in", 303);
      await change(actor, post, version.title, version.body, "posts.restored");
      return c.redirect(`/posts/${post.id}`, 303);
    });

    router.post("/:id/comment", async (c) => {
      const actor = await actorOf(kit.db, c);
      const post = await postById(kit.db, c.req.param("id"));
      if (post === null) return c.notFound();
      if (!allowed(actor, "posts.create") || actor.personId === null)
        return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody();
      const checked = await kit.doorIn.takeIn(text(form, "body"), "site");
      if (checked.ok) {
        await kit.db.sql`
          insert into posts_comments (id, post_id, person_id, body)
          values (${newId()}, ${post.id}, ${actor.personId}, ${checked.text})
        `;
        await kit.events.emit("posts.commented", by(actor), makeRef(post.home, post.id), {
          title: post.title,
        });
      }
      return c.redirect(`/posts/${post.id}`, 303);
    });

    router.post("/:id/delete", async (c) => {
      const actor = await actorOf(kit.db, c);
      const post = await postById(kit.db, c.req.param("id"));
      if (post === null) return c.notFound();
      const holder = { ownerId: post.ownerId, members: [] };
      if (!allowed(actor, "posts.delete-own", holder)) return c.redirect(`/posts/${post.id}`, 303);
      await kit.db.sql`update posts_posts set deleted_at = now() where id = ${post.id}`;
      await kit.events.emit("posts.deleted", by(actor), makeRef(post.home, post.id), {
        title: post.title,
      });
      return c.redirect("/posts", 303);
    });
  },
};
