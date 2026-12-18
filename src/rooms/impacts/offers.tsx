// Room 13: Impacts. The old Impacts page (profile/impacts): a person's achievements and badges,
// each with how long ago it came. Its old address, /impacts, is this room's own.
import type { Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { Icon } from "../../theme/offers.tsx";
import { personScreen } from "../messages/offers.tsx";
import { ago } from "../sections/offers.tsx";

// One impact, as the master admin list shows it: the badge, what it was for, who earned it
// and when.
export type AdminImpact = {
  id: string;
  personId: string;
  badge: string;
  description: string;
  at: Date;
};

// Every impact, oldest first, as the old admin list showed them.
export async function impacts(db: Database): Promise<AdminImpact[]> {
  const rows = await db.sql<
    { id: string; person_id: string; badge: string; description: string; at: Date }[]
  >`
    select id, person_id, badge, description, at from impacts_items order by at, id
  `;
  return rows.map((r) => ({
    id: r.id,
    personId: r.person_id,
    badge: r.badge,
    description: r.description,
    at: r.at,
  }));
}

// One impact by its id, or null.
export async function impactById(db: Database, id: string): Promise<AdminImpact | null> {
  const rows = await db.sql<
    { id: string; person_id: string; badge: string; description: string; at: Date }[]
  >`
    select id, person_id, badge, description, at from impacts_items where id = ${id}
  `;
  const r = rows[0];
  if (r === undefined) return null;
  return {
    id: r.id,
    personId: r.person_id,
    badge: r.badge,
    description: r.description,
    at: r.at,
  };
}

// Removes one impact. True when a record was there to remove.
export async function removeImpact(db: Database, id: string): Promise<boolean> {
  const rows = await db.sql<{ id: string }[]>`
    delete from impacts_items where id = ${id} returning id
  `;
  return rows.length > 0;
}

// The old page writes the description with only its first letter a capital (capitalize).
function capitalized(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
}

// A person's impacts for their receptionist (LNP39): badge and what it was for, oldest first.
export async function impactsOf(
  db: Database,
  personId: string,
): Promise<{ badge: string; description: string; at: Date }[]> {
  return db.sql<{ badge: string; description: string; at: Date }[]>`
    select badge, description, at from impacts_items where person_id = ${personId}
    order by at, id limit 60
  `;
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
