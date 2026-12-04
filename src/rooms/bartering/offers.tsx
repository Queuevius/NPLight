// Room 10: Bartering and time bank. An empty shell: later cards build the room here.
import type { Room } from "../../core/room-kit/offers.ts";
import { Page } from "../../theme/offers.tsx";

export const room: Room = {
  key: "bartering",
  mount(router, kit) {
    router.get("/", (c) =>
      c.html(
        `<!doctype html>${(
          <Page title="Bartering and time bank" lang="en" look={kit.look}>
            <h1>Bartering and time bank</h1>
            <p>This room is being built.</p>
          </Page>
        )}`,
      ),
    );
  },
};
