// Federation: makes each Needpedia person an account other fediverse servers (Mastodon and
// friends, and other Needpedia copies) can find: WebFinger lookup, the ActivityPub actor with
// its signing keys, NodeInfo saying this server is Needpedia, and the shared sheet at /ns.
// Built on @fedify/fedify. Keys live in core_federation_keys and never leave; the library's
// own cache lives in core_federation_kv. Anything this piece doesn't answer goes on unchanged.
import { createFederation, exportJwk, generateCryptoKeyPair, importJwk } from "@fedify/fedify";
import { Accept, Follow, isActor, Person as Actor } from "@fedify/fedify/vocab";
import { PostgresKvStore } from "@fedify/postgres";
import type { MiddlewareHandler } from "hono";
import type { Database } from "../db/offers.ts";
import { newId } from "../ids/offers.ts";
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
export type FediverseOptions = {
  origin: string;
  findPerson: FindPerson;
  allowPrivateAddress?: boolean;
};
// One person someone here follows on another server, newest first.
export type Followed = { actorUrl: string; status: "accepted" | "pending" };
// What asking to follow came to: the address asked for, or what went wrong, in the old
// site's words.
export type FollowResult = { ok: true; account: string } | { ok: false; problem: string };
export type Fediverse = {
  middleware: MiddlewareHandler;
  actorUrl(name: string): string;
  handle(name: string): string;
  // Sends a follow request from the person named NAME to ACCOUNT (user@domain).
  follow(name: string, account: string): Promise<FollowResult>;
  // The ten newest people NAME follows on other servers.
  following(name: string): Promise<Followed[]>;
};

type KeyRow = {
  rsa_private: JsonWebKey;
  rsa_public: JsonWebKey;
  ed_private: JsonWebKey;
  ed_public: JsonWebKey;
};

export function createFediverse(db: Database, options: FediverseOptions): Fediverse {
  const origin = options.origin.replace(/\/$/, "");
  const host = new URL(origin).host;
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

  federation
    .setActorDispatcher("/users/{identifier}", async (ctx, identifier) => {
      const person = await known(identifier);
      if (person === null) return null;
      const pairs = await ctx.getActorKeyPairs(identifier);
      return new Actor({
        id: ctx.getActorUri(identifier),
        preferredUsername: person.name,
        name: person.displayName,
        inbox: ctx.getInboxUri(identifier),
        publicKey: pairs[0]?.cryptographicKey ?? null,
        assertionMethods: pairs.map((p) => p.multikey),
      });
    })
    .setKeyPairsDispatcher(async (_ctx, identifier) => {
      if ((await known(identifier)) === null) return [];
      return keyPairs(identifier);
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
      if ((await known(name)) === null) return;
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
    .on(Accept, async (_ctx, accept) => {
      const followId = accept.objectId?.href;
      const by = accept.actorId?.href;
      if (followId === undefined || by === undefined) return;
      await db.sql`
        update core_federation_follows set status = 'accepted'
        where follow_id = ${followId} and actor_url = ${by}`;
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
    let target;
    try {
      target = await ctx.lookupObject(href);
    } catch {
      target = null;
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

  return {
    middleware,
    follow,
    following,
    actorUrl: (name) => `${origin}/users/${name}`,
    handle: (name) => `@${name}@${host}`,
  };
}
