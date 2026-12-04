// Room 17: Onboarding and help. An empty shell: later cards build the room here.
import type { Room } from "../../core/room-kit/offers.ts";
import { Page } from "../../theme/offers.tsx";

export const room: Room = {
  key: "onboarding",
  mount(router, kit) {
    router.get("/", (c) =>
      c.html(
        `<!doctype html>${(
          <Page title="Onboarding and help" lang="en" look={kit.look}>
            <h1>Onboarding and help</h1>
            <p>This room is being built.</p>
          </Page>
        )}`,
      ),
    );
  },
};
