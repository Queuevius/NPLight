// Room 2: Posts. Subjects hold problems, problems hold ideas, and any post can carry layers
// (discussions, expert notes, lived experience). Quick shares stand alone. Like a wiki,
// signed-in people can edit any public post; every saved state is kept by the versions room.
// Subjects can be private (only chosen people see them) or curated (only chosen people edit).
import type { Context } from "hono";
import type { Kit, Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { actorOf, allowed, type Actor } from "../../core/permissions/offers.ts";
import { isId, makeRef, newId } from "../../core/ids/offers.ts";
import {
  BlockedWord,
  Button,
  Check,
  Field,
  FileField,
  Hidden,
  LinkButton,
  Select,
  TextArea,
} from "../../theme/offers.tsx";
import { nameOf, personNamed, screen } from "../accounts/offers.tsx";
import {
  PreviousEditions,
  myDeleteAsks,
  saveVersion,
  versionById,
  versionsOf,
} from "../versions/offers.tsx";
import {
  RatingHeading,
  ReportShare,
  averagesOf,
  myItemFlags,
  scoreCounts,
  sharedBy,
  sharesOf,
  summaryOf,
} from "../reactions/offers.tsx";
import { TrackButton, trackChoices } from "../notifications/offers.tsx";
import { groupNames, groupsOf } from "../groups/offers.tsx";
import {
  KINDS,
  PostAs,
  SectionPanel,
  Thread,
  blockedAt,
  sectionsOf,
  speakingFor,
  type Entry,
} from "../sections/offers.tsx";
import { TOKEN_NAMES, TokenBar, tokensOf, type Token } from "../tokens/offers.tsx";

export const MAX_TITLE = 200;

// Bodies longer than this many letters show the rest under See more.
export const MAX_BODY_SHOWN = 2000;

// Comments shown at a time; Load more shows this many more.
const COMMENT_PAGE = 5;

// Pictures: at most this many per post, each at most this big, JPEG or PNG only.
export const MAX_PICTURES = 20;
export const MAX_PICTURE_BYTES = 5 * 1024 * 1024;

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
  private: boolean;
  curated: boolean;
  group_id: string | null;
  switched_off: boolean;
  editing_off: boolean;
  layers_off: boolean;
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
    private: row.private,
    curated: row.curated,
    groupId: row.group_id,
    switchedOff: row.switched_off,
    editingOff: row.editing_off,
    layersOff: row.layers_off,
  };
}

// Who is looking at a list: their ID ("" for nobody) and whether they are an admin.
type Viewer = { me: string; admin: boolean };

function viewerOf(actor: Actor): Viewer {
  return {
    me: actor.personId ?? "",
    admin: actor.personId !== null && (actor.level === "admin" || actor.level === "master_admin"),
  };
}

// Leaves out posts that are private to other people: the post itself, the post it sits
// under, or the one above that. Admins see everything.
function seeable(db: Database, v: Viewer) {
  if (v.admin) return db.sql`true`;
  return db.sql`not exists (
    select 1 from posts_posts m
    where m.private and m.owner_id <> ${v.me}
      and not exists (select 1 from posts_people pp where pp.post_id = m.id and pp.person_id = ${v.me})
      and (m.id = p.id or m.id = p.parent_id
        or m.id = (select g.parent_id from posts_posts g where g.id = p.parent_id))
  )`;
}

// One post by its ID, or null. Deleted posts are hidden. Does not check who may see it.
export async function postById(db: Database, id: string): Promise<Post | null> {
  if (!isId(id)) return null;
  const rows = await db.sql<Row[]>`
    select * from posts_posts where id = ${id} and deleted_at is null
  `;
  const row = rows[0];
  return row === undefined ? null : fromRow(row);
}

