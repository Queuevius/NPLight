// Room 16: Webhooks and outside API. The master admin Webhook Settings page keeps one
// setting here: whether this copy takes in posts sent by other copies through a webhook.
// It also keeps the outside addresses the site calls out to, which the master admin Webhook
// Configurations page lists; other rooms call the functions here rather than the tables.
import type { Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { newId } from "../../core/ids/offers.ts";
import { Page } from "../../theme/offers.tsx";

// The setting's name, as the old site's WebhookSetting key.
const RECEIVING = "webhook_receiving_enabled";

// Whether this copy takes in posts sent by other copies. On unless turned off, as the old
// site's WebhookSetting.webhook_receiving_enabled? was.
export async function receivingEnabled(db: Database): Promise<boolean> {
  const rows = await db.sql<{ value: string }[]>`
    select value from webhooks_api_settings where key = ${RECEIVING}
  `;
  return (rows[0]?.value ?? "true") === "true";
}

// Turns taking in posts on or off, as the old site's WebhookSetting.set did.
export async function setReceivingEnabled(db: Database, on: boolean): Promise<void> {
  await db.sql`delete from webhooks_api_settings where key = ${RECEIVING}`;
  await db.sql`
    insert into webhooks_api_settings (key, value) values (${RECEIVING}, ${on ? "true" : "false"})
  `;
}

// One webhook configuration, as the old master admin Webhook Configurations page showed it.
export type WebhookConfiguration = {
  id: string;
  url: string;
  at: Date;
};

// Every webhook configuration, newest first.
export async function webhookConfigurations(db: Database): Promise<WebhookConfiguration[]> {
  const rows = await db.sql<
    { id: string; url: string; at: Date }[]
  >`select id, url, at from webhooks_api_configurations order by at desc, id`;
  return rows.map((r) => ({ id: r.id, url: r.url, at: r.at }));
}

// One webhook configuration by its id.
export async function webhookConfiguration(
  db: Database,
  id: string,
): Promise<WebhookConfiguration | null> {
  const rows = await db.sql<
    { id: string; url: string; at: Date }[]
  >`select id, url, at from webhooks_api_configurations where id = ${id}`;
  const r = rows[0];
  if (r === undefined) return null;
  return { id: r.id, url: r.url, at: r.at };
}

// Makes a new webhook configuration and gives back its id.
export async function addWebhookConfiguration(
  db: Database,
  values: { url: string },
): Promise<string> {
  const id = newId();
  await db.sql`
    insert into webhooks_api_configurations (id, url)
    values (${id}, ${values.url})
  `;
  return id;
}

// Changes a webhook configuration. Gives back false when there is no such row.
export async function saveWebhookConfiguration(
  db: Database,
  id: string,
  values: { url: string },
): Promise<boolean> {
  const rows = await db.sql<{ id: string }[]>`
    update webhooks_api_configurations
    set url = ${values.url}
    where id = ${id}
    returning id
  `;
  return rows.length > 0;
}

// Removes a webhook configuration. Gives back false when there is no such row.
export async function removeWebhookConfiguration(db: Database, id: string): Promise<boolean> {
  const rows = await db.sql<{ id: string }[]>`
    delete from webhooks_api_configurations where id = ${id} returning id
  `;
  return rows.length > 0;
}

export const room: Room = {
  key: "webhooks-api",
  mount(router, kit) {
    router.get("/", (c) =>
      c.html(
        `<!doctype html>${(
          <Page title="Webhooks and outside API" lang="en" look={kit.look}>
            <h1>Webhooks and outside API</h1>
            <p>This room is being built.</p>
          </Page>
        )}`,
      ),
    );
  },
};
