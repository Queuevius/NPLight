// Builds the web app for one copy. Wave 0 cards add the core pieces and rooms here.
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { stripTypeScriptTypes } from "node:module";
import { Hono } from "hono";
import type { Settings } from "./core/settings/offers.ts";
import type { Database } from "./core/db/offers.ts";
import { createAuth } from "./core/auth/offers.ts";
import { createEvents } from "./core/events/offers.ts";
import { createAdminRecord } from "./core/admin-record/offers.ts";
import { createDoorIn } from "./core/door-in/offers.ts";
import { serversFor } from "./core/adapters/servers.ts";
import { paymentsFor } from "./core/adapters/payments.ts";
import { socialFor } from "./core/adapters/social.ts";
import { createFediverse } from "./core/federation/offers.ts";
import { createActivity, every, mountRooms, type Room } from "./core/room-kit/offers.ts";
import { ROOMS } from "./rooms.ts";
import {
  aiFor,
  ownAiFor,
  emailFor,
  filesFor,
  pagesFor,
  spaceAddress,
  textsFor,
} from "./core/adapters/offers.ts";
import { fediverseName, personByFediverseName } from "./rooms/accounts/offers.tsx";
import { OLD_GROUP, OLD_HOME, oldSiteGroup } from "./rooms/bridge/offers.tsx";
import { postForFediverse, postsForFediverse } from "./rooms/posts/offers.tsx";
import { verdictFor } from "./rooms/network/offers.tsx";
import { spaceResponse } from "./rooms/assistants/offers.tsx";
import { answerOldAddresses } from "./old-addresses.ts";
import { forwardTo } from "./forward-hosts.ts";

const THEME_DIR = join(process.cwd(), "src", "theme");
const ASSET_DIR = join(process.cwd(), "assets");
const BROWSER_DIR = join(process.cwd(), "dist", "browser");

// Browser code made by the build step, or made from its source on the spot when a copy was
// built without that step.
async function browserCode(file: string): Promise<string> {
  try {
    return await readFile(join(BROWSER_DIR, file), "utf8");
  } catch {
    const source = await readFile(
      join(process.cwd(), "src", "browser", file.replace(/\.js$/, ".ts")),
      "utf8",
    );
    return stripTypeScriptTypes(source);
  }
}

function knownRooms(): string[] {
  const text = readFileSync(join(process.cwd(), "rooms.json"), "utf8");
  const list = JSON.parse(text) as { rooms: { key: string }[] };
  return list.rooms.map((room) => room.key);
}

const NEED_ACCOUNT = "You need to sign in or sign up before continuing.";

