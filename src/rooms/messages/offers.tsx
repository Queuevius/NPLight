// Room 7: Friends and messages. An empty shell: later cards build the room here.
import type { Room } from "../../core/room-kit/offers.ts";
import { Page } from "../../theme/offers.tsx";

export const room: Room = {
  key: "messages",
  mount(router, kit) {
    router.get("/", (c) =>
      c.html(
        `<!doctype html>${(
          <Page title="Friends and messages" lang="en" look={kit.look}>
            <h1>Friends and messages</h1>
            <p>This room is being built.</p>
          </Page>
        )}`,
      ),
    );
  },
};
