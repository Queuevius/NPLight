// Room 16: Webhooks and outside API. An empty shell: later cards build the room here.
import type { Room } from "../../core/room-kit/offers.ts";
import { Page } from "../../theme/offers.tsx";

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
