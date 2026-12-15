// Federation: makes each Needpedia person an account other fediverse servers (Mastodon and
// friends, and other Needpedia copies) can find: WebFinger lookup, the ActivityPub actor with
// its signing keys, NodeInfo saying this server is Needpedia, and the shared sheet at /ns.
// Every public post goes out: each person's outbox lists theirs, new, changed and gone posts
// are sent to their followers, and one group account named after this copy's address shares
// every public post here, so another instance can follow the whole site at once.
// Built on @fedify/fedify. Keys live in core_federation_keys and never leave; the library's
// own cache lives in core_federation_kv. Anything this piece doesn't answer goes on unchanged.
import {
  createFederation,
  exportJwk,
  generateCryptoKeyPair,
  importJwk,
  type Context,
} from "@fedify/fedify";
import {
  Accept,
  Announce,
  Article,
  Create,
  Delete,
  Follow,
  Group,
  Note,
  Page,
  Update,
  isActor,
  Person as Actor,
} from "@fedify/fedify/vocab";
import { PostgresKvStore } from "@fedify/postgres";
import type { MiddlewareHandler } from "hono";
import type { Database } from "../db/offers.ts";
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
export type PostItem = GroupItem & { kind: "Page" | "Note"; tags: string[] };
// The public posts made here, read from the posts room.
export type Posts = {
  // The newest public posts of the person with this account name, newest first; null for
  // everyone's (the site's group account).
  newest(name: string | null, limit: number): Promise<PostItem[]>;
  // One public post by its number, with the account that shares it: its writer here, or the
  // group account of the instance it comes from.
  one(number: string): Promise<{ by: string; group: boolean; item: PostItem } | null>;
};
export type FediverseOptions = {
  origin: string;
  findPerson: FindPerson;
  groups?: Groups;
  posts?: Posts;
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
};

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
    };
  };
  const loaders = (ctx: Context<void>) => ({
    documentLoader: ctx.documentLoader,
    contextLoader: ctx.contextLoader,
  });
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
    const content = cleanHtml(head + String(note.content ?? "")).slice(0, 20000);
    const link = note.url;
    const url = link instanceof URL ? link.href : (link?.href?.href ?? note.id.href);
    const when = note.published ?? note.updated;
    const published = when === null ? new Date() : new Date(when.epochMilliseconds);
    const by = note.attributionId?.href ?? writer;
    const rows = await db.sql`
      update core_federation_posts set content = ${content}, url = ${url},
        hashtags = ${tagsIn(content)}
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
      if (followId === undefined || by === undefined) return;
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
    // change or go too. Posts from people nobody here follows are not kept.
    .on(Create, async (ctx, create) => {
      const by = create.actorId?.href;
      if (by !== undefined) await keepCreate(ctx, create, by);
    })
    .on(Announce, async (ctx, announce) => {
      const by = announce.actorId?.href;
      if (by !== undefined) await keepAnnounce(ctx, announce, by);
    })
    // Changes and deletes come from the post's writer, or from the account it was followed by.
    .on(Update, async (ctx, update) => {
      const by = update.actorId?.href;
      if (by === undefined) return;
      const object = await update.getObject(ctx);
      if (!isWriting(object) || object.id === null) return;
      const found = await db.sql`
        select 1 from core_federation_posts
        where object_id = ${object.id.href} and (actor_url = ${by} or author_url = ${by})`;
      if (found.length > 0) await keepNote(object, by);
    })
    .on(Delete, async (_ctx, del) => {
      const by = del.actorId?.href;
      const id = del.objectId?.href;
      if (by === undefined || id === undefined) return;
      await db.sql`
        delete from core_federation_posts
        where object_id = ${id} and (actor_url = ${by} or author_url = ${by})`;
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
      { url: string; author: string; content: string; hashtags: string[]; published: Date }[]
    >`
      select p.url, p.author, p.content, p.hashtags, p.published from core_federation_posts p
      where p.actor_url in (
        select actor_url from core_federation_follows where name = ${name} and status = 'accepted')
      order by p.published desc, p.object_id limit 2000`;
    const kept = rows.filter((r) => matches(r, search));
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
    from: string,
    to: To[],
    activity: Create | Update | Delete | Announce,
  ): Promise<number> => {
    const ctx = federation.createContext(new URL(origin), undefined);
    const one = async (t: To): Promise<boolean> => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<never>((_, no) => {
        timer = setTimeout(() => no(new Error("too slow")), SEND_WAIT);
      });
      try {
        await Promise.race([
          ctx.sendActivity({ identifier: from }, t, activity, { immediate: true }),
          late,
        ]);
        return true;
      } catch {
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

  return {
    middleware,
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
