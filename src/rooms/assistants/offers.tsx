// Room 12: AI assistants. The old site's AI helper page (/ai): the outside AI helper in a
// frame filling most of the page, opened with the person's token, as the butler button's
// See All link does. Visitors get the helper for visitors.
import type { Room } from "../../core/room-kit/offers.ts";
import { whoIs } from "../../core/auth/offers.ts";
import { helperAddress, helperToken, screen } from "../accounts/offers.tsx";

export const room: Room = {
  key: "assistants",
  mount(router, kit) {
    router.get("/", async (c) => {
      const who = whoIs(c);
      const token = helperToken(c, who?.personId ?? null);
      const frame = helperAddress(kit, token, who !== null, false);
      const body = (
        <div class="chatbot">
          <iframe class="chatbot-frame" src={frame} title="AI helper"></iframe>
        </div>
      );
      return screen(c, kit, "AI helper", body, { bare: true });
    });
  },
};
