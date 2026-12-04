// Room 8: Groups. An empty shell: later cards build the room here.
import type { Room } from "../../core/room-kit/offers.ts";
import { Page } from "../../theme/offers.tsx";

export const room: Room = {
  key: "groups",
  mount(router, kit) {
    router.get("/", (c) =>
      c.html(
        `<!doctype html>${(
          <Page title="Groups" lang="en" look={kit.look}>
            <h1>Groups</h1>
            <p>This room is being built.</p>
          </Page>
        )}`,
      ),
    );
  },
};
