// Room 16: Webhooks and outside API. The outside addresses the site calls out to. The master
// admin Webhook Configurations page lists these; other rooms call the functions here rather
// than reading this table.
import type { Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { newId } from "../../core/ids/offers.ts";
import { Page } from "../../theme/offers.tsx";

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
