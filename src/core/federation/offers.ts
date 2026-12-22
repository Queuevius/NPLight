// Federation: makes each Needpedia person an account other fediverse servers (Mastodon and
// friends, and other Needpedia copies) can find: WebFinger lookup, the ActivityPub actor with
// its signing keys, NodeInfo saying this server is Needpedia, and the shared sheet at /ns.
// Every public post goes out: each person's outbox lists theirs, new, changed and gone posts
// are sent to their followers, and one group account named after this copy's address shares
// every public post here, so another instance can follow the whole site at once.
// Likes, boosts and replies other servers send about posts here are kept or passed on: likes
// and boosts counted here, replies told to the rooms as news (fediverse.replied and friends),
// so the posts room shows them as comments. People here can like (with a vyybe's emoji) and
// reply to posts kept for their Fediverse feed, and a deleted account is said goodbye to.
// Which servers this copy talks to is the server captains' choice (LNP54): every message in or
// out first asks the rules handed in as SERVERS (the network room), and copies of Needpedia send
// each other signed notes about linking and parting (tellServer, fediverse.server-said).
// Built on @fedify/fedify. Keys live in core_federation_keys and never leave; the library's
// own cache lives in core_federation_kv. Anything this piece doesn't answer goes on unchanged.
import { createHash } from "node:crypto";
import {
  createFederation,
  exportJwk,
  generateCryptoKeyPair,
  getNodeInfo,
  importJwk,
  type Context,
  type SenderKeyPair,
} from "@fedify/fedify";
import {
  Accept,
  Announce,
  Article,
  Create,
  Delete,
  Document,
  EmojiReact,
  Follow,
  Group,
  Image,
  Like,
  Note,
  Offer,
  Page,
  Undo,
  Update,
  isActor,
  Person as Actor,
} from "@fedify/fedify/vocab";
import { PostgresKvStore } from "@fedify/postgres";
import type { MiddlewareHandler } from "hono";
import type { Database } from "../db/offers.ts";
import type { Events } from "../events/offers.ts";
import { newId } from "../ids/offers.ts";
import { cleanHtml } from "../post-text/offers.ts";
import { SHEET_PATH, SHEET_VERSION, sheet } from "./sheet.ts";

export {
  NP_NS,
  SHEET_PATH,
  SHEET_VERSION,
  POST_TYPES,
  SLOTS,
  BLANK_SLOTS,
  sheet,
} from "./sheet.ts";

export const SOFTWARE = "needpedia";
export const SOFTWARE_VERSION = "0.1.0";
// Account names other servers can use: small letters, digits and _, 1 to 30 long.
export const NAME = /^[a-z0-9_]{1,30}$/;

export type Person = { name: string; displayName: string };
export type FindPerson = (name: string) => Person | null | Promise<Person | null>;
// A group account: one fediverse account standing for a whole site that cannot federate by
// itself (as Bridgy Fed does for web sites), sharing that site's public posts the way Lemmy
// groups share forum threads: each post a Page with its title. The old Needpedia
// (o.needpedia.org) is the first, at @o.needpedia.org@ this copy's address.
export type GroupInfo = { name: string; summary: string; url: string };
// One post a group shares. ID is its address here; URL is the original on its own site.
export type GroupItem = {
  id: string;
  title: string;
  html: string;
  url: string;
  author: string;
  published: Date;
  updated: Date;
};
export type Groups = {
  find(identifier: string): GroupInfo | null | Promise<GroupInfo | null>;
  // The group's newest posts, newest first.
  items(identifier: string, limit: number): Promise<GroupItem[]>;
};
// How many of a group's newest posts its outbox shows.
export const GROUP_OUTBOX = 50;
// One public post as the fediverse gets it: a Page with its title (wiki posts) or a Note (Wall,
// Have and Want posts), with its #tags.
// Its pictures go along as attachments: each one's address and file type.
export type PostItem = GroupItem & {
  kind: "Page" | "Note";
  tags: string[];
  pictures?: { url: string; type: string }[];
};
// The public posts made here, read from the posts room.
export type Posts = {
  // The newest public posts of the person with this account name, newest first; null for
  // everyone's (the site's group account).
  newest(name: string | null, limit: number): Promise<PostItem[]>;
  // One public post by its number, with the account that shares it: its writer here, or the
  // group account of the instance it comes from.
  one(number: string): Promise<{ by: string; group: boolean; item: PostItem } | null>;
};
// Whether this copy talks to a server: yes; no (another Needpedia copy that isn't linked, or
// social media while that is off); or cut (a captain cut it off, so its posts are hidden too).
// NEEDPEDIA asks whether that server is a Needpedia copy; it is only asked when that matters.
export type Verdict = "yes" | "no" | "cut";
export type ServerRules = {
  verdict(host: string, needpedia: () => Promise<boolean>): Promise<Verdict>;
};
// How long a server may take to say what program it runs, and how many days that is remembered.
export const ASK_WAIT = 5000;
export const SOFTWARE_DAYS = 7;
// The most letters one note between copies may have.
export const NOTE_LETTERS = 200000;
export type FediverseOptions = {
  origin: string;
  findPerson: FindPerson;
  groups?: Groups;
  posts?: Posts;
  // Where replies from other servers are told to the rooms.
  events?: Events;
  // Which servers to talk to; without it, all of them.
  servers?: ServerRules;
  allowPrivateAddress?: boolean;
};
// How long sending to one server may take before it is given up on.
export const SEND_WAIT = 20000;
// A post's address here: /posts/ then its number.
export const POST_PATH = /^\/posts\/([a-z]{0,4}[0-9]{1,15})$/;
// One person someone here follows on another server, newest first.
export type Followed = { actorUrl: string; status: "accepted" | "pending" };
// What asking to follow came to: the address asked for, or what went wrong, in the old
// site's words.
export type FollowResult = { ok: true; account: string } | { ok: false; problem: string };
// One post kept from someone followed on another server, as the Fediverse feed shows it.
export type FeedPost = {
  // Its short ID here (for vyybes and replies), and its address on its own server.
  id: string;
  objectId: string;
  url: string;
  author: string;
  content: string;
  hashtags: string[];
  published: Date;
};
// How many posts the Fediverse feed shows on a page, as on the old site.
export const FEED_PAGE = 10;
// How many of a person's newest posts are read once, when following them is said yes to.
export const FIRST_READ = 20;
export type Fediverse = {
  middleware: MiddlewareHandler;
  actorUrl(name: string): string;
  handle(name: string): string;
  // Sends a follow request from the person named NAME to ACCOUNT (user@domain).
  follow(name: string, account: string): Promise<FollowResult>;
  // The ten newest people NAME follows on other servers.
  following(name: string): Promise<Followed[]>;
  // One page of posts from the people NAME follows, newest first, as the old Fediverse feed:
  // a search keeps posts with any #tag or word in it, or by an @name.
  feed(name: string, search: string, page: number): Promise<{ posts: FeedPost[]; total: number }>;
  // Sends a group's new or changed post to everyone following the group. Gives how many
  // servers it went to (0 when nobody follows it or the sending failed).
  share(identifier: string, item: GroupItem, isNew?: boolean): Promise<number>;
  // Sends a person's new or changed public post to everyone following them; a new one is also
  // shared by the site's group account, a change also reaches its followers.
  publish(name: string, item: PostItem, isNew: boolean): Promise<number>;
  // Tells the same servers a post is gone (deleted, made private or switched off).
  retract(name: string, id: string): Promise<number>;
  // The site's group account name: this copy's address without its port (needpedia.org).
  site: string;
  // Likes and boosts other servers sent for these posts here, by each post's address.
  reactionsOn(ids: string[]): Promise<Map<string, Reactions>>;
  // A post kept for the Fediverse feed, by its short ID: its address there, and its page.
  farPost(shortId: string): Promise<{ objectId: string; url: string } | null>;
  // Tells a kept post's writer that NAME likes it, with EMOJI (Mastodon shows a star, Misskey
  // and friends the emoji); a new emoji takes the last like back first, null just takes it back.
  react(name: string, objectId: string, emoji: string | null): Promise<boolean>;
  // Sends NAME's reply (post text) to a kept post's writer.
  reply(name: string, objectId: string, html: string): Promise<boolean>;
  // Tells every server following NAME that the account is gone, then forgets its keys and
  // follows. Gives how many servers took it.
  farewell(name: string): Promise<number>;
  // Sends a note to another Needpedia copy (HOST: its address without the start), signed by this
  // site's group account. That copy's rooms hear it as fediverse.server-said, with the sender's
  // address proven by the signature. True when that copy took it.
  tellServer(host: string, note: Record<string, unknown>): Promise<boolean>;
  // Whether a server says it is a Needpedia copy; null when it doesn't answer.
  isNeedpedia(host: string): Promise<boolean | null>;
  // This site's group account follows another copy's, so its public posts are kept here. Says
  // how that follow stands: accepted, or pending (asked again when it was already pending).
  followSite(host: string): Promise<"accepted" | "pending">;
  // Every other server this copy has met: who follows whom, and how many of its posts are kept.
  met(): Promise<MetServer[]>;
};

