// Starts one copy of Needpedia using the settings in its environment.
import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { openDatabase, migrate } from "./core/db/offers.ts";
import { readSettings } from "./core/settings/offers.ts";

const settings = readSettings(process.env);
const db = openDatabase(settings.databaseUrl);
await migrate(db, process.cwd());
const app = createApp(settings, db);
serve({ fetch: app.fetch, port: settings.port }, () => {
  console.log(`Needpedia copy ${settings.copyName} is running at ${settings.publicUrl}`);
});
