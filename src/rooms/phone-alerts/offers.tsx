// Room 21: Phone alerts. An empty shell: later cards build the room here.
import type { Room } from "../../core/room-kit/offers.ts";
import { Page } from "../../theme/offers.tsx";

export const room: Room = {
  key: "phone-alerts",
  mount(router, kit) {
    router.get("/", (c) =>
      c.html(
        `<!doctype html>${(
          <Page title="Phone alerts" lang="en" look={kit.look}>
            <h1>Phone alerts</h1>
            <p>This room is being built.</p>
          </Page>
        )}`,
      ),
    );
  },
};
