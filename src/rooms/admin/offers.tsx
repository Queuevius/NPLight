// Room 20: Admin areas. An empty shell: later cards build the room here.
import type { Room } from "../../core/room-kit/offers.ts";
import { Page } from "../../theme/offers.tsx";

export const room: Room = {
  key: "admin",
  mount(router, kit) {
    router.get("/", (c) =>
      c.html(
        `<!doctype html>${(
          <Page title="Admin areas" lang="en" look={kit.look}>
            <h1>Admin areas</h1>
            <p>This room is being built.</p>
          </Page>
        )}`,
      ),
    );
  },
};