export function createApp(settings: Settings, db: Database, rooms: Room[] = ROOMS): Hono {
  const app = new Hono();
  const files = filesFor(settings.filesDir);
  // People's own spaces (LNP37): the space address (u. in front of this copy's) answers only
  // their files, never a Needpedia page, so nothing there can reach a sign-in.
  const spaceHost = new URL(spaceAddress(settings.publicUrl)).hostname;
  app.use("*", async (c, next) => {
    const host = (c.req.header("host") ?? "").toLowerCase().replace(/:\d+$/, "");
    if (host !== spaceHost) return next();
    return spaceResponse(db, files, c.req.method, new URL(c.req.url).pathname);
  });
  // Pages asked for on another address of this copy (www. or l.) open on the public address.
  app.use("*", async (c, next) => {
    const url = new URL(c.req.url);
    const to = forwardTo(
      settings,
      c.req.method,
      c.req.header("host") ?? "",
      url.pathname,
      url.search,
    );
    if (to !== null) return c.redirect(to, 301);
    await next();
    return;
  });
  // As on needpedia.org: a page that needs an account says so when it sends a visitor to log in.
  app.use("*", async (c, next) => {
    await next();
    if (c.res.headers.get("location") !== "/accounts/sign-in") return;
    c.res.headers.set("location", `/accounts/sign-in?note=${encodeURIComponent(NEED_ACCOUNT)}`);
  });
  // Counts the people on the site, for the Activity page and the phone alerts.
  const counter = createActivity();
  app.use("*", counter.middleware);
  const secure = new URL(settings.publicUrl).protocol === "https:";
  const auth = createAuth(db, { secure });
  answerOldAddresses(app, db);
  app.use("*", auth.middleware);
  const events = createEvents(db);
  const adminRecord = createAdminRecord(db, events);
  app.get("/admin-record/latest", async (c) => {
    try {
      return c.json(await adminRecord.latest());
    } catch {
      return c.json({ error: "database unavailable" }, 503);
    }
  });
  // A person's fediverse account is their account name (@name@ this copy's address), shown with
  // their name here.
  const findPerson = async (name: string) => {
    const person = await personByFediverseName(db, name);
    return person === null ? null : { name, displayName: person.name };
  };
  // The public posts made here, and the old site's posts kept here, for other servers.
  const posts = {
    async newest(name: string | null, limit: number) {
      if (name === null) return postsForFediverse(db, settings.publicUrl, null, limit);
      const person = await personByFediverseName(db, name);
      if (person === null) return [];
      return postsForFediverse(db, settings.publicUrl, person.personId, limit);
    },
    async one(number: string) {
      const found = await postForFediverse(db, settings.publicUrl, number);
      if (found === null) return null;
      if (found.home === OLD_HOME) return { by: OLD_GROUP, group: true, item: found.item };
      if (found.home !== settings.publicUrl) return null;
      const by = await fediverseName(db, found.ownerId);
      return by === null ? null : { by, group: false, item: found.item };
    },
  };
  const fediverse = createFediverse(db, {
    origin: settings.publicUrl,
    findPerson,
    posts,
    groups: oldSiteGroup(db, settings.publicUrl),
    events,
    servers: { verdict: (host, needpedia) => verdictFor(db, host, needpedia) },
    allowPrivateAddress: settings.testRig,
  });
  app.use("*", fediverse.middleware);
  app.get("/", (c) => c.redirect("/posts"));
  app.get("/health", async (c) => {
    try {
      await db.sql`select 1`;
      return c.json({ ok: true, copy: settings.copyName, look: settings.look, db: true });
    } catch {
      return c.json({ ok: false, copy: settings.copyName, look: settings.look, db: false }, 503);
    }
  });
  app.get("/theme/:file", async (c) => {
    const file = c.req.param("file");
    if (!/^[a-z][a-z0-9-]*\.css$/.test(file)) return c.notFound();
    try {
      const css = await readFile(join(THEME_DIR, file), "utf8");
      return c.body(css, 200, {
        "content-type": "text/css; charset=utf-8",
        "cache-control": "no-cache",
      });
    } catch {
      return c.notFound();
    }
  });
  // Code that runs in the visitor's browser, built from src/browser into dist/browser.
  app.get("/browser/:file", async (c) => {
    const file = c.req.param("file");
    if (!/^[a-z][a-z0-9-]*\.js$/.test(file)) return c.notFound();
    try {
      const code = await browserCode(file);
      return c.body(code, 200, {
        "content-type": "text/javascript; charset=utf-8",
        "cache-control": "no-cache",
      });
    } catch {
      return c.notFound();
    }
  });
  app.get("/theme/fonts/:file", async (c) => {
    const file = c.req.param("file");
    if (!/^[a-z0-9-]+\.woff2$/.test(file)) return c.notFound();
    try {
      const data = await readFile(join(THEME_DIR, "fonts", file));
      return c.body(new Uint8Array(data), 200, {
        "content-type": "font/woff2",
        "cache-control": "public, max-age=604800",
      });
    } catch {
      return c.notFound();
    }
  });
  const assetTypes: Record<string, string> = {
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".svg": "image/svg+xml",
    ".woff2": "font/woff2",
    ".woff": "font/woff",
    ".ttf": "font/ttf",
    ".otf": "font/otf",
    ".eot": "application/vnd.ms-fontobject",
  };
  app.get("/assets/*", async (c) => {
    const rel = (c.req.param("*") ?? "").replace(/^\/+/, "");
    if (rel === "" || rel.includes("..") || rel.includes("\\")) return c.notFound();
    try {
      const data = await readFile(join(ASSET_DIR, rel));
      const ext = rel.slice(rel.lastIndexOf(".")).toLowerCase();
      const type = assetTypes[ext] ?? "application/octet-stream";
      return c.body(new Uint8Array(data), 200, {
        "content-type": type,
        "cache-control": "public, max-age=86400",
      });
    } catch {
      return c.notFound();
    }
  });
  const mail = emailFor(settings.mailKey, settings.testRig);
  // On the test rig only: the emails this copy sent, so journeys can open their links.
  if (settings.testRig) app.get("/test-rig/emails", (c) => c.json(mail.sent));
  const texting = textsFor(settings.textKey, settings.testRig, settings.publicUrl);
  // On the test rig only: the texts this copy sent, so journeys can read their codes.
  if (settings.testRig) app.get("/test-rig/texts", (c) => c.json(texting.sent));
  const kit = {
    home: settings.publicUrl,
    look: settings.look,
    db,
    auth,
    doorIn: createDoorIn(db),
    events,
    adminRecord,
    files,
    ai: aiFor(settings.aiKey, settings.testRig, settings.aiModel),
    ownAi: (company: string, key: string, model: string) =>
      ownAiFor(company, key, model, settings.testRig),
    email: mail.email,
    texts: texting.texts,
    every,
    fediverse,
    chatbot: { member: settings.chatbotUrl, guest: settings.guestChatbotUrl },
    pages: pagesFor(settings.testRig),
    servers: serversFor(settings.testRig),
    payments: paymentsFor(settings.payKey, settings.testRig),
    social: socialFor(settings.socialKeys, settings.testRig),
    activity: counter.activity,
  };
  mountRooms(app, rooms, kit, knownRooms());
  return app;
}
