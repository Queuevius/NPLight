// Room 22: Email wording. An empty shell: later cards build the room here.
import type { Room } from "../../core/room-kit/offers.ts";
import { Page } from "../../theme/offers.tsx";

export const room: Room = {
  key: "email-wording",
  mount(router, kit) {
    router.get("/", (c) =>
      c.html(
        `<!doctype html>${(
          <Page title="Email wording" lang="en" look={kit.look}>
            <h1>Email wording</h1>
            <p>This room is being built.</p>
          </Page>
        )}`,
      ),
    );
  },
};
