// Room 9: Task cards. An empty shell: later cards build the room here.
import type { Room } from "../../core/room-kit/offers.ts";
import { Page } from "../../theme/offers.tsx";

export const room: Room = {
  key: "task-cards",
  mount(router, kit) {
    router.get("/", (c) =>
      c.html(
        `<!doctype html>${(
          <Page title="Task cards" lang="en" look={kit.look}>
            <h1>Task cards</h1>
            <p>This room is being built.</p>
          </Page>
        )}`,
      ),
    );
  },
};
