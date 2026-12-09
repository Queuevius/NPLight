// Room 16: Webhooks and outside API. The master admin Webhook Settings page keeps one
// setting here: whether this copy takes in posts sent by other copies through a webhook.
import type { Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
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