// True when this person may see this post.
async function canSee(db: Database, actor: Actor, id: string): Promise<boolean> {
  const rows = await db.sql<{ id: string }[]>`
    select p.id from posts_posts p where p.id = ${id} and ${seeable(db, viewerOf(actor))}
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

// The newest posts first, leaving out layers. A type narrows the list.
async function newestPosts(db: Database, v: Viewer, type = "", limit = 100): Promise<Post[]> {
  const rows =
    type !== "" && type !== "layer"
      ? await db.sql<Row[]>`
          select * from posts_posts p where deleted_at is null and post_type = ${type}
            and ${seeable(db, v)}
          order by updated_at desc limit ${limit}
        `
      : await db.sql<Row[]>`
          select * from posts_posts p where deleted_at is null and post_type <> 'layer'
            and ${seeable(db, v)}
          order by updated_at desc limit ${limit}
        `;
  return rows.map(fromRow);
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

async function saveTags(db: Database, id: string, title: string, body: string): Promise<void> {
  await db.sql`delete from posts_tags where post_id = ${id}`;
  for (const tag of tagsIn(`${title} ${body}`)) {
    await db.sql`insert into posts_tags (post_id, tag) values (${id}, ${tag}) on conflict do nothing`;
  }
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

// The newest posts carrying a tag.
async function postsTagged(db: Database, v: Viewer, tag: string, limit = 100): Promise<Post[]> {
  const rows = await db.sql<Row[]>`
    select p.* from posts_posts p join posts_tags t on t.post_id = p.id
    where t.tag = ${tag.toLowerCase()} and p.deleted_at is null and ${seeable(db, v)}
    order by p.updated_at desc limit ${limit}
  `;
  return rows.map(fromRow);
}

// The newest posts carrying a resource tag.
async function postsWithResource(db: Database, v: Viewer, tag: string): Promise<Post[]> {
  const rows = await db.sql<Row[]>`
    select p.* from posts_posts p join posts_resource_tags t on t.post_id = p.id
    where t.tag = ${tag.toLowerCase()} and p.deleted_at is null and ${seeable(db, v)}
    order by p.updated_at desc limit 100
  `;
  return rows.map(fromRow);
}

// The newest posts whose title or text holds the words.
async function postsMatching(db: Database, v: Viewer, words: string, limit = 100): Promise<Post[]> {
  const like = `%${words.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
  const rows = await db.sql<Row[]>`
    select * from posts_posts p
    where (title ilike ${like} or body ilike ${like}) and deleted_at is null and ${seeable(db, v)}
    order by updated_at desc limit ${limit}
  `;
  return rows.map(fromRow);
}

// The newest posts one person wrote.
async function postsBy(db: Database, v: Viewer, personId: string, limit = 100): Promise<Post[]> {
  const rows = await db.sql<Row[]>`
    select * from posts_posts p where owner_id = ${personId} and deleted_at is null
      and ${seeable(db, v)}
    order by updated_at desc limit ${limit}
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
    const name = raw.trim().replace(/^@/, "").toLowerCase();
    if (name === "") continue;
    const p = await personNamed(db, name);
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
function editRight(actor: Actor, post: Post, editors: string[]): boolean {
  if (post.editingOff) return allowed(actor, "posts.admin-edit");
  if (post.curated)
    return allowed(actor, "posts.edit-curated", { ownerId: post.ownerId, members: editors });
  if (post.private) return allowed(actor, "posts.edit-own", { ownerId: post.ownerId, members: [] });
  return allowed(actor, "posts.edit-public", { ownerId: post.ownerId, members: [] });
}

function text(form: Record<string, unknown>, key: string): string {
  const v = form[key];
  return typeof v === "string" ? v : "";
}

function when(at: Date): string {
  return at.toISOString().slice(0, 16).replace("T", " ");
}

function kindLabel(post: Post): string {
  if (post.type === "layer") {
    if ((post.layerKind ?? "").startsWith("group-")) return "Group layer";
    return `${LAYER_NAMES[post.layerKind ?? ""] ?? "Discussion"} layer`;
  }
  return TYPE_NAMES[post.type] + (post.private ? " (private)" : "");
}

// Turns text into pieces: #tags become links, and words a token is about get marked.
function Tagged(props: { text: string; tokens?: Token[] | undefined }) {
  const out: unknown[] = [];
  const marks = (props.tokens ?? []).filter((t) => t.quote !== "" && props.text.includes(t.quote));
  let rest = props.text;
  const plain = (s: string) => {
    let last = 0;
    for (const m of s.matchAll(TAG)) {
      const at = m.index ?? 0;
      out.push(s.slice(last, at));
      const tag = m[1] ?? "";
      out.push(
        <a class="tag" href={`/posts?tag=${encodeURIComponent(tag.toLowerCase())}`}>
          #{tag}
        </a>,
      );
      last = at + m[0].length;
    }
    out.push(s.slice(last));
  };
  for (;;) {
    let first: { at: number; token: Token } | null = null;
    for (const t of marks) {
      const at = rest.indexOf(t.quote);
      if (at >= 0 && (first === null || at < first.at)) first = { at, token: t };
    }
    if (first === null) break;
    plain(rest.slice(0, first.at));
    const t = first.token;
    out.push(
      <a class={`token-mark token-${t.kind}`} href={`/tokens/${t.id}`} title={TOKEN_NAMES[t.kind]}>
        {t.quote}
        <span class="token-chip">{TOKEN_NAMES[t.kind]}</span>
      </a>,
    );
    rest = rest.slice(first.at + t.quote.length);
    marks.splice(marks.indexOf(t), 1);
  }
  plain(rest);
  return <>{out}</>;
}

function Paragraphs(props: { body: string; tokens?: Token[] | undefined }) {
  return (
    <>
      {props.body.split(/\n\s*\n/).map((part) => (
        <p>
          <Tagged text={part} tokens={props.tokens} />
        </p>
      ))}
    </>
  );
}

// The body split on blank lines into paragraphs. Long bodies fold after MAX_BODY_SHOWN letters.
function Body(props: { body: string; tokens?: Token[] | undefined }) {
  if (props.body.length <= MAX_BODY_SHOWN) return <Paragraphs {...props} />;
  const para = props.body.lastIndexOf("\n\n", MAX_BODY_SHOWN);
  const space = props.body.lastIndexOf(" ", MAX_BODY_SHOWN);
  const cut = para > MAX_BODY_SHOWN / 2 ? para : space > 0 ? space : MAX_BODY_SHOWN;
  return (
    <>
      <Paragraphs body={props.body.slice(0, cut)} tokens={props.tokens} />
      <details class="more">
        <summary>See more</summary>
        <Paragraphs body={props.body.slice(cut).trim()} tokens={props.tokens} />
      </details>
    </>
  );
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
    <a href={`/posts/${props.post.id}`}>{props.post.title}</a>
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

// The drop-down that moves between the main post and its layers.
function LayerPicker(props: {
  mainId: string;
  current: string;
  groups: { id: string; name: string }[];
  off: boolean;
}) {
  const choices = [
    { value: "main", label: "Main post" },
    ...LAYER_KINDS.map((k) => ({ value: k as string, label: `${LAYER_NAMES[k] ?? k} layer` })),
    ...props.groups.map((g) => ({ value: `group-${g.id}`, label: `${g.name} (group layer)` })),
  ];
  return (
    <form class="row layer-picker" method="get" action={`/posts/${props.mainId}/layer`}>
      <Select label="Layers" name="kind" choices={choices} value={props.current} />
      <Button label="Go" kind="plain" />
      {props.off ? <span class="meta">Adding layers turned off by admins</span> : null}
    </form>
  );
}

const NEW_CHOICES = [
  { value: "subject", label: "Subject: a topic that problems sit under" },
  { value: "quick", label: "Quick share: a post on its own" },
];
const LAYER_CHOICES = LAYER_KINDS.map((k) => ({ value: k, label: LAYER_NAMES[k] ?? k }));

type FormValues = {
  title: string;
  body: string;
  isPrivate?: boolean | undefined;
  isCurated?: boolean | undefined;
  seeNames?: string | undefined;
  editNames?: string | undefined;
};

function PostForm(props: {
  action: string;
  heading: string;
  values: FormValues;
  type?: PostType | undefined;
  parent?: Post | null | undefined;
  layerKind?: string | undefined;
  problem?: string | undefined;
  blocked?: string | undefined;
  owner?: boolean | undefined;
  myGroups?: { id: string; name: string }[] | undefined;
  me?: string | undefined;
  pictures?: { id: string }[] | undefined;
}) {
  const parent = props.parent ?? null;
  const type = props.type ?? "subject";
  const v = props.values;
  const isNew = props.action === "/posts/new";
  const subjectChoices = type === "subject" && (props.owner ?? true);
  return (
    <>
      <h1>{props.heading}</h1>
      {parent === null ? null : (
        <p class="meta">
          Under: <a href={`/posts/${parent.id}`}>{parent.title}</a>
        </p>
      )}
      {props.blocked === undefined ? null : <BlockedWord word={props.blocked} feedback="/survey" />}
      {props.problem === undefined ? null : <p class="notice">{props.problem}</p>}
      <form method="post" action={props.action} enctype="multipart/form-data">
        {isNew && parent === null ? (
          <Select label="Kind of post" name="type" choices={NEW_CHOICES} value={type} />
        ) : (
          <Hidden name="type" value={type} />
        )}
        {parent === null ? null : <Hidden name="parent" value={parent.id} />}
        {type === "layer" && isNew ? (
          <Select
            label="Kind of layer"
            name="layer"
            choices={LAYER_CHOICES}
            value={props.layerKind ?? "discussion"}
          />
        ) : null}
        <Field label="Title" name="title" value={v.title} />
        <TextArea label="Post" name="body" value={v.body} />
        {type === "layer" ? null : (
          <FileField
            label={`Pictures (JPEG or PNG, up to ${MAX_PICTURES}, 5 MB each)`}
            name="pictures"
            accept="image/jpeg, image/png"
            many
          />
        )}
        {subjectChoices ? (
          <fieldset class="choices">
            <legend>Who can see and edit this subject</legend>
            <Check label="Make this subject private?" name="private" checked={v.isPrivate} />
            <Field
              label="People who can see it when private (names, separated by commas)"
              name="see"
              value={v.seeNames ?? ""}
            />
            <Check label="Make this subject curated?" name="curated" checked={v.isCurated} />
            <Field
              label="People who can edit it when curated (names, separated by commas)"
              name="editors"
              value={v.editNames ?? ""}
            />
          </fieldset>
        ) : null}
        {isNew && props.me !== undefined ? (
          <PostAs groups={props.myGroups ?? []} me={props.me} />
        ) : null}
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
  const b = await kit.doorIn.takeIn(body, "site");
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
    select id from posts_pictures where post_id = ${postId} order by at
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
      {many ? (
        <p class="meta">
          Slide sideways to see all {props.pictures.length} pictures. Press one to make it big.
        </p>
      ) : (
        <p class="meta">Press a picture to make it big.</p>
      )}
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
function TranslatePicker(props: { postId: string; saved: Set<string>; current: string }) {
  const choices = [
    { value: "", label: "Translate page to..." },
    ...Object.entries(LANGUAGES).map(([code, name]) => ({
      value: code,
      label: props.saved.has(code) ? `${name} (saved)` : name,
    })),
  ];
  return (
    <form class="row translate" method="post" action={`/posts/${props.postId}/translate`}>
      <Select label="Translate" name="lang" choices={choices} value={props.current} />
      <Button label="Translate" kind="plain" />
      <span class="meta">(saved) = a translation is saved and loads instantly.</span>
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
    `Translate the user's text into ${language}. Keep paragraph breaks and #tags unchanged. ` +
    "Reply with the translated title on the first line, then a blank line, then the translated " +
    "text. Write nothing else.";
  try {
    const r = await kit.ai.reply({
      system,
      messages: [{ role: "user", text: `${post.title}\n\n${post.body}` }],
    });
    const lines = r.text.trim().split("\n");
    const title = (lines[0] ?? "").trim().slice(0, MAX_TITLE);
    const body = lines.slice(1).join("\n").trim();
    if (title === "") return null;
    return { title, body: body === "" ? post.body : body, cost: r.cost };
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
};

// A post's comments, newest first: the first few top comments and every reply to them.
async function commentsOf(
  db: Database,
  postId: string,
  shown: number,
): Promise<{ entries: Entry[]; total: number }> {
  const rows = await db.sql<CommentRow[]>`
    select id, person_id, body, at, parent_id, group_id, edited_at from posts_comments
    where post_id = ${postId} and deleted_at is null order by at desc
  `;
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
    }));
  return { entries, total: top.length };
}

