// Room 14: Topics. An empty shell: later cards build the room here.
import type { Room } from "../../core/room-kit/offers.ts";
import { Page } from "../../theme/offers.tsx";

export const room: Room = {
  key: "topics",
  mount(router, kit) {
    router.get("/", (c) =>
      c.html(
        `<!doctype html>${(
          <Page title="Topics" lang="en" look={kit.look}>
            <h1>Topics</h1>
            <p>This room is being built.</p>
          </Page>
        )}`,
      ),
    );
  },
};
