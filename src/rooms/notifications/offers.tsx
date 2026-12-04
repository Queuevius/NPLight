// Room 6: Notifications. An empty shell: later cards build the room here.
import type { Room } from "../../core/room-kit/offers.ts";
import { Page } from "../../theme/offers.tsx";

export const room: Room = {
  key: "notifications",
  mount(router, kit) {
    router.get("/", (c) =>
      c.html(
        `<!doctype html>${(
          <Page title="Notifications" lang="en" look={kit.look}>
            <h1>Notifications</h1>
            <p>This room is being built.</p>
          </Page>
        )}`,
      ),
    );
  },
};
