// Room 12: AI assistants. An empty shell: later cards build the room here.
import type { Room } from "../../core/room-kit/offers.ts";
import { Page } from "../../theme/offers.tsx";

export const room: Room = {
  key: "assistants",
  mount(router, kit) {
    router.get("/", (c) =>
      c.html(
        `<!doctype html>${(
          <Page title="AI assistants" lang="en" look={kit.look}>
            <h1>AI assistants</h1>
            <p>This room is being built.</p>
          </Page>
        )}`,
      ),
    );
  },
};