export type MetServer = {
  host: string;
  needpedia: boolean;
  followers: number;
  follows: number;
  posts: number;
};

// What other servers gave one post: likes (with how many of each emoji, for sites that send
// one) and boosts.
export type Reactions = { likes: number; boosts: number; emoji: Record<string, number> };

// Most pictures kept from one post from another server.
export const MOST_PICTURES = 4;

// A short ID made from an address, always the same for the same one: the first 26 letters of
// its MD5, as the database makes it for kept posts (core_federation_posts.short_id).
export function shortId(text: string): string {
  return createHash("md5").update(text).digest("hex").slice(0, 26);
}

// What a reply from another server tells the rooms (fediverse.replied): the reply's address,
// the number of the post here it belongs to, the reply it answers (null for the post itself),
// who wrote it (their account address, @name@server and shown name), its words as post text,
// and its page there.
export type ReplyNews = {
  object: string;
  post: string;
  parent: string | null;
  actor: string;
  handle: string;
  name: string;
  html: string;
  url: string;
};

// What a promise gives, or null when it fails or takes longer than MS.
async function inTime<T>(work: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((yes) => {
    timer = setTimeout(() => yes(null), ms);
  });
  try {
    return await Promise.race([work, late]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// Words made safe to put inside a web page.
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
}

// The last part of an address: the name in an account address such as .../users/bob.
export function nameInUrl(url: string): string {
  const parts = url.replace(/\/+$/, "").split("/");
  return parts[parts.length - 1] || "unknown";
}

// The #tags in a post's words, each once, as the old site found them.
export function tagsIn(html: string): string[] {
  return [...new Set([...html.matchAll(/#(\w+)/g)].map((m) => m[1] ?? ""))].filter((t) => t);
}

// Keeps the posts that match a search the way the old Fediverse feed did.
export function matches(post: FeedPost, search: string): boolean {
  const q = search.trim();
  if (q === "") return true;
  const content = post.content.toLowerCase();
  const terms = q.toLowerCase().split(/\s+/);
  const tag = terms.some((t) => t.startsWith("#") && content.includes(t));
  const word = terms.some((t) => !t.startsWith("#") && content.includes(t));
  const who = q.startsWith("@") && post.author.toLowerCase().includes(q.slice(1).toLowerCase());
  return tag || word || who;
}

type KeyRow = {
  rsa_private: JsonWebKey;
  rsa_public: JsonWebKey;
  ed_private: JsonWebKey;
  ed_public: JsonWebKey;
};

export function createFediverse(db: Database, options: FediverseOptions): Fediverse {
  const origin = options.origin.replace(/\/$/, "");
  const host = new URL(origin).host;
  // The site's own group account, when this copy shares its posts.
  const site = new URL(origin).hostname;
  const siteGroup = (): GroupInfo => ({
    name: `Needpedia (${site})`,
    summary: `Every public post on ${site}. Follow this account to see them all.`,
    url: origin,
  });
  const federation = createFederation<void>({
    kv: new PostgresKvStore(db.sql, { tableName: "core_federation_kv" }),
    origin,
    allowPrivateAddress: options.allowPrivateAddress ?? false,
  });

  // A known person, or null for a bad name or nobody.
  const known = async (name: string): Promise<Person | null> => {
    if (!NAME.test(name)) return null;
    const person = await options.findPerson(name);
    return person !== null && person.name === name ? person : null;
  };

  // A known group, or null.
  const group = async (identifier: string): Promise<GroupInfo | null> => {
    if (identifier === site && options.posts !== undefined) return siteGroup();
    return options.groups === undefined ? null : await options.groups.find(identifier);
  };
  // A person or a group here, by the name in their address.
  const here = async (name: string): Promise<boolean> =>
    (await known(name)) !== null || (await group(name)) !== null;

  // Whether a server is a Needpedia copy, from its NodeInfo; remembered for a week. Null when it
  // doesn't answer. The answer only decides which rule fits it, never who a message is from.
  const startOf = (h: string): string =>
    (options.allowPrivateAddress === true && /^localhost(:\d+)?$/.test(h) ? "http" : "https") +
    "://" +
    h;
  // The library reads it and refuses private addresses; a test copy's are on this computer, so
  // there it is asked plainly.
  const softwareAt = async (start: string): Promise<string> => {
    if (!start.startsWith("http:"))
      return String((await getNodeInfo(start, { parse: "best-effort" }))?.software.name ?? "");
    const res = await fetch(`${start}/nodeinfo/2.1`);
    const info = (await res.json()) as { software?: { name?: string } };
    return info.software?.name ?? "";
  };
  const isNeedpedia = async (h: string): Promise<boolean | null> => {
    const kept = (
      await db.sql<{ software: string }[]>`
        select software from core_federation_servers
        where host = ${h} and seen_at > now() - make_interval(days => ${SOFTWARE_DAYS})`
    )[0];
    if (kept !== undefined) return kept.software === SOFTWARE;
    const said = await inTime(softwareAt(startOf(h)), ASK_WAIT);
    if (said === null || said === "") return null;
    const software = said.toLowerCase().slice(0, 100);
    await db.sql`
      insert into core_federation_servers (host, software) values (${h}, ${software})
      on conflict (host) do update set software = excluded.software, seen_at = now()`;
    return software === SOFTWARE;
  };
  const hostOf = (address: string): string => {
    try {
      return new URL(address).host;
    } catch {
      return "";
    }
  };
  const verdict = async (h: string): Promise<Verdict> => {
    if (options.servers === undefined || h === host) return "yes";
    if (h === "") return "no";
    return options.servers.verdict(h, async () => (await isNeedpedia(h)) === true);
  };
  // True when this copy talks to the server the account at ADDRESS is on.
  const talksTo = async (address: string): Promise<boolean> =>
    (await verdict(hostOf(address))) === "yes";
  // The servers of these addresses this copy talks to, each asked about once.
  const openHosts = async (addresses: string[]): Promise<Set<string>> => {
    const hosts = [...new Set(addresses.map(hostOf))];
    const said = await Promise.all(hosts.map(verdict));
    return new Set(hosts.filter((_h, i) => said[i] === "yes"));
  };

  // A post as the fediverse gets it, as plain JSON: a Page with its title or a Note. A post a
  // group shares says who wrote it, and names the group as where it lives.
  const PUBLIC = "https://www.w3.org/ns/activitystreams#Public";
  const CONTEXT = ["https://www.w3.org/ns/activitystreams", { Hashtag: "as:Hashtag" }];
  const objectJson = (by: string, item: PostItem, isGroup: boolean): Record<string, unknown> => {
    const actor = `${origin}/users/${by}`;
    const said = isGroup ? `<p>By ${escapeHtml(item.author)}</p>` : "";
    const head =
      item.kind === "Note" && item.title !== "" ? `<p><b>${escapeHtml(item.title)}</b></p>` : "";
    return {
      id: item.id,
      type: item.kind,
      ...(item.kind === "Page" ? { name: item.title } : {}),
      content: said + head + item.html,
      url: item.url,
      attributedTo: actor,
      ...(isGroup ? { audience: actor } : {}),
      to: [PUBLIC],
      published: item.published.toISOString(),
      updated: item.updated.toISOString(),
      tag: item.tags.map((t) => ({
        type: "Hashtag",
        name: `#${t}`,
        href: `${origin}/posts?tag=${encodeURIComponent(t)}`,
      })),
      ...((item.pictures ?? []).length === 0
        ? {}
        : {
            attachment: (item.pictures ?? []).map((pic) => ({
              type: "Document",
              mediaType: pic.type,
              url: pic.url,
              name: "",
            })),
          }),
    };
  };
  const loaders = (ctx: Context<void>) => ({
    documentLoader: ctx.documentLoader,
    contextLoader: ctx.contextLoader,
  });
  type Loaders = ReturnType<typeof loaders>;
  // Reads other servers signed as NAME (or the site group), as servers that only show their
  // accounts to known servers want (mastodon.social and others). Unsigned when that fails.
  const signedAs = async (ctx: Context<void>, name: string | null) => {
    const who = name ?? (options.posts === undefined ? null : site);
    if (who !== null) {
      try {
        return {
          documentLoader: await ctx.getDocumentLoader({ identifier: who }),
          contextLoader: ctx.contextLoader,
        };
      } catch (e) {
        console.log(`Fediverse: no signed reading as ${who}: ${String(e)}`);
      }
    }
    return loaders(ctx);
  };
  // The account here that follows the account at URL, for signing what is read from it.
  const followerHere = async (url: string): Promise<string | null> =>
    (
      await db.sql<{ name: string }[]>`
        select name from core_federation_follows where actor_url = ${url} and status = 'accepted' limit 1`
    )[0]?.name ?? null;
  // A Create (new) or Update (changed) of a post, by the account BY.
  const activityOf = async (
    ctx: Context<void>,
    by: string,
    item: PostItem,
    isGroup: boolean,
    isNew: boolean,
  ): Promise<Create | Update> => {
    const kind = isNew ? "create" : "update";
    const json = {
      "@context": CONTEXT,
      id: `${item.id}#${kind}-${item.updated.getTime()}`,
      type: isNew ? "Create" : "Update",
      actor: `${origin}/users/${by}`,
      to: [PUBLIC],
      object: objectJson(by, item, isGroup),
    };
    return isNew
      ? await Create.fromJsonLd(json, loaders(ctx))
      : await Update.fromJsonLd(json, loaders(ctx));
  };
  // The site's group account passing a person's post on to its followers, as Lemmy groups do.
  const announceOf = async (ctx: Context<void>, item: PostItem): Promise<Announce> =>
    await Announce.fromJsonLd(
      {
        "@context": CONTEXT,
        id: `${item.id}#announce-${item.updated.getTime()}`,
        type: "Announce",
        actor: `${origin}/users/${site}`,
        to: [PUBLIC],
        object: item.id,
        published: item.updated.toISOString(),
      },
      loaders(ctx),
    );
  // A group's post as the fediverse gets it: a Create of a Page with its title.
  const createOf = async (
    ctx: Context<void>,
    identifier: string,
    item: GroupItem,
  ): Promise<Create> =>
    (await activityOf(ctx, identifier, { ...item, kind: "Page", tags: [] }, true, true)) as Create;

  // The person's two key pairs: RSA for older servers, and the newer kind for proofs.
  // Made on first need; if two requests race, the first saved pair wins for both.
  const keyPairs = async (name: string): Promise<CryptoKeyPair[]> => {
    let rows = await db.sql<KeyRow[]>`
      select rsa_private, rsa_public, ed_private, ed_public from core_federation_keys where name = ${name}`;
    if (rows.length === 0) {
      const rsa = await generateCryptoKeyPair("RSASSA-PKCS1-v1_5");
      const ed = await generateCryptoKeyPair("Ed25519");
      await db.sql`
        insert into core_federation_keys (name, rsa_private, rsa_public, ed_private, ed_public)
        values (${name}, ${db.sql.json((await exportJwk(rsa.privateKey)) as never)},
          ${db.sql.json((await exportJwk(rsa.publicKey)) as never)},
          ${db.sql.json((await exportJwk(ed.privateKey)) as never)},
          ${db.sql.json((await exportJwk(ed.publicKey)) as never)})
        on conflict (name) do nothing`;
      rows = await db.sql<KeyRow[]>`
        select rsa_private, rsa_public, ed_private, ed_public from core_federation_keys where name = ${name}`;
    }
    const row = rows[0];
    if (row === undefined) return [];
    return [
      {
        privateKey: await importJwk(row.rsa_private, "private"),
        publicKey: await importJwk(row.rsa_public, "public"),
      },
      {
        privateKey: await importJwk(row.ed_private, "private"),
        publicKey: await importJwk(row.ed_public, "public"),
      },
    ];
  };

  // Reading without signing, for the pictures a post brings along (they come inside it).
  const ctxLoaders = () => loaders(federation.createContext(new URL(origin), undefined));
  // The pictures a post brings along (at most four), as picture tags after its words.
  const picturesOf = async (note: Note | Page | Article, how: Loaders): Promise<string> => {
    let out = "";
    let n = 0;
    try {
      for await (const a of note.getAttachments(how)) {
        if (n >= MOST_PICTURES) break;
        if (!(a instanceof Document || a instanceof Image)) continue;
        if (!(a.mediaType ?? "image/").startsWith("image/")) continue;
        const link = a.url;
        const src = link instanceof URL ? link.href : (link?.href?.href ?? "");
        if (!/^https:[/][/]/.test(src) && !src.startsWith("http:")) continue;
        const alt = escapeHtml(String(a.name ?? "").slice(0, 200));
        out += `<p><img src="${escapeHtml(src)}" alt="${alt}"></p>`;
        n++;
      }
    } catch (e) {
      console.log(`Fediverse: could not read a post's pictures: ${String(e)}`);
    }
    return out;
  };
  // A post others write: a Note, or a Page or Article with its title (Needpedia wiki posts,
  // Lemmy threads).
  type Writing = Note | Page | Article;
  const isWriting = (o: unknown): o is Writing =>
    o instanceof Note || o instanceof Page || o instanceof Article;
  // Keeps one post written by the account at WRITER, kept under FOLLOWED: the account someone
  // here follows (the writer, or a group account sharing the writer's post).
  const keepNote = async (note: Writing, writer: string, followed = writer): Promise<void> => {
    if (note.id === null) return;
    if (note.attributionId !== null && note.attributionId.href !== writer) return;
    const title = note instanceof Note ? "" : String(note.name ?? "").trim();
    const head = title === "" ? "" : `<p><b>${escapeHtml(title.slice(0, 300))}</b></p>`;
    const words = String(note.content ?? "");
    const content = cleanHtml(head + words + (await picturesOf(note, ctxLoaders()))).slice(
      0,
      20000,
    );
    const link = note.url;
    const url = link instanceof URL ? link.href : (link?.href?.href ?? note.id.href);
    const when = note.published ?? note.updated;
    const published = when === null ? new Date() : new Date(when.epochMilliseconds);
    const by = note.attributionId?.href ?? writer;
    // A post that came both from its writer and through a group account is kept under the group,
    // with its writer beside it, so followers of either one see it (LNP54).
    const rows = await db.sql`
      update core_federation_posts set content = ${content}, url = ${url},
        hashtags = ${tagsIn(content)},
        actor_url = case when ${followed !== writer} then ${followed} else actor_url end
      where object_id = ${note.id.href} and (actor_url = ${writer} or author_url = ${writer})`;
    if (rows.count > 0) return;
    await db.sql`
      insert into core_federation_posts
        (object_id, actor_url, author, author_url, content, url, hashtags, published)
      values (${note.id.href}, ${followed}, ${nameInUrl(by)}, ${by}, ${content}, ${url},
        ${tagsIn(content)}, ${published})
      on conflict (object_id) do nothing`;
  };

  // Keeps the post a Create brings, when someone here follows its writer.
  const keepCreate = async (ctx: Context<void>, create: Create, by: string): Promise<void> => {
    const follower = await followerHere(by);
    if (follower === null) return;
    const object = await create.getObject(await signedAs(ctx, follower));
    if (isWriting(object)) await keepNote(object, by);
  };
  // Keeps the post an Announce passes on (a group account sharing someone's post), when someone
  // here follows the account that passed it on.
  const keepAnnounce = async (
    ctx: Context<void>,
    announce: Announce,
    by: string,
  ): Promise<void> => {
    const follower = await followerHere(by);
    if (follower === null) return;
    const object = await announce.getObject(await signedAs(ctx, follower));
    if (!isWriting(object) || object.attributionId === null) return;
    await keepNote(object, object.attributionId.href, by);
  };

  // Tells the rooms some news from another server.
  const tell = async (kind: string, data: Record<string, unknown>): Promise<void> => {
    if (options.events === undefined) return;
    await options.events.emit(kind, { personId: null, throughAssistant: false }, null, data);
  };
  // The number of a public post here, when ADDRESS is one; null otherwise.
  const postHere = async (address: URL | null): Promise<string | null> => {
    if (address === null || options.posts === undefined) return null;
    if (address.origin !== new URL(origin).origin) return null;
    const number = POST_PATH.exec(address.pathname)?.[1];
    if (number === undefined) return null;
    return (await options.posts.one(number)) === null ? null : number;
  };
  // An emoji a like or reaction brings: short words, or null.
  const emojiIn = (said: unknown): string | null => {
    const text = said === null || said === undefined ? "" : String(said).trim();
    return text === "" || text.length > 40 ? null : text;
  };
  // Keeps one like or boost, once.
  const keepReaction = async (
    id: URL | null,
    object: URL | null,
    by: string,
    kind: "like" | "boost",
    emoji: string | null,
  ): Promise<void> => {
    if (id === null || object === null) return;
    await db.sql`
      insert into core_federation_reactions (activity_id, object_id, actor_url, kind, emoji)
      values (${id.href}, ${object.href}, ${by}, ${kind}, ${emoji})
      on conflict (activity_id) do nothing`;
  };
  // A reply to a post here, or to a reply kept here, written by BY: kept (or changed) and told
  // to the rooms.
  const keepReply = async (ctx: Context<void>, note: Note, by: string): Promise<void> => {
    const to = note.replyTargetId;
    if (note.id === null || to === null) return;
    if (note.attributionId !== null && note.attributionId.href !== by) return;
    let post = await postHere(to);
    let parent: string | null = null;
    if (post === null) {
      const row = (
        await db.sql<{ post_number: string }[]>`
          select post_number from core_federation_replies where object_id = ${to.href}`
      )[0];
      if (row === undefined) return;
      post = row.post_number;
      parent = to.href;
    }
    const kept = await db.sql<{ actor_url: string }[]>`
      select actor_url from core_federation_replies where object_id = ${note.id.href}`;
    if (kept[0] !== undefined && kept[0].actor_url !== by) return;
    let handle = `${nameInUrl(by)}@${new URL(by).host}`;
    let name = handle;
    try {
      const who = await ctx.lookupObject(by, await signedAs(ctx, null));
      if (isActor(who)) {
        const user = String(who.preferredUsername ?? "").trim();
        if (user !== "") handle = `${user}@${new URL(by).host}`;
        name = String(who.name ?? "").trim() || handle;
      }
    } catch (e) {
      console.log(`Fediverse: could not read who wrote a reply (${by}): ${String(e)}`);
    }
    const words = cleanHtml(String(note.content ?? "")).slice(0, 20000);
    const html = words + (await picturesOf(note, await signedAs(ctx, null)));
    const link = note.url;
    const url = link instanceof URL ? link.href : (link?.href?.href ?? note.id.href);
    await db.sql`
      insert into core_federation_replies (object_id, actor_url, post_number)
      values (${note.id.href}, ${by}, ${post})
      on conflict (object_id) do nothing`;
    const news: ReplyNews = {
      object: note.id.href,
      post,
      parent,
      actor: by,
      handle: handle.slice(0, 120),
      name: name.slice(0, 120),
      html,
      url,
    };
    await tell("fediverse.replied", news);
  };
  // An account on another server was deleted: its likes, boosts, replies and kept posts go,
  // and it no longer follows anyone here.
  const forgetAccount = async (by: string): Promise<void> => {
    await db.sql`delete from core_federation_reactions where actor_url = ${by}`;
    await db.sql`delete from core_federation_replies where actor_url = ${by}`;
    await db.sql`delete from core_federation_posts where actor_url = ${by} or author_url = ${by}`;
    await db.sql`delete from core_federation_followers where actor_url = ${by}`;
    await tell("fediverse.account-gone", { actor: by });
  };

  federation
    .setActorDispatcher("/users/{identifier}", async (ctx, identifier) => {
      const g = await group(identifier);
      if (g !== null) {
        const keys = await ctx.getActorKeyPairs(identifier);
        return new Group({
          id: ctx.getActorUri(identifier),
          preferredUsername: identifier,
          name: g.name,
          summary: g.summary,
          url: new URL(g.url),
          inbox: ctx.getInboxUri(identifier),
          outbox: ctx.getOutboxUri(identifier),
          publicKey: keys[0]?.cryptographicKey ?? null,
          assertionMethods: keys.map((p) => p.multikey),
        });
      }
      const person = await known(identifier);
      if (person === null) return null;
      const pairs = await ctx.getActorKeyPairs(identifier);
      return new Actor({
        id: ctx.getActorUri(identifier),
        preferredUsername: person.name,
        name: person.displayName,
        inbox: ctx.getInboxUri(identifier),
        ...(options.posts === undefined ? {} : { outbox: ctx.getOutboxUri(identifier) }),
        publicKey: pairs[0]?.cryptographicKey ?? null,
        assertionMethods: pairs.map((p) => p.multikey),
      });
    })
    .setKeyPairsDispatcher(async (_ctx, identifier) => {
      if (!(await here(identifier))) return [];
      return keyPairs(identifier);
    });
  // An outbox: a person's newest public posts, the site group's newest shared posts, or a
  // bridged site's newest posts.
  federation.setOutboxDispatcher("/users/{identifier}/outbox", async (ctx, identifier) => {
    const posts = options.posts;
    if (identifier === site && posts !== undefined) {
      const items = await posts.newest(null, GROUP_OUTBOX);
      return { items: await Promise.all(items.map((i) => announceOf(ctx, i))) };
    }
    if (posts !== undefined && (await known(identifier)) !== null) {
      const items = await posts.newest(identifier, GROUP_OUTBOX);
      return {
        items: await Promise.all(items.map((i) => activityOf(ctx, identifier, i, false, true))),
      };
    }
    if (options.groups === undefined || (await group(identifier)) === null) return { items: [] };
    const items = await options.groups.items(identifier, GROUP_OUTBOX);
    return { items: await Promise.all(items.map((i) => createOf(ctx, identifier, i))) };
  });
  // The inbox. A follow from another server is said yes to at once and remembered, as the old
  // site did; a yes to one of our follow requests turns it from pending to active.
  federation
    .setInboxListeners("/users/{identifier}/inbox", "/inbox")
    .on(Follow, async (ctx, follow) => {
      if (follow.id === null || follow.objectId === null) return;
      const target = ctx.parseUri(follow.objectId);
      if (target?.type !== "actor") return;
      const name = target.identifier;
      if (!(await here(name))) return;
      if (follow.actorId === null || !(await talksTo(follow.actorId.href))) return;
      const follower = await follow.getActor(ctx);
      if (!isActor(follower) || follower.id === null || follower.inboxId === null) return;
      await db.sql`
        insert into core_federation_followers (name, actor_url, inbox)
        values (${name}, ${follower.id.href}, ${follower.inboxId.href})
        on conflict (name, actor_url) do update set inbox = excluded.inbox`;
      const accept = new Accept({
        id: new URL(`${ctx.getActorUri(name).href}#accepts/${newId()}`),
        actor: ctx.getActorUri(name),
        object: follow,
      });
      await ctx.sendActivity({ identifier: name }, follower, accept, { immediate: true });
    })
    .on(Accept, async (ctx, accept) => {
      const followId = accept.objectId?.href;
      const by = accept.actorId?.href;
      if (followId === undefined || by === undefined || !(await talksTo(by))) return;
      const done = await db.sql`
        update core_federation_follows set status = 'accepted'
        where follow_id = ${followId} and actor_url = ${by} returning name`;
      if (done.length === 0) return;
      // Read their newest posts once, so the feed isn't empty until they next post. A server
      // that is slow or says no only means fewer posts at the start.
      try {
        const signed = await signedAs(ctx, String(done[0]?.["name"] ?? ""));
        const them = await ctx.lookupObject(by, signed);
        if (!isActor(them)) return;
        const outbox = await them.getOutbox(signed);
        if (outbox === null) return;
        let n = 0;
        for await (const item of ctx.traverseCollection(outbox, signed)) {
          if (n >= FIRST_READ) break;
          n++;
          if (item instanceof Create) await keepCreate(ctx, item, by);
          else if (item instanceof Announce) await keepAnnounce(ctx, item, by);
        }
      } catch (e) {
        console.log(`Fediverse: could not read the newest posts of ${by}: ${String(e)}`);
        return;
      }
    })
    // A new post from someone followed here is kept for the feed; changed and deleted posts
    // change or go too. Posts from people nobody here follows are not kept. A reply to a post
    // here (or to a reply kept here) goes to the rooms, whoever wrote it.
    .on(Create, async (ctx, create) => {
      const by = create.actorId?.href;
      if (by === undefined || !(await talksTo(by))) return;
      await keepCreate(ctx, create, by);
      const object = await create.getObject(await signedAs(ctx, null));
      if (object instanceof Note) await keepReply(ctx, object, by);
    })
    // A boost of a post here is counted; any other is a group account sharing a post.
    .on(Announce, async (ctx, announce) => {
      const by = announce.actorId?.href;
      if (by === undefined || !(await talksTo(by))) return;
      if ((await postHere(announce.objectId)) !== null) {
        await keepReaction(announce.id, announce.objectId, by, "boost", null);
        return;
      }
      await keepAnnounce(ctx, announce, by);
    })
    // A like of a post here (Mastodon's star; Misskey and friends send an emoji in it), or an
    // emoji reaction.
    .on(Like, async (_ctx, like) => {
      const by = like.actorId?.href;
      if (by === undefined || (await postHere(like.objectId)) === null) return;
      if (!(await talksTo(by))) return;
      await keepReaction(like.id, like.objectId, by, "like", emojiIn(like.content));
    })
    .on(EmojiReact, async (_ctx, react) => {
      const by = react.actorId?.href;
      if (by === undefined || (await postHere(react.objectId)) === null) return;
      if (!(await talksTo(by))) return;
      const emoji = emojiIn(react.content) ?? emojiIn(react.name);
      await keepReaction(react.id, react.objectId, by, "like", emoji);
    })
    // Taking back a like, a boost or a follow.
    .on(Undo, async (ctx, undo) => {
      const by = undo.actorId?.href;
      const what = undo.objectId?.href;
      if (by === undefined || what === undefined) return;
      await db.sql`
        delete from core_federation_reactions where activity_id = ${what} and actor_url = ${by}`;
      let inner: unknown = null;
      try {
        inner = await undo.getObject(await signedAs(ctx, null));
      } catch {
        return;
      }
      if (!(inner instanceof Follow) || inner.objectId === null) return;
      const target = ctx.parseUri(inner.objectId);
      if (target?.type !== "actor") return;
      await db.sql`
        delete from core_federation_followers
        where name = ${target.identifier} and actor_url = ${by}`;
    })
    // Changes and deletes come from the post's writer, or from the account it was followed by.
    .on(Update, async (ctx, update) => {
      const by = update.actorId?.href;
      if (by === undefined || !(await talksTo(by))) return;
      const object = await update.getObject(await signedAs(ctx, null));
      if (!isWriting(object) || object.id === null) return;
      const found = await db.sql`
        select 1 from core_federation_posts
        where object_id = ${object.id.href} and (actor_url = ${by} or author_url = ${by})`;
      if (found.length > 0) await keepNote(object, by);
      if (object instanceof Note) await keepReply(ctx, object, by);
    })
    // A deleted post or reply goes; a deleted account takes everything it sent with it.
    .on(Delete, async (_ctx, del) => {
      const by = del.actorId?.href;
      const id = del.objectId?.href;
      if (by === undefined || id === undefined) return;
      // A copy that parted keeps what it had: deletes from a server we don't talk to are not
      // followed, so no server can empty another one after leaving it.
      if (!(await talksTo(by))) return;
      if (id === by) {
        await forgetAccount(by);
        return;
      }
      await db.sql`
        delete from core_federation_posts
        where object_id = ${id} and (actor_url = ${by} or author_url = ${by})`;
      const gone = await db.sql`
        delete from core_federation_replies where object_id = ${id} and actor_url = ${by}
        returning object_id`;
      if (gone.length > 0) await tell("fediverse.reply-gone", { object: id, actor: by });
    })
    // A note from another Needpedia copy about linking or parting. Only that copy's own site
    // account can send one (the signature proves it). The network room decides what it may do.
    .on(Offer, async (ctx, offer) => {
      const by = offer.actorId;
      if (by === null || by.pathname !== `/users/${by.hostname}` || by.host === host) return;
      const object = await offer.getObject(await signedAs(ctx, null));
      if (!(object instanceof Note)) return;
      const words = String(object.content ?? "");
      if (words.length > NOTE_LETTERS) return;
      let note: unknown;
      try {
        note = JSON.parse(words);
      } catch {
        return;
      }
      if (note === null || typeof note !== "object" || Array.isArray(note)) return;
      await tell("fediverse.server-said", { host: by.host, note });
    });
  federation.setNodeInfoDispatcher("/nodeinfo/2.1", () => ({
    software: { name: SOFTWARE, version: SOFTWARE_VERSION },
    protocols: ["activitypub"],
    usage: { users: {}, localPosts: 0, localComments: 0 },
    metadata: { sheet: origin + SHEET_PATH, sheetVersion: SHEET_VERSION },
  }));

  const middleware: MiddlewareHandler = async (c, next) => {
    if (c.req.method === "GET" && c.req.path === SHEET_PATH) {
      return c.body(JSON.stringify(sheet()), 200, { "content-type": "application/ld+json" });
    }
    // A public post asked for by another server (its address is its ID): the post as JSON.
    // People's browsers ask for a web page and get the post page as always.
    const wants = c.req.header("accept") ?? "";
    const number = POST_PATH.exec(c.req.path)?.[1];
    const asks = wants.includes("application/activity+json") || wants.includes("ld+json");
    if (c.req.method === "GET" && number !== undefined && asks && options.posts !== undefined) {
      const found = await options.posts.one(number);
      if (found !== null) {
        const json = { "@context": CONTEXT, ...objectJson(found.by, found.item, found.group) };
        return c.body(JSON.stringify(json), 200, {
          "content-type": "application/activity+json",
          vary: "Accept",
        });
      }
    }
    let fellThrough = false;
    const res = await federation.fetch(c.req.raw, {
      contextData: undefined,
      onNotFound: () => {
        fellThrough = true;
        return new Response("Not found", { status: 404 });
      },
      onNotAcceptable: () => {
        fellThrough = true;
        return new Response("Not acceptable", { status: 406 });
      },
    });
    if (!fellThrough) return res;
    await next();
    return;
  };

  // Finds the address of a person's account page from their user@domain address. A test
  // copy runs on this computer without the secure kind of address, so it asks plainly.
  const actorOf = async (user: string, domain: string): Promise<string | null> => {
    const ctx = federation.createContext(new URL(origin), undefined);
    const resource = `acct:${user}@${domain}`;
    let links: { rel: string; type?: string; href?: string }[] = [];
    if (options.allowPrivateAddress === true && /^localhost:\d+$/.test(domain)) {
      const plain = "http" + "://" + domain;
      const q = encodeURIComponent(resource);
      const res = await fetch(`${plain}/.well-known/webfinger?resource=${q}`);
      if (!res.ok) throw new Error(String(res.status));
      links = ((await res.json()) as { links?: typeof links }).links ?? [];
    } else {
      const found = await ctx.lookupWebFinger(resource);
      if (found === null) throw new Error("404");
      links = (found.links ?? []).map((l) => ({
        rel: l.rel,
        ...(l.type === undefined ? {} : { type: l.type }),
        ...(l.href === undefined ? {} : { href: l.href }),
      }));
    }
    const activity = "application/activity+json";
    const pick =
      links.find((l) => l.rel === "self" && l.type === activity) ??
      links.find((l) => l.rel.endsWith("/rel/profile-page") && l.type === activity) ??
      links.find((l) => l.rel === "self");
    return pick?.href ?? null;
  };

  const follow = async (name: string, asked: string): Promise<FollowResult> => {
    const account = asked.trim().replace(/^@/, "");
    const at = account.indexOf("@");
    if (at < 0) {
      const problem = "Please enter a valid Fediverse account in the format username@domain.com";
      return { ok: false, problem };
    }
    const user = account.slice(0, at);
    const domain = account.slice(at + 1);
    const who = `@${user}@${domain}`;
    const far = domain.trim().toLowerCase();
    if (/^[a-z0-9.-]+(:\d+)?$/.test(far) && (await verdict(far)) !== "yes") {
      const problem = `This site isn't connected with ${far}. A server captain (master admin) decides that on the Servers page.`;
      return { ok: false, problem };
    }
    let href: string | null;
    try {
      href = await actorOf(user, domain);
    } catch (e) {
      const said = String(e instanceof Error ? e.message : e);
      if (said.includes("404") || said.toLowerCase().includes("not found")) {
        const problem = `User ${who} was not found on the Fediverse. Please check the username and domain and try again.`;
        return { ok: false, problem };
      }
      const problem = `Unable to find ${who} on the Fediverse. Please verify the account exists.`;
      return { ok: false, problem };
    }
    const nowhere = {
      ok: false as const,
      problem: `Could not find ActivityPub endpoint for ${account}`,
    };
    if (href === null) return nowhere;
    const ctx = federation.createContext(new URL(origin), undefined);
    const me = ctx.getActorUri(name);
    let target = null;
    for (const signed of [true, false]) {
      try {
        target = await ctx.lookupObject(href, signed ? await signedAs(ctx, name) : loaders(ctx));
      } catch (e) {
        console.log(`Fediverse: looking up ${href} (signed ${signed}) failed: ${String(e)}`);
        target = null;
      }
      if (isActor(target)) break;
    }
    if (!isActor(target) || target.id === null || target.inboxId === null) return nowhere;
    const actorUrl = target.id.href;
    if (!(await talksTo(actorUrl))) {
      const problem = `This site isn't connected with ${target.id.host}.`;
      return { ok: false, problem };
    }
    const followId = `${me.href}/follows/${newId()}`;
    // Saved first: the other server may say yes before the request has finished sending.
    const before = await db.sql<{ follow_id: string; status: string }[]>`
      select follow_id, status from core_federation_follows
      where name = ${name} and actor_url = ${actorUrl}`;
    await db.sql`
      insert into core_federation_follows (follow_id, name, actor_url)
      values (${followId}, ${name}, ${actorUrl})
      on conflict (name, actor_url) do update
        set follow_id = excluded.follow_id, status = 'pending', made_at = now()`;
    try {
      const activity = new Follow({ id: new URL(followId), actor: me, object: target.id });
      await ctx.sendActivity({ identifier: name }, target, activity, { immediate: true });
    } catch (e) {
      const old = before[0];
      if (old === undefined) {
        await db.sql`delete from core_federation_follows where follow_id = ${followId}`;
      } else {
        await db.sql`
          update core_federation_follows set follow_id = ${old.follow_id}, status = ${old.status}
          where follow_id = ${followId}`;
      }
      const said = e instanceof Error ? e.message : String(e);
      return { ok: false, problem: `Failed to send follow request: ${said}` };
    }
    return { ok: true, account: `${user}@${domain}` };
  };

  const following = async (name: string): Promise<Followed[]> => {
    const rows = await db.sql<{ actor_url: string; status: string }[]>`
      select actor_url, status from core_federation_follows
      where name = ${name} order by made_at desc limit 10`;
    return rows.map((r) => ({
      actorUrl: r.actor_url,
      status: r.status === "accepted" ? "accepted" : "pending",
    }));
  };

  const feed = async (
    name: string,
    search: string,
    page: number,
  ): Promise<{ posts: FeedPost[]; total: number }> => {
    const rows = await db.sql<
      {
        id: string;
        objectId: string;
        url: string;
        author: string;
        content: string;
        hashtags: string[];
        published: Date;
      }[]
    >`
      select p.short_id as id, p.object_id as "objectId", p.url, p.author, p.content, p.hashtags,
        p.published
      from core_federation_posts p
      where exists (
        select 1 from core_federation_follows f
        where f.name = ${name} and f.status = 'accepted'
          and f.actor_url in (p.actor_url, p.author_url))
      order by p.published desc, p.object_id limit 2000`;
    // A server a captain cut off is hidden; one that parted stays as it was.
    const hosts = [...new Set(rows.map((r) => hostOf(r.objectId)))];
    const said = await Promise.all(hosts.map(verdict));
    const hidden = new Set(hosts.filter((_h, i) => said[i] === "cut"));
    const kept = rows.filter((r) => !hidden.has(hostOf(r.objectId)) && matches(r, search));
    const start = (Math.max(1, page) - 1) * FEED_PAGE;
    return { posts: kept.slice(start, start + FEED_PAGE), total: kept.length };
  };

  type To = { id: URL; inboxId: URL };
  // Everyone following these accounts, each server's inbox once.
  const followersOf = async (names: string[]): Promise<To[]> => {
    if (names.length === 0) return [];
    const rows = await db.sql<{ actor_url: string; inbox: string }[]>`
      select actor_url, inbox from core_federation_followers where name in ${db.sql(names)}`;
    const seen = new Set<string>();
    const out: To[] = [];
    for (const r of rows) {
      if (seen.has(r.inbox)) continue;
      seen.add(r.inbox);
      try {
        out.push({ id: new URL(r.actor_url), inboxId: new URL(r.inbox) });
      } catch {
        continue;
      }
    }
    return out;
  };
  // Sends an activity, signed by FROM, to each server on its own, so one that is down or slow
  // doesn't stop the others. Gives how many took it.
  const sendEach = async (
    from: string | SenderKeyPair[],
    to: To[],
    activity: Create | Update | Delete | Announce | Like | Undo,
  ): Promise<number> => {
    // Goodbyes and deletes still go to servers this copy no longer talks to, so what a person
    // takes down here can go there too; everything else goes only where the captains allow.
    if (!(activity instanceof Delete)) {
      const open = await openHosts(to.map((t) => t.id.href));
      to = to.filter((t) => open.has(t.id.host));
    }
    const ctx = federation.createContext(new URL(origin), undefined);
    const one = async (t: To): Promise<boolean> => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<never>((_, no) => {
        timer = setTimeout(() => no(new Error("too slow")), SEND_WAIT);
      });
      try {
        await Promise.race([
          typeof from === "string"
            ? ctx.sendActivity({ identifier: from }, t, activity, { immediate: true })
            : ctx.sendActivity(from, t, activity, { immediate: true }),
          late,
        ]);
        return true;
      } catch (e) {
        console.log(`Fediverse: ${t.inboxId.host} did not take a message: ${String(e)}`);
        return false;
      } finally {
        clearTimeout(timer);
      }
    };
    const done = await Promise.all(to.map(one));
    return done.filter((d) => d).length;
  };

  const share = async (identifier: string, item: GroupItem, isNew = true): Promise<number> => {
    if ((await group(identifier)) === null) return 0;
    const to = await followersOf([identifier]);
    if (to.length === 0) return 0;
    const ctx = federation.createContext(new URL(origin), undefined);
    try {
      const page: PostItem = { ...item, kind: "Page", tags: [] };
      return await sendEach(identifier, to, await activityOf(ctx, identifier, page, true, isNew));
    } catch {
      return 0;
    }
  };

  const publish = async (name: string, item: PostItem, isNew: boolean): Promise<number> => {
    if ((await known(name)) === null) return 0;
    const siteToo = options.posts === undefined ? [] : [site];
    const ctx = federation.createContext(new URL(origin), undefined);
    try {
      const activity = await activityOf(ctx, name, item, false, isNew);
      if (!isNew) return await sendEach(name, await followersOf([name, ...siteToo]), activity);
      let n = await sendEach(name, await followersOf([name]), activity);
      if (siteToo.length > 0)
        n += await sendEach(site, await followersOf([site]), await announceOf(ctx, item));
      return n;
    } catch {
      return 0;
    }
  };

  const retract = async (name: string, id: string): Promise<number> => {
    if ((await known(name)) === null) return 0;
    const siteToo = options.posts === undefined ? [] : [site];
    const to = await followersOf([name, ...siteToo]);
    if (to.length === 0) return 0;
    const ctx = federation.createContext(new URL(origin), undefined);
    try {
      const del = await Delete.fromJsonLd(
        {
          "@context": "https://www.w3.org/ns/activitystreams",
          id: `${id}#delete-${Date.now()}`,
          type: "Delete",
          actor: `${origin}/users/${name}`,
          to: [PUBLIC],
          object: { id, type: "Tombstone" },
        },
        loaders(ctx),
      );
      return await sendEach(name, to, del);
    } catch {
      return 0;
    }
  };

  const reactionsOn = async (ids: string[]): Promise<Map<string, Reactions>> => {
    const out = new Map<string, Reactions>();
    if (ids.length === 0) return out;
    const rows = await db.sql<
      { object_id: string; kind: string; emoji: string | null; n: number }[]
    >`
      select object_id, kind, emoji, count(*)::int as n from core_federation_reactions
      where object_id in ${db.sql(ids)} and actor_url not like ${`${origin}/%`}
      group by object_id, kind, emoji`;
    for (const r of rows) {
      const got = out.get(r.object_id) ?? { likes: 0, boosts: 0, emoji: {} };
      if (r.kind === "boost") got.boosts += r.n;
      else {
        got.likes += r.n;
        if (r.emoji !== null) got.emoji[r.emoji] = (got.emoji[r.emoji] ?? 0) + r.n;
      }
      out.set(r.object_id, got);
    }
    return out;
  };

  const farPost = async (id: string): Promise<{ objectId: string; url: string } | null> => {
    if (!/^[0-9a-f]{26}$/.test(id)) return null;
    const row = (
      await db.sql<{ object_id: string; url: string }[]>`
        select object_id, url from core_federation_posts where short_id = ${id} limit 1`
    )[0];
    return row === undefined ? null : { objectId: row.object_id, url: row.url };
  };

  // The server account that wrote a kept post, looked up signed as NAME: where to send to it.
  const writerOf = async (name: string, objectId: string): Promise<To | null> => {
    const row = (
      await db.sql<{ actor_url: string; author_url: string | null }[]>`
        select actor_url, author_url from core_federation_posts where object_id = ${objectId}`
    )[0];
    if (row === undefined) return null;
    const ctx = federation.createContext(new URL(origin), undefined);
    try {
      const them = await ctx.lookupObject(
        row.author_url ?? row.actor_url,
        await signedAs(ctx, name),
      );
      if (!isActor(them) || them.id === null || them.inboxId === null) return null;
      return { id: them.id, inboxId: them.inboxId };
    } catch (e) {
      console.log(`Fediverse: could not find who wrote ${objectId}: ${String(e)}`);
      return null;
    }
  };

  const react = async (name: string, objectId: string, emoji: string | null): Promise<boolean> => {
    if ((await known(name)) === null) return false;
    const me = `${origin}/users/${name}`;
    const had = (
      await db.sql<{ activity_id: string; emoji: string | null }[]>`
        select activity_id, emoji from core_federation_reactions
        where actor_url = ${me} and object_id = ${objectId} and kind = 'like'`
    )[0];
    if ((had?.emoji ?? null) === emoji) return true;
    const writer = await writerOf(name, objectId);
    if (writer === null) return false;
    const ctx = federation.createContext(new URL(origin), undefined);
    const json = (id: string, said: string | null) => ({
      id,
      type: "Like",
      actor: me,
      object: objectId,
      ...(said === null ? {} : { content: said }),
    });
    try {
      if (had !== undefined) {
        const undo = await Undo.fromJsonLd(
          {
            "@context": "https://www.w3.org/ns/activitystreams",
            id: `${had.activity_id}#undo`,
            type: "Undo",
            actor: me,
            object: json(had.activity_id, had.emoji),
          },
          loaders(ctx),
        );
        await sendEach(name, [writer], undo);
        await db.sql`delete from core_federation_reactions where activity_id = ${had.activity_id}`;
      }
      if (emoji === null) return true;
      const id = `${me}#likes/${newId()}`;
      const like = await Like.fromJsonLd(
        { "@context": "https://www.w3.org/ns/activitystreams", ...json(id, emoji) },
        loaders(ctx),
      );
      if ((await sendEach(name, [writer], like)) === 0) return false;
      await db.sql`
        insert into core_federation_reactions (activity_id, object_id, actor_url, kind, emoji)
        values (${id}, ${objectId}, ${me}, 'like', ${emoji})
        on conflict (activity_id) do nothing`;
      return true;
    } catch (e) {
      console.log(`Fediverse: could not send a like for ${objectId}: ${String(e)}`);
      return false;
    }
  };

  const reply = async (name: string, objectId: string, html: string): Promise<boolean> => {
    if ((await known(name)) === null) return false;
    const writer = await writerOf(name, objectId);
    if (writer === null) return false;
    const me = `${origin}/users/${name}`;
    const id = `${me}/replies/${newId()}`;
    const ctx = federation.createContext(new URL(origin), undefined);
    try {
      const create = await Create.fromJsonLd(
        {
          "@context": "https://www.w3.org/ns/activitystreams",
          id: `${id}#create`,
          type: "Create",
          actor: me,
          to: [PUBLIC],
          cc: [writer.id.href],
          object: {
            id,
            type: "Note",
            attributedTo: me,
            inReplyTo: objectId,
            content: cleanHtml(html).slice(0, 20000),
            to: [PUBLIC],
            cc: [writer.id.href],
            published: new Date().toISOString(),
            tag: [{ type: "Mention", href: writer.id.href }],
          },
        },
        loaders(ctx),
      );
      return (await sendEach(name, [writer], create)) > 0;
    } catch (e) {
      console.log(`Fediverse: could not send a reply to ${objectId}: ${String(e)}`);
      return false;
    }
  };

  const farewell = async (name: string): Promise<number> => {
    if (!NAME.test(name)) return 0;
    const row = (
      await db.sql<KeyRow[]>`
        select rsa_private, rsa_public, ed_private, ed_public from core_federation_keys
        where name = ${name}`
    )[0];
    if (row === undefined) return 0;
    const me = `${origin}/users/${name}`;
    const keys: SenderKeyPair[] = [
      { privateKey: await importJwk(row.rsa_private, "private"), keyId: new URL(`${me}#main-key`) },
      { privateKey: await importJwk(row.ed_private, "private"), keyId: new URL(`${me}#key-2`) },
    ];
    const ctx = federation.createContext(new URL(origin), undefined);
    let n = 0;
    try {
      const del = await Delete.fromJsonLd(
        {
          "@context": "https://www.w3.org/ns/activitystreams",
          id: `${me}#delete`,
          type: "Delete",
          actor: me,
          to: [PUBLIC],
          object: me,
        },
        loaders(ctx),
      );
      // Their followers, and the servers of the people they follow (where their likes and
      // replies went), each inbox once.
      const to = await followersOf([name]);
      const seen = new Set(to.map((t) => t.inboxId.href));
      const followed = await db.sql<{ actor_url: string }[]>`
        select actor_url from core_federation_follows where name = ${name} limit 200`;
      const signed = await signedAs(ctx, name);
      const found = await Promise.all(
        followed.map((f) => inTime(ctx.lookupObject(f.actor_url, signed), SEND_WAIT)),
      );
      for (const them of found) {
        if (!isActor(them) || them.id === null || them.inboxId === null) continue;
        const inbox = them.endpoints?.sharedInbox ?? them.inboxId;
        if (seen.has(inbox.href)) continue;
        seen.add(inbox.href);
        to.push({ id: them.id, inboxId: inbox });
      }
      n = await sendEach(keys, to, del);
    } catch (e) {
      console.log(`Fediverse: could not say goodbye for ${name}: ${String(e)}`);
    }
    await db.sql`delete from core_federation_reactions where actor_url = ${me}`;
    await db.sql`delete from core_federation_followers where name = ${name}`;
    await db.sql`delete from core_federation_follows where name = ${name}`;
    await db.sql`delete from core_federation_keys where name = ${name}`;
    return n;
  };

  // Another copy's site account, when it answers.
  const siteActor = async (h: string) => {
    const ctx = federation.createContext(new URL(origin), undefined);
    const name = new URL(startOf(h)).hostname;
    const href = await inTime(actorOf(name, h), SEND_WAIT);
    if (href === null || hostOf(href) !== h) return null;
    const found = await inTime(ctx.lookupObject(href, await signedAs(ctx, site)), SEND_WAIT);
    return isActor(found) && found.id !== null && found.inboxId !== null ? found : null;
  };

  const tellServer = async (h: string, note: Record<string, unknown>): Promise<boolean> => {
    if (h === host || options.posts === undefined) return false;
    try {
      const them = await siteActor(h);
      if (them === null) return false;
      const ctx = federation.createContext(new URL(origin), undefined);
      const me = ctx.getActorUri(site);
      const id = `${me.href}#notes/${newId()}`;
      const offer = new Offer({
        id: new URL(id),
        actor: me,
        to: them.id,
        object: new Note({
          id: new URL(`${id}-words`),
          attribution: me,
          to: them.id,
          content: JSON.stringify(note),
        }),
      });
      const sent = ctx.sendActivity({ identifier: site }, them, offer, { immediate: true });
      return (
        (await inTime(
          sent.then(() => true),
          SEND_WAIT,
        )) === true
      );
    } catch (e) {
      console.log(`Fediverse: could not tell ${h}: ${String(e)}`);
      return false;
    }
  };

  const followSite = async (h: string): Promise<"accepted" | "pending"> => {
    const account = `${new URL(startOf(h)).hostname}@${h}`;
    const rows = await db.sql<{ actor_url: string; status: string }[]>`
      select actor_url, status from core_federation_follows where name = ${site}`;
    const have = rows.find((r) => hostOf(r.actor_url) === h);
    if (have?.status === "accepted") return "accepted";
    const asked = await follow(site, account);
    if (!asked.ok) console.log(`Fediverse: could not follow ${account}: ${asked.problem}`);
    return "pending";
  };

  const met = async (): Promise<MetServer[]> => {
    const all = new Map<string, MetServer>();
    const at = (address: string): MetServer | null => {
      const h = hostOf(address);
      if (h === "" || h === host) return null;
      const got = all.get(h) ?? { host: h, needpedia: false, followers: 0, follows: 0, posts: 0 };
      all.set(h, got);
      return got;
    };
    for (const r of await db.sql<{ actor_url: string }[]>`
      select actor_url from core_federation_followers`) {
      const s = at(r.actor_url);
      if (s !== null) s.followers++;
    }
    for (const r of await db.sql<{ actor_url: string }[]>`
      select actor_url from core_federation_follows`) {
      const s = at(r.actor_url);
      if (s !== null) s.follows++;
    }
    for (const r of await db.sql<{ author: string; n: number }[]>`
      select coalesce(author_url, actor_url) as author, count(*)::int as n
      from core_federation_posts group by 1`) {
      const s = at(r.author);
      if (s !== null) s.posts += r.n;
    }
    for (const r of await db.sql<{ host: string; software: string }[]>`
      select host, software from core_federation_servers`) {
      const s = all.get(r.host);
      if (s !== undefined) s.needpedia = r.software === SOFTWARE;
    }
    return [...all.values()].sort((x, y) => x.host.localeCompare(y.host));
  };

  return {
    middleware,
    tellServer,
    isNeedpedia,
    followSite,
    met,
    reactionsOn,
    farPost,
    react,
    reply,
    farewell,
    follow,
    following,
    feed,
    share,
    publish,
    retract,
    site,
    actorUrl: (name) => `${origin}/users/${name}`,
    handle: (name) => `@${name}@${host}`,
  };
}
