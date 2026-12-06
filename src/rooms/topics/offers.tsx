// Room 14: Topics. Talk threads inside a group, shown on the group's page as on the old site.
import type { Context } from "hono";
import type { Kit, Room } from "../../core/room-kit/offers.ts";
import type { Actor } from "../../core/permissions/offers.ts";
import { Page } from "../../theme/offers.tsx";

export type GroupInfo = { id: string; name: string; ownerId: string };

// The Topics part of a group's page: a heading that opens and closes the list.
export async function topicsSection(_c: Context, _kit: Kit, _actor: Actor, _group: GroupInfo) {
  return (
    <details class="card section group-section">
      <summary>
        <h1 class="section-title">Topics:</h1>
      </summary>
      <div class="section-body"></div>
    </details>
  );
}

export const room: Room = {
  key: "topics",
  mount(router, kit) {
    router.get("/", (c) =>
      c.html(
        `<!doctype html>${(
          <Page title="Topics" lang="en" look={kit.look}>
            <h1>Topics</h1>
            <p>This room is being built.</p>
          </Page>
        )}`,
      ),
    );
  },
};
