// Room 9: Task cards. A group's tasks, shown on the group's page as on the old site.
import type { Context } from "hono";
import type { Kit, Room } from "../../core/room-kit/offers.ts";
import type { Actor } from "../../core/permissions/offers.ts";
import { Page } from "../../theme/offers.tsx";

export type GroupInfo = { id: string; name: string; ownerId: string };

// The Tasks part of a group's page: a heading that opens and closes the task cards.
export async function tasksSection(_c: Context, _kit: Kit, _actor: Actor, _group: GroupInfo) {
  return (
    <details class="card section group-section">
      <summary>
        <h1 class="section-title">Tasks:</h1>
      </summary>
      <div class="section-body"></div>
    </details>
  );
}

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
