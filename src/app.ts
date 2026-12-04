// Builds the web app for one copy. Wave 0 cards add the core pieces and rooms here.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Hono } from "hono";
import type { Settings } from "./core/settings/offers.ts";
import type { Database } from "./core/db/offers.ts";
import { createAuth } from "./core/auth/offers.ts";
import { createEvents } from "./core/events/offers.ts";
import { createAdminRecord } from "./core/admin-record/offers.ts";

// The theme's style files, served from src/theme so one file changes every page (rule 18).
const THEME_DIR = join(process.cwd(), "src", "theme");

export function createApp(settings: Settings, db: Database): Hono {
  const app = new Hono();
  // One sign-in piece for this copy, secure only when the public address is secure.
  const secure = new URL(settings.publicUrl).protocol === "https:";
  const auth = createAuth(db, { secure });
  app.use("*", auth.middleware);
  // One event hub and one admin record for this copy (rules 5 and 7).
  const events = createEvents(db);
  const adminRecord = createAdminRecord(db, events);
  // The latest admin record fingerprint is public, so other copies notice a rewritten record.
  app.get("/admin-record/latest", async (c) => {
    try {
      return c.json(await adminRecord.latest());
    } catch {
      return c.json({ error: "database unavailable" }, 503);
    }
  });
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
      return c.body(css, 200, { "content-type": "text/css; charset=utf-8" });
    } catch {
      return c.notFound();
    }
  });
  // Font files for the theme. Browsers keep them for a week, so most pages load none.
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
  return app;
}
