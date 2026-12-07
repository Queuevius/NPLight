// Room 13: Impacts. The old Impacts page (profile/impacts): a person's achievements and badges,
// each with how long ago it came. Its old address, /impacts, is this room's own.
import type { Room } from "../../core/room-kit/offers.ts";
import { Icon } from "../../theme/offers.tsx";
import { personScreen } from "../messages/offers.tsx";
import { ago } from "../sections/offers.tsx";

// The old page writes the description with only its first letter a capital (capitalize).
function capitalized(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
}

export const room: Room = {
  key: "impacts",
  mount(router, kit) {
    // Delete account: this room's share of what the person made goes.
    kit.events.on("accounts.deleted", async (event) => {
      const p = event.data["person"];
      if (typeof p !== "string") return;
      await kit.db.sql`delete from impacts_items where person_id = ${p}`;
    });

    router.get("/", (c) =>
      personScreen(c, kit, "Impacts", "/impacts", async (p) => {
        const items = await kit.db.sql<
          { id: string; badge: string; description: string; at: Date }[]
        >`
          select id, badge, description, at from impacts_items where person_id = ${p.personId}
          order by at, id limit 1000
        `;
        return (
          <div id="user_picture">
            <h4>{p.name}'s Impacts</h4>
            <p class="impacts-head">
              <Icon name="fa-trophy" /> Achievements &amp; Badges
            </p>
            {items.length === 0 ? (
              <p>No impacts or achievements to display at this time.</p>
            ) : (
              <div class="timeline" id="impacts">
                {items.map((i) => (
                  <div class="timeline-item">
                    <div class="timeline-marker">
                      <Icon name="fa-star" />
                    </div>
                    <div class="card timeline-card">
                      <h6>{i.badge}</h6>
                      <div>{capitalized(i.description)}</div>
                      <span class="timeline-when">
                        <Icon name="fa-tag" /> {ago(i.at)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      }),
    );
  },
};
