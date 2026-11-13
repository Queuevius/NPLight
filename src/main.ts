// Starts one copy of Needpedia using the settings in its environment.
import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { readSettings } from "./core/settings/offers.ts";

const settings = readSettings(process.env);
const app = createApp(settings);
serve({ fetch: app.fetch, port: settings.port }, () => {
  console.log(`Needpedia copy ${settings.copyName} is running at ${settings.publicUrl}`);
});
