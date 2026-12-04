// Federation: makes each Needpedia person an account other fediverse servers (Mastodon and
// friends, and other Needpedia copies) can find: WebFinger lookup, the ActivityPub actor with
// its signing keys, NodeInfo saying this server is Needpedia, and the shared sheet at /ns.
// Built on @fedify/fedify. Keys live in core_federation_keys and never leave; the library's
// own cache lives in core_federation_kv. Anything this piece doesn't answer goes on unchanged.
import { createFederation, exportJwk, generateCryptoKeyPair, importJwk } from "@fedify/fedify";
import { Person as Actor } from "@fedify/fedify/vocab";
import { PostgresKvStore } from "@fedify/postgres";
import type { MiddlewareHandler } from "hono";
import type { Database } from "../db/offers.ts";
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
export type Fediverse = {
  middleware: MiddlewareHandler;
  actorUrl(name: string): string;
  handle(name: string): string;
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
  // The inbox exists so other servers accept these accounts; what it does comes in W0-07b.
  federation.setInboxListeners("/users/{identifier}/inbox", "/inbox");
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

  return {
    middleware,
    actorUrl: (name) => `${origin}/users/${name}`,
    handle: (name) => `@${name}@${host}`,
  };
}