export const room: Room = {
  key: "posts",
  mount(router, kit) {
    router.get("/", async (c) => {
      const actor = await actorOf(kit.db, c);
      const v = viewerOf(actor);
      const canRead = allowed(actor, "posts.read-public");
      const q = (c.req.query("q") ?? "").trim().slice(0, 200);
      const type = (c.req.query("type") ?? "").trim();
      const resource = (c.req.query("resource") ?? "").trim().toLowerCase().slice(0, 50);
      let tag = (c.req.query("tag") ?? "").trim().toLowerCase().slice(0, 50);
      if (tag === "" && q.startsWith("#")) tag = q.slice(1).toLowerCase();
      let heading = "All posts";
      let posts: Post[] = [];
      if (canRead && resource !== "") {
        heading = `Resource: #${resource}`;
        posts = await postsWithResource(kit.db, v, resource);
      } else if (canRead && tag !== "") {
        heading = `#${tag}`;
        posts = await postsTagged(kit.db, v, tag);
      } else if (canRead && q !== "") {
        heading = `Search: ${q}`;
        posts = await postsMatching(kit.db, v, q);
      } else if (canRead) {
        const known = (TYPES as readonly string[]).includes(type) ? type : "";
        if (known !== "") heading = `${TYPE_NAMES[known as PostType]}s`;
        posts = await newestPosts(kit.db, v, known);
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
      const actor = await actorOf(kit.db, c);
      const v = viewerOf(actor);
      const person = await personNamed(kit.db, c.req.param("name"));
      if (person === null) return c.notFound();
      const posts = await postsBy(kit.db, v, person.personId);
      const shared = await postsByIds(kit.db, v, await sharedBy(kit.db, person.personId));
      const body = (
        <>
          <h1>{person.name}</h1>
          <h2>Posts</h2>
          <PostList posts={posts} names={new Map([[person.personId, person.name]])} />
          <h2>Shared</h2>
          <PostList
            posts={shared}
            names={await namesFor(
              kit.db,
              shared.map((p) => p.ownerId),
            )}
          />
        </>
      );
      return screen(c, kit, person.name, body);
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
    ): Promise<string[]> => {
      const isPrivate = text(form, "private") === "yes";
      const isCurated = text(form, "curated") === "yes";
      const see = await peopleNamed(kit.db, text(form, "see"));
      const editors = await peopleNamed(kit.db, text(form, "editors"));
      await kit.db.sql`
        update posts_posts set private = ${isPrivate}, curated = ${isCurated} where id = ${post.id}
      `;
      await setPeople(kit.db, post.id, "see", see.ids);
      await setPeople(kit.db, post.id, "edit", editors.ids);
      return [...see.unknown, ...editors.unknown];
    };

    const nameList = async (ids: string[]) =>
      (await Promise.all(ids.map((id) => nameOf(kit.db, id)))).filter((n) => n !== null).join(", ");

    router.get("/new", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.create") || actor.personId === null)
        return c.redirect("/accounts/sign-in", 303);
      const type = asType(c.req.query("type") ?? "subject");
      const parent = await openPost(kit.db, actor, c.req.query("parent") ?? "", true);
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
          values={{ title: "", body: "" }}
          type={type}
          parent={parent}
          myGroups={await groupsOf(kit.db, actor.personId)}
          me={(await nameOf(kit.db, actor.personId)) ?? "you"}
        />
      );
      return screen(c, kit, heading, form);
    });

    router.post("/new", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.create") || actor.personId === null)
        return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody({ all: true });
      const title = text(form, "title");
      const body = text(form, "body");
      const type = asType(text(form, "type"));
      const parent = await openPost(kit.db, actor, text(form, "parent"), true);
      const layerKind = (LAYER_KINDS as readonly string[]).includes(text(form, "layer"))
        ? text(form, "layer")
        : "discussion";
      const values: FormValues = {
        title,
        body,
        isPrivate: text(form, "private") === "yes",
        isCurated: text(form, "curated") === "yes",
        seeNames: text(form, "see"),
        editNames: text(form, "editors"),
      };
      const myGroups = await groupsOf(kit.db, actor.personId);
      const me = (await nameOf(kit.db, actor.personId)) ?? "you";
      const again = (problem: string, blocked?: string) =>
        screen(
          c,
          kit,
          "Write a post",
          <PostForm
            action="/posts/new"
            heading="Write a post"
            values={values}
            type={type}
            parent={parent}
            layerKind={layerKind}
            problem={problem === "" ? undefined : problem}
            blocked={blocked}
            myGroups={myGroups}
            me={me}
          />,
        );
      const needs = NEEDS[type];
      if (needs !== null && parent === null)
        return again("This kind of post needs a post above it.");
      if (needs !== null && needs !== "any" && parent?.type !== needs)
        return again(`${TYPE_NAMES[type]}s go under a ${TYPE_NAMES[needs]}.`);
      if (type === "layer" && parent !== null && parent.layersOff)
        return again("Adding layers to this post was turned off by the admins.");
      const checked = await checkText(kit, title, body);
      if (!checked.ok) return again(checked.problem, checked.blocked);
      const id = newId();
      const ref = makeRef(kit.home, id);
      const parentId = needs === null ? null : (parent?.id ?? null);
      const groupId = await speakingFor(kit.db, actor.personId, text(form, "as"));
      await kit.db.sql`
        insert into posts_posts
          (id, home, owner_id, post_type, parent_id, layer_kind, title, body, group_id)
        values (${id}, ${ref.home}, ${actor.personId}, ${type}, ${parentId},
          ${type === "layer" ? layerKind : null}, ${checked.title}, ${checked.body}, ${groupId})
      `;
      await saveTags(kit.db, id, checked.title, checked.body);
      await saveVersion(kit.db, id, checked.title, checked.body, actor.personId);
      if (type === "subject") await keepPeople({ id }, form);
      const pictureProblem = type === "layer" ? null : await keepPictures(id, form);
      await kit.events.emit("posts.created", by(actor), ref, { title: checked.title, type });
      if (parent !== null && parentId !== null) {
        const kind = type === "layer" ? "posts.layer-added" : "posts.child-added";
        await kit.events.emit(kind, by(actor), makeRef(parent.home, parent.id), {
          title: parent.title,
          link: `/posts/${id}`,
          what: type === "idea" ? "added an idea to" : "added a problem to",
        });
      }
      const note = pictureProblem === null ? "" : `?note=${encodeURIComponent(pictureProblem)}`;
      return c.redirect(`/posts/${id}${note}`, 303);
    });

    router.get("/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      const v = viewerOf(actor);
      const post = await postById(kit.db, c.req.param("id"));
      if (post === null || !allowed(actor, "posts.read-public")) return c.notFound();
      // A layer is a full copy of its main post for one kind of voice or one group.
      const isLayer = post.type === "layer";
      const main = isLayer ? await postById(kit.db, post.parentId ?? "") : post;
      if (main === null) return c.notFound();
      const people = await peopleOf(kit.db, main.id);
      if (!(await canSee(kit.db, actor, post.id))) {
        const seers = await nameList([main.ownerId, ...people.see, ...people.edit]);
        const asked =
          actor.personId === null
            ? false
            : (
                await kit.db.sql`
                  select 1 from posts_access_asks
                  where post_id = ${main.id} and person_id = ${actor.personId}
                `
              ).length > 0;
        const refused = (
          <article>
            <p class="notice warning">
              Sorry but this post is private, would you like to request access?
            </p>
            <p>People who can see it: {seers}</p>
            {actor.personId === null ? (
              <p>
                <a href="/accounts/sign-in">Sign in</a> to ask for access.
              </p>
            ) : asked ? (
              <p class="meta">You asked to see this post. The owner will get a notice.</p>
            ) : (
              <form method="post" action={`/posts/${main.id}/ask-access`}>
                <Button label="Request access" />
              </form>
            )}
          </article>
        );
        return screen(c, kit, "Private post", refused);
      }
      const canSwitchOff = allowed(actor, "posts.switch-off");
      const canLock = allowed(actor, "posts.lock");
      if (post.switchedOff || main.switchedOff) {
        const off = (
          <article>
            <h1>{main.title}</h1>
            <p class="notice warning">
              This Page has been disabled by Admin, No activity is allowed
            </p>
            {canSwitchOff ? (
              <form method="post" action={`/posts/${post.id}/switch`}>
                <Hidden name="what" value="off" />
                <Hidden name="to" value="no" />
                <Button label="Turn this page back on" />
              </form>
            ) : null}
          </article>
        );
        return screen(c, kit, main.title, off);
      }
      const myGroups = actor.personId === null ? [] : await groupsOf(kit.db, actor.personId);
      const groupKind = isLayer && (post.layerKind ?? "").startsWith("group-");
      const inGroup = myGroups.some((g) => `group-${g.id}` === post.layerKind);
      const canEdit = editRight(actor, main, people.edit) && (!groupKind || inGroup);
      const canDelete = allowed(actor, "posts.delete-own", { ownerId: post.ownerId, members: [] });
      const canWrite = allowed(actor, "posts.create");
      const signedIn = actor.personId !== null;
      const trail = await trailOf(kit.db, main);
      const map = await mapAround(kit.db, v, main, trail);
      const childType: PostType | null = isLayer
        ? null
        : post.type === "subject"
          ? "problem"
          : post.type === "problem"
            ? "idea"
            : null;
      let children = childType === null ? [] : await childrenOf(kit.db, v, post.id, childType);
      const scores = await averagesOf(
        kit.db,
        children.map((p) => p.id),
      );
      if (childType === "idea") {
        children = [...children].sort(
          (a, b) => (scores.get(b.id) ?? -1) - (scores.get(a.id) ?? -1),
        );
      }
      const pages = Math.max(1, Math.min(100, Number(c.req.query("comments") ?? "1") || 1));
      const comments = await commentsOf(kit.db, post.id, pages * COMMENT_PAGE);
      const sections = await sectionsOf(kit.db, post.id);
      const allEntries = [...comments.entries, ...[...sections.values()].flat()];
      const versions = await versionsOf(kit.db, post.id);
      const tokens = await tokensOf(kit.db, post.id);
      const names = await namesFor(kit.db, [
        post.ownerId,
        ...children.map((p) => p.ownerId),
        ...allEntries.map((x) => x.personId),
        ...versions.map((x) => x.byId),
        ...people.edit,
        ...(actor.personId === null ? [] : [actor.personId]),
      ]);
      const groupIds = [
        ...(post.groupId === null ? [] : [post.groupId]),
        ...allEntries.flatMap((x) => (x.groupId === null ? [] : [x.groupId])),
      ];
      const gNames = await groupNames(kit.db, groupIds);
      const author = names.get(post.ownerId) ?? "someone";
      const summary = await summaryOf(kit.db, post.id, actor.personId);
      const counts = await scoreCounts(kit.db, post.id);
      const shares = await sharesOf(kit.db, post.id, actor.personId);
      const choices =
        actor.personId === null ? null : await trackChoices(kit.db, actor.personId, post.id);
      const flagged = await myItemFlags(kit.db, post.id, actor.personId);
      const asked = await myDeleteAsks(kit.db, post.id, actor.personId);
      const tags = await tagsOf(kit.db, post.id);
      const resources = await resourceTagsOf(kit.db, post.id);
      const pictures = await picturesOf(kit.db, post.id);
      const childName = childType === null ? "" : TYPE_NAMES[childType];
      const blocked = c.req.query("blocked");
      const note = c.req.query("note");
      // A translation shown in place of the words, for this visit only.
      const lang = c.req.query("lang") ?? "";
      const tr = lang in LANGUAGES ? await translationOf(kit.db, post.id, lang) : null;
      const shownTr = tr !== null && (tr.saved || tr.askedBy === actor.personId) ? tr : null;
      const saved = await savedLanguages(kit.db, post.id);
      const accessAsks =
        main.private && actor.personId === main.ownerId
          ? await kit.db.sql<{ person_id: string }[]>`
              select person_id from posts_access_asks where post_id = ${main.id} order by at
            `
          : [];
      const askNames = await namesFor(
        kit.db,
        accessAsks.map((a) => a.person_id),
      );
      const me = actor.personId;
      const threadBase = {
        names,
        groupNames: gNames,
        me,
        myGroups,
        canWrite,
      };
      const backHref =
        post.type === "idea" || post.type === "problem"
          ? `/posts/${post.parentId ?? ""}`
          : isLayer
            ? `/posts/${main.id}`
            : `/posts?type=${post.type}`;
      const body = (
        <article>
          {blocked === undefined ? null : <BlockedWord word={blocked} feedback="/survey" />}
          {note === undefined ? null : <p class="notice">{note}</p>}
          {map === null ? null : <ChainMap view={map} here={main.id} />}
          <div class="row top-tools">
            <a class="button button-main" href={backHref}>
              Back
            </a>
            {post.type === "subject" ? (
              <a class="button button-plain" href="#problems">
                Problems ({children.length})
              </a>
            ) : null}
            {canEdit ? (
              <LinkButton href={`/posts/${post.id}/edit`} label="Edit" kind="plain" />
            ) : main.editingOff ? (
              <span class="button button-plain disabled" title="Editing disabled by Admins">
                Edit (turned off by admins)
              </span>
            ) : null}
            <LinkButton href={`/versions/of/${post.id}`} label="History" kind="plain" />
          </div>
          <LayerPicker
            mainId={main.id}
            current={isLayer ? (post.layerKind ?? "main") : "main"}
            groups={myGroups}
            off={main.layersOff}
          />
          {isLayer ? (
            <p class="notice">
              {kindLabel(post)} of <a href={`/posts/${main.id}`}>{main.title}</a>. It has everything
              the main post has, kept separate for this group of people.
            </p>
          ) : null}
          <RatingHeading
            postId={post.id}
            summary={summary}
            counts={counts.counts}
            total={counts.total}
            signedIn={signedIn}
          />
          <p class="kind">
            {main.private ? "Private " : ""}
            {kindLabel(post)} Post
          </p>
          <h1>{shownTr === null ? post.title : shownTr.title}</h1>
          <div class="meta">
            Written by <a href={`/posts/by/${author}`}>{author}</a>. Changed {when(post.updatedAt)}.
          </div>
          {post.groupId === null || !gNames.has(post.groupId) ? null : (
            <p class="group-label">
              Posted as a group: <a href={`/groups/${post.groupId}`}>{gNames.get(post.groupId)}</a>
            </p>
          )}
          <Pictures pictures={pictures} />
          <div class="post-box" id="tokens">
            <TokenBar postId={post.id} tokens={tokens} canWrite={canWrite} />
            {shownTr === null ? null : (
              <div class="notice translated">
                <strong>Page temporarily edited for you.</strong> Translated to{" "}
                {LANGUAGES[shownTr.lang]}. The original content is unchanged.
                {shownTr.madeAt < post.updatedAt ? (
                  <span> The post was changed after this translation was made.</span>
                ) : null}
                <div class="row">
                  <a class="button button-plain" href={`/posts/${post.id}`}>
                    Restore original
                  </a>
                  {!shownTr.saved && shownTr.askedBy === me ? (
                    <form
                      method="post"
                      action={`/posts/${post.id}/translation/${shownTr.lang}/save`}
                    >
                      <Button label="Confirm and Save" />
                    </form>
                  ) : null}
                  {signedIn ? (
                    <form method="post" action={`/posts/${post.id}/translate`}>
                      <Hidden name="lang" value={shownTr.lang} />
                      <Hidden name="again" value="yes" />
                      <Button label="Retranslate" kind="plain" />
                    </form>
                  ) : null}
                </div>
              </div>
            )}
            {lang !== "" && shownTr === null ? (
              <p class="notice">
                {c.req.query("noai") === "yes"
                  ? "Translation is not switched on for this copy of Needpedia yet."
                  : `There is no saved ${LANGUAGES[lang] ?? ""} translation yet.`}
              </p>
            ) : null}
            <div class="post-body">
              {(shownTr === null ? post.body : shownTr.body) === "" ? (
                <p>No details provided</p>
              ) : (
                <Body body={shownTr === null ? post.body : shownTr.body} tokens={tokens} />
              )}
            </div>
          </div>
          <TranslatePicker postId={post.id} saved={saved} current={lang} />
          {main.curated ? (
            <p>
              <strong>Authors and Editors:</strong>{" "}
              {[main.ownerId, ...people.edit.filter((id) => id !== main.ownerId)]
                .map((id) => names.get(id) ?? "someone")
                .join(", ")}
            </p>
          ) : null}
          <p>
            <strong>Tags: </strong>
            {tags.map((t, i) => (
              <>
                {i === 0 ? "" : ", "}
                <a class="tag" href={`/posts?tag=${encodeURIComponent(t)}`}>
                  #{t}
                </a>
              </>
            ))}
          </p>
          {signedIn ? (
            <PreviousEditions
              versions={versions}
              names={names}
              flagged={flagged}
              asked={asked}
              back={`/posts/${post.id}`}
            />
          ) : null}
          {accessAsks.length === 0 ? null : (
            <section class="panel">
              <h2>People asking to see this post</h2>
              {accessAsks.map((a) => (
                <form class="row" method="post" action={`/posts/${main.id}/let-in`}>
                  <Hidden name="person" value={a.person_id} />
                  <span>{askNames.get(a.person_id) ?? "someone"}</span>
                  <Button label="Let them see it" kind="plain" />
                </form>
              ))}
            </section>
          )}
          <div class="row actions">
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
            {canDelete ? (
              <form method="post" action={`/posts/${post.id}/delete`}>
                <Button label="Delete" kind="danger" />
              </form>
            ) : null}
          </div>
          {canLock || canSwitchOff ? (
            <section class="panel admin-switches">
              <h2>Admin switches</h2>
              <div class="row">
                {canLock ? (
                  <form method="post" action={`/posts/${main.id}/switch`}>
                    <Hidden name="what" value="editing" />
                    <Hidden name="to" value={main.editingOff ? "no" : "yes"} />
                    <Button
                      label={main.editingOff ? "Turn editing back on" : "Turn editing off"}
                      kind="plain"
                    />
                  </form>
                ) : null}
                {canLock ? (
                  <form method="post" action={`/posts/${main.id}/switch`}>
                    <Hidden name="what" value="layers" />
                    <Hidden name="to" value={main.layersOff ? "no" : "yes"} />
                    <Button
                      label={
                        main.layersOff ? "Turn adding layers back on" : "Turn adding layers off"
                      }
                      kind="plain"
                    />
                  </form>
                ) : null}
                {canSwitchOff ? (
                  <form method="post" action={`/posts/${main.id}/switch`}>
                    <Hidden name="what" value="off" />
                    <Hidden name="to" value="yes" />
                    <Button label="Turn this whole page off" kind="danger" />
                  </form>
                ) : null}
              </div>
            </section>
          ) : null}
          {childType === null ? null : (
            <section class="panel" id="problems">
              <h2>{childName}s</h2>
              <PostList posts={children} names={names} scores={scores} />
              {canWrite ? (
                <LinkButton
                  href={`/posts/new?type=${childType}&parent=${post.id}`}
                  label={childType === "idea" ? "Create Idea Post" : "Create Problem Post"}
                />
              ) : null}
            </section>
          )}
          <SectionPanel
            {...threadBase}
            postId={post.id}
            kind="objective"
            entries={sections.get("objective") ?? []}
          />
          <details class="fold" id="resources" open={resources.length > 0}>
            <summary>
              <h2>Resources:</h2>
            </summary>
            <p>
              Resource Tags:{" "}
              {resources.map((t, i) => (
                <>
                  {i === 0 ? "" : ", "}
                  <a class="tag" href={`/posts?resource=${encodeURIComponent(t)}`}>
                    #{t}
                  </a>
                </>
              ))}
            </p>
            {canWrite ? (
              <details>
                <summary>Edit</summary>
                <form method="post" action={`/posts/${post.id}/resources`}>
                  <Field
                    label="Edit Resource Tags (separated by commas)"
                    name="resources"
                    value={resources.join(", ")}
                  />
                  <Button label="Update" />
                </form>
              </details>
            ) : null}
          </details>
          {KINDS.filter((k) => k !== "objective").map((k) => (
            <SectionPanel
              {...threadBase}
              postId={post.id}
              kind={k}
              entries={sections.get(k) ?? []}
            />
          ))}
          <details class="fold" id="comments" open={comments.total > 0}>
            <summary>
              <h2>Comments: ({comments.total})</h2>
            </summary>
            <Thread
              {...threadBase}
              entries={comments.entries}
              placeholder="Add a comment"
              flagged={flagged}
              urls={{
                add: `/posts/${post.id}/comment`,
                edit: (id) => `/posts/${post.id}/comment/${id}/edit`,
                remove: (id) => `/posts/${post.id}/comment/${id}/delete`,
                flag: (id) => `/reactions/${post.id}/item/comment/${id}`,
              }}
            />
            {comments.total > pages * COMMENT_PAGE ? (
              <p>
                <a
                  class="button button-plain"
                  href={`/posts/${post.id}?comments=${pages + 1}#comments`}
                >
                  Load more
                </a>
              </p>
            ) : null}
          </details>
        </article>
      );
      return screen(c, kit, post.title, body);
    });

    router.post("/:id/ask-access", async (c) => {
      const actor = await actorOf(kit.db, c);
      const post = await postById(kit.db, c.req.param("id"));
      if (post === null) return c.notFound();
      if (actor.personId === null) return c.redirect("/accounts/sign-in", 303);
      const added = await kit.db.sql`
        insert into posts_access_asks (post_id, person_id) values (${post.id}, ${actor.personId})
        on conflict do nothing returning post_id
      `;
      if (added.length > 0) {
        await kit.events.emit("posts.access-asked", by(actor), makeRef(post.home, post.id), {
          title: post.title,
        });
      }
      return c.redirect(`/posts/${post.id}`, 303);
    });

    router.post("/:id/let-in", async (c) => {
      const actor = await actorOf(kit.db, c);
      const post = await postById(kit.db, c.req.param("id"));
      if (post === null) return c.notFound();
      if (!allowed(actor, "posts.choose-people", { ownerId: post.ownerId, members: [] }))
        return c.redirect(`/posts/${post.id}`, 303);
      const form = await c.req.parseBody();
      const person = text(form, "person");
      if (isId(person)) {
        await kit.db.sql`
          insert into posts_people (post_id, person_id, role) values (${post.id}, ${person}, 'see')
          on conflict do nothing
        `;
        await kit.db.sql`
          delete from posts_access_asks where post_id = ${post.id} and person_id = ${person}
        `;
      }
      return c.redirect(`/posts/${post.id}`, 303);
    });

    router.post("/:id/switch", async (c) => {
      const actor = await actorOf(kit.db, c);
      const post = await postById(kit.db, c.req.param("id"));
      if (post === null) return c.notFound();
      const form = await c.req.parseBody();
      const what = text(form, "what");
      const to = text(form, "to") === "yes";
      if (what === "off" && allowed(actor, "posts.switch-off")) {
        await kit.db.sql`update posts_posts set switched_off = ${to} where id = ${post.id}`;
      } else if (what === "editing" && allowed(actor, "posts.lock")) {
        await kit.db.sql`update posts_posts set editing_off = ${to} where id = ${post.id}`;
      } else if (what === "layers" && allowed(actor, "posts.lock")) {
        await kit.db.sql`update posts_posts set layers_off = ${to} where id = ${post.id}`;
      } else {
        return c.redirect(`/posts/${post.id}`, 303);
      }
      await kit.events.emit("posts.switched", by(actor), makeRef(post.home, post.id), {
        title: post.title,
        what,
        to,
      });
      return c.redirect(`/posts/${post.id}`, 303);
    });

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
          return c.redirect(blockedAt(post.id, checked.word, "resources"), 303);
      }
      await kit.db.sql`delete from posts_resource_tags where post_id = ${post.id}`;
      for (const t of resourceTagsIn(raw)) {
        await kit.db.sql`
          insert into posts_resource_tags (post_id, tag) values (${post.id}, ${t}) on conflict do nothing
        `;
      }
      return c.redirect(`/posts/${post.id}#resources`, 303);
    });

    router.post("/:id/translate", async (c) => {
      const actor = await actorOf(kit.db, c);
      const post = await openPost(kit.db, actor, c.req.param("id"), false);
      if (post === null) return c.notFound();
      const form = await c.req.parseBody();
      const lang = text(form, "lang");
      if (!(lang in LANGUAGES)) return c.redirect(`/posts/${post.id}`, 303);
      const shown = `/posts/${post.id}?lang=${lang}`;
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
      return c.redirect(`/posts/${post.id}?lang=${lang}`, 303);
    });

    // Opens a post's layer of one kind, starting it as a copy of the main post if needed.
    router.get("/:id/layer", async (c) => {
      const actor = await actorOf(kit.db, c);
      let main = await openPost(kit.db, actor, c.req.param("id"), false);
      if (main !== null && main.type === "layer")
        main = await openPost(kit.db, actor, main.parentId ?? "", false);
      if (main === null) return c.notFound();
      const kind = c.req.query("kind") ?? "main";
      if (kind === "main" || !isLayerKind(kind)) return c.redirect(`/posts/${main.id}`, 303);
      const rows = await kit.db.sql<Row[]>`
        select * from posts_posts
        where parent_id = ${main.id} and post_type = 'layer' and layer_kind = ${kind}
          and deleted_at is null
        order by created_at limit 1
      `;
      const found = rows[0];
      if (found !== undefined) return c.redirect(`/posts/${found.id}`, 303);
      if (!allowed(actor, "posts.create") || actor.personId === null)
        return c.redirect("/accounts/sign-in", 303);
      if (main.layersOff || main.switchedOff)
        return c.redirect(
          `/posts/${main.id}?note=${encodeURIComponent("Adding layers to this post was turned off by the admins.")}`,
          303,
        );
      if (kind.startsWith("group-")) {
        const mine = await groupsOf(kit.db, actor.personId);
        if (!mine.some((g) => `group-${g.id}` === kind))
          return c.redirect(`/posts/${main.id}`, 303);
      }
      const id = newId();
      const ref = makeRef(kit.home, id);
      await kit.db.sql`
        insert into posts_posts (id, home, owner_id, post_type, parent_id, layer_kind, title, body)
        values (${id}, ${ref.home}, ${actor.personId}, 'layer', ${main.id}, ${kind},
          ${main.title}, ${main.body})
      `;
      await saveTags(kit.db, id, main.title, main.body);
      await saveVersion(kit.db, id, main.title, main.body, actor.personId);
      await kit.events.emit("posts.created", by(actor), ref, { title: main.title, type: "layer" });
      await kit.events.emit("posts.layer-added", by(actor), makeRef(main.home, main.id), {
        title: main.title,
        link: `/posts/${id}`,
      });
      return c.redirect(`/posts/${id}`, 303);
    });

    // What the edit page needs: the post, whether this person may edit, and the form values.
    const editing = async (actor: Actor, id: string) => {
      const post = await openPost(kit.db, actor, id, true);
      if (post === null) return null;
      const main = post.type === "layer" ? await postById(kit.db, post.parentId ?? "") : post;
      if (main === null) return null;
      const people = await peopleOf(kit.db, main.id);
      const ok = editRight(actor, main, people.edit);
      const owner = allowed(actor, "posts.choose-people", { ownerId: post.ownerId, members: [] });
      const values: FormValues = {
        title: post.title,
        body: post.body,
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
      const pictures = await picturesOf(kit.db, e.post.id);
      const page = (
        <>
          <PostForm
            action={`/posts/${e.post.id}/edit`}
            heading="Edit post"
            values={values}
            type={e.post.type}
            owner={e.owner}
            problem={problem}
            blocked={blocked}
          />
          {pictures.length === 0 ? null : (
            <section class="panel">
              <h2>Pictures on this post</h2>
              <div class="pictures">
                {pictures.map((p, i) => (
                  <div class="picture-edit">
                    <img src={`/posts/picture/${p.id}`} alt={`Picture ${i + 1}`} loading="lazy" />
                    <form method="post" action={`/posts/${e.post.id}/picture/${p.id}/delete`}>
                      <Button label="Remove Image" kind="danger" />
                    </form>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      );
      return screen(c, kit, "Edit post", page);
    };

    router.get("/:id/edit", async (c) => {
      const actor = await actorOf(kit.db, c);
      const e = await editing(actor, c.req.param("id"));
      if (e === null) return c.notFound();
      if (!e.ok)
        return c.redirect(
          actor.personId === null ? "/accounts/sign-in" : `/posts/${e.post.id}`,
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
      await saveTags(kit.db, post.id, title, body);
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
        body: text(form, "body"),
        isPrivate: text(form, "private") === "yes",
        isCurated: text(form, "curated") === "yes",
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
      if (checked.title !== e.post.title || checked.body !== e.post.body)
        await change(actor, e.post, checked.title, checked.body, "posts.edited");
      let unknown: string[] = [];
      if (e.post.type === "subject" && e.owner) unknown = await keepPeople(e.post, form);
      const pictureProblem = e.post.type === "layer" ? null : await keepPictures(e.post.id, form);
      const notes = [
        ...(unknown.length === 0 ? [] : [`Nobody goes by: ${unknown.join(", ")}.`]),
        ...(pictureProblem === null ? [] : [pictureProblem]),
      ];
      const note = notes.length === 0 ? "" : `?note=${encodeURIComponent(notes.join(" "))}`;
      return c.redirect(`/posts/${e.post.id}${note}`, 303);
    });

    router.post("/:id/picture/:pictureId/delete", async (c) => {
      const actor = await actorOf(kit.db, c);
      const e = await editing(actor, c.req.param("id"));
      if (e === null) return c.notFound();
      if (!e.ok) return c.redirect(`/posts/${e.post.id}`, 303);
      const rows = await kit.db.sql<{ file_key: string }[]>`
        delete from posts_pictures where id = ${c.req.param("pictureId")} and post_id = ${e.post.id}
        returning file_key
      `;
      const key = rows[0]?.file_key;
      if (key !== undefined) await kit.files.remove(key);
      return c.redirect(`/posts/${e.post.id}/edit`, 303);
    });

    router.post("/:id/restore/:versionId", async (c) => {
      const actor = await actorOf(kit.db, c);
      const e = await editing(actor, c.req.param("id"));
      const version = await versionById(kit.db, c.req.param("versionId"));
      if (e === null || version === null || version.postId !== e.post.id) return c.notFound();
      if (!allowed(actor, "versions.restore") || actor.personId === null || !e.ok)
        return c.redirect("/accounts/sign-in", 303);
      await change(actor, e.post, version.title, version.body, "posts.restored", version.id);
      return c.redirect(`/posts/${e.post.id}`, 303);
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
          return c.redirect(blockedAt(post.id, checked.word, "comments"), 303);
        return c.redirect(`/posts/${post.id}#comments`, 303);
      }
      const parentRaw = text(form, "parent");
      let parentId: string | null = null;
      if (isId(parentRaw)) {
        const found = await kit.db.sql<{ id: string }[]>`
          select id from posts_comments where id = ${parentRaw} and post_id = ${post.id}
        `;
        parentId = found[0]?.id ?? null;
      }
      const groupId = await speakingFor(kit.db, actor.personId, text(form, "as"));
      await kit.db.sql`
        insert into posts_comments (id, post_id, person_id, body, parent_id, group_id)
        values (${newId()}, ${post.id}, ${actor.personId}, ${checked.text}, ${parentId}, ${groupId})
      `;
      await kit.events.emit("posts.commented", by(actor), makeRef(post.home, post.id), {
        title: post.title,
      });
      return c.redirect(`/posts/${post.id}#comments`, 303);
    });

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
      if (row === null) return c.redirect(`/posts/${post.id}#comments`, 303);
      const form = await c.req.parseBody();
      const checked = await kit.doorIn.takeIn(text(form, "body"), "site");
      if (!checked.ok) {
        if (checked.why === "banned-word")
          return c.redirect(blockedAt(post.id, checked.word, "comments"), 303);
        return c.redirect(`/posts/${post.id}#comments`, 303);
      }
      await kit.db.sql`
        update posts_comments set body = ${checked.text}, edited_at = now() where id = ${row.id}
      `;
      return c.redirect(`/posts/${post.id}#comments`, 303);
    });

    router.post("/:id/comment/:commentId/delete", async (c) => {
      const actor = await actorOf(kit.db, c);
      const post = await openPost(kit.db, actor, c.req.param("id"), true);
      if (post === null) return c.notFound();
      const row = await ownComment(actor, post.id, c.req.param("commentId"));
      if (row !== null)
        await kit.db.sql`update posts_comments set deleted_at = now() where id = ${row.id}`;
      return c.redirect(`/posts/${post.id}#comments`, 303);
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
