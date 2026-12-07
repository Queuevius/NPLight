// Room 17: Onboarding and help. The old Tutorials page (profile/tutorials): every tutorial the
// site's admins wrote, each a heading that opens to show its text. Old address: /user_tutorials.
import type { Room } from "../../core/room-kit/offers.ts";
import { Icon } from "../../theme/offers.tsx";
import { toPostHtml } from "../../core/post-text/offers.ts";
import { personScreen } from "../messages/offers.tsx";

export const room: Room = {
  key: "onboarding",
  mount(router, kit) {
    router.get("/tutorials", (c) =>
      personScreen(c, kit, "Tutorials", "/user_tutorials", async () => {
        const items = await kit.db.sql<{ id: string; link: string; content: string }[]>`
          select id, link, content from onboarding_tutorials order by at, id limit 500
        `;
        return (
          <div id="about_location">
            <h5>Tutorials:</h5>
            {items.map((t) => (
              <details class="tutorial">
                <summary>
                  <h3>
                    {t.link} <Icon name="caret-right" />:
                  </h3>
                </summary>
                <div
                  class="tutorial-text post-text"
                  dangerouslySetInnerHTML={{ __html: toPostHtml(t.content) }}
                />
              </details>
            ))}
          </div>
        );
      }),
    );
  },
};
