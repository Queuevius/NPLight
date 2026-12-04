// Room 5: Reactions and flags. An empty shell: later cards build the room here.
import type { Room } from "../../core/room-kit/offers.ts";
import { Page } from "../../theme/offers.tsx";

export const room: Room = {
  key: "reactions",
  mount(router, kit) {
    router.get("/", (c) =>
      c.html(
        `<!doctype html>${(
          <Page title="Reactions and flags" lang="en" look={kit.look}>
            <h1>Reactions and flags</h1>
            <p>This room is being built.</p>
          </Page>
        )}`,
      ),
    );
  },
};
