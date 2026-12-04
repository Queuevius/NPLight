// Room 3: Versions. An empty shell: later cards build the room here.
import type { Room } from "../../core/room-kit/offers.ts";
import { Page } from "../../theme/offers.tsx";

export const room: Room = {
  key: "versions",
  mount(router, kit) {
    router.get("/", (c) =>
      c.html(
        `<!doctype html>${(
          <Page title="Versions" lang="en" look={kit.look}>
            <h1>Versions</h1>
            <p>This room is being built.</p>
          </Page>
        )}`,
      ),
    );
  },
};
