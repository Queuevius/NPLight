// Room 13: Impacts. An empty shell: later cards build the room here.
import type { Room } from "../../core/room-kit/offers.ts";
import { Page } from "../../theme/offers.tsx";

export const room: Room = {
  key: "impacts",
  mount(router, kit) {
    router.get("/", (c) =>
      c.html(
        `<!doctype html>${(
          <Page title="Impacts" lang="en" look={kit.look}>
            <h1>Impacts</h1>
            <p>This room is being built.</p>
          </Page>
        )}`,
      ),
    );
  },
};
