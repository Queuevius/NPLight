// Room 20: Admin areas. First real page: post controls. These three switches
// (whole page off, editing off, layers off) used to sit on the post page; the
// old site keeps them in the admin area, so they move here. The actual switch
// action still runs in the posts room at /posts/:id/switch, the page here only
// shows the buttons and lets an admin reach them from a post.
import type { Room } from "../../core/room-kit/offers.ts";
import { actorOf, allowed, type Actor } from "../../core/permissions/offers.ts";
import { Button, LinkButton, Page } from "../../theme/offers.tsx";
import { postById } from "../posts/offers.tsx";

function SwitchForm(props: { postId: string; what: string; label: string; on: boolean }) {
  return (
    <form method="post" action={`/posts/${props.postId}/switch`} class="row center">
      <input type="hidden" name="what" value={props.what} />
      <input type="hidden" name="to" value={props.on ? "no" : "yes"} />
      <span class="meta">
        {props.label}: <strong>{props.on ? "on" : "off"}</strong>
      </span>
      <Button label={props.on ? "Turn off" : "Turn on"} />
    </form>
  );
}

export const room: Room = {
  key: "admin",
  mount(router, kit) {
    router.get("/", (c) =>
      c.html(
        `<!doctype html>${(
          <Page title="Admin areas" lang="en" look={kit.look}>
            <h1>Admin areas</h1>
            <p>
              Admin tools live here. To change a post's controls, open the post and choose
              "Admin controls for this post".
            </p>
            <p>
              <LinkButton href="/posts" label="Browse posts" />
            </p>
          </Page>
        )}`,
      ),
    );

    router.get("/post/:id", async (c) => {
      const actor: Actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.open")) return c.redirect("/accounts/sign-in", 303);
      const post = await postById(kit.db, c.req.param("id"));
      if (post === null) return c.notFound();
      const canLock = allowed(actor, "posts.lock");
      const canSwitchOff = allowed(actor, "posts.switch-off");
      return c.html(
        `<!doctype html>${(
          <Page title={`Post controls — ${post.title}`} lang="en" look={kit.look}>
            <h1>Post controls</h1>
            <p class="meta">
              <a href={`/posts/${post.id}`}>Back to the post</a>
            </p>
            <div class="panel">
              {!canLock && !canSwitchOff ? (
                <p>Your sign-in cannot change post controls.</p>
              ) : null}
              {canSwitchOff ? (
                <div class="switch-row">
                  <SwitchForm postId={post.id} what="off" label="Whole page off" on={post.switchedOff} />
                  <p class="meta">
                    Whole page off hides the post from everyone on the public site. Only a master
                    admin can switch it.
                  </p>
                </div>
              ) : null}
              {canLock ? (
                <>
                  <div class="switch-row">
                    <SwitchForm postId={post.id} what="editing" label="Editing off" on={post.editingOff} />
                    <p class="meta">
                      Editing off stops people from changing the post. Only an admin can switch it.
                    </p>
                  </div>
                  <div class="switch-row">
                    <SwitchForm postId={post.id} what="layers" label="Layers off" on={post.layersOff} />
                    <p class="meta">
                      Layers off hides the layer chooser on this post. Only an admin can switch it.
                    </p>
                  </div>
                </>
              ) : null}
            </div>
          </Page>
        )}`,
      );
    });
  },
};
