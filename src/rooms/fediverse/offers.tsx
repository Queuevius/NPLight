// Room 15: Fediverse. The old site's Follow from another site page (remote_follows/new, at
// /fediverse): a card with a box for someone's address on another server (user@domain), Send
// Follow Request and Go Back, then the people followed there, each Active or Pending.
import type { Room } from "../../core/room-kit/offers.ts";
import { actorOf, allowed } from "../../core/permissions/offers.ts";
import { nameOf, screen } from "../accounts/offers.tsx";

function text(form: Record<string, unknown>, key: string): string {
  const v = form[key];
  return typeof v === "string" ? v : "";
}

export const room: Room = {
  key: "fediverse",
  mount(router, kit) {
    // The signed-in person's name, or null for a visitor (sent to Log in, as the old site did).
    const me = async (c: Parameters<typeof actorOf>[1]): Promise<string | null> => {
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null || !allowed(actor, "fediverse.follow")) return null;
      return nameOf(kit.db, actor.personId);
    };

    router.get("/", async (c) => {
      const name = await me(c);
      if (name === null) return c.redirect("/accounts/sign-in", 303);
      const follows = await kit.fediverse.following(name);
      const note = c.req.query("note");
      const body = (
        <div class="follow-page">
          {note === undefined ? null : (
            <p class="notice warning" role="alert">
              {note.slice(0, 300)}
            </p>
          )}
          <div class="card split">
            <div class="split-head">
              <h2>Follow Someone from Another Server</h2>
            </div>
            <div class="split-body">
              <form method="post" action="/fediverse">
                <div class="field">
                  <label for="field-account">Enter their Fediverse address</label>
                  <input
                    id="field-account"
                    name="account"
                    type="text"
                    placeholder="username@domain.com"
                    required
                  />
                  <small class="meta">
                    This should be the full address of the person you want to follow (similar to an
                    email address).
                  </small>
                </div>
                <div class="split-buttons">
                  <button class="button button-main" type="submit">
                    Send Follow Request
                  </button>{" "}
                  <a class="button button-plain" href="/posts">
                    Go Back
                  </a>
                </div>
              </form>
            </div>
          </div>
          {follows.length === 0 ? null : (
            <div class="card split">
              <div class="split-head">
                <h3>People You Follow on Other Servers</h3>
              </div>
              <div class="split-body">
                <ul class="follow-list">
                  {follows.map((f) => (
                    <li>
                      {f.actorUrl}
                      {f.status === "accepted" ? (
                        <span class="pill pill-active">Active</span>
                      ) : (
                        <span class="pill pill-pending">Pending</span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>
      );
      return screen(c, kit, "Fediverse", body, { bare: true });
    });

    router.post("/", async (c) => {
      const name = await me(c);
      if (name === null) return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody();
      const result = await kit.fediverse.follow(name, text(form, "account").slice(0, 300));
      if (!result.ok)
        return c.redirect(`/fediverse?note=${encodeURIComponent(result.problem)}`, 303);
      const said = `Follow request sent to @${result.account}`;
      return c.redirect(`/posts?note=${encodeURIComponent(said)}`, 303);
    });
  },
};
