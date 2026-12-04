// Room 2: Posts. An empty shell: later cards build the room here.
import type { Room } from "../../core/room-kit/offers.ts";
import { Page } from "../../theme/offers.tsx";

export const room: Room = {
  key: "posts",
  mount(router, kit) {
    router.get("/", (c) =>
      c.html(
        `<!doctype html>${(
          <Page title="Posts" lang="en" look={kit.look}>
            <h1>Posts</h1>
            <p>This room is being built.</p>
          </Page>
        )}`,
      ),
    );
  },
};
