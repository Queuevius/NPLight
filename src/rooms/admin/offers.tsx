// Room 20: Admin areas. As on needpedia.org: a list of posts with each post's switches
// (Disabled, Editing disabled, Layering disabled), and a link to the banned terms.
import type { Room } from "../../core/room-kit/offers.ts";
import { actorOf, allowed } from "../../core/permissions/offers.ts";
import { Button, Check, Field } from "../../theme/offers.tsx";
import { screen } from "../accounts/offers.tsx";
import { postById, postsForAdmin, setSwitches } from "../posts/offers.tsx";

export const room: Room = {
  key: "admin",
  mount(router, kit) {
    router.get("/", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.open")) return c.notFound();
      const master = allowed(actor, "admin.master-open");
      const body = (
        <>
          <h1>{master ? "Master Admin Area" : "Admin Area"}</h1>
          <ul class="post-list">
            <li>
              <a href="/admin/posts">Posts</a>
              <div class="meta">Find a post and turn it off, or turn off editing or layers.</div>
            </li>
            <li>
              <a href="/moderation/words">Banned Terms</a>
              <div class="meta">Words that can't be posted anywhere on the site.</div>
            </li>
            {master ? (
              <>
                <li>
                  <a href="/assistants/admin">Conversations</a>
                  <div class="meta">Every chat with the AI helper.</div>
                </li>
                <li>
                  <a href="/assistants/prompts">AI Prompts</a>
                  <div class="meta">
                    The instructions each AI helper is given, every version kept.
                  </div>
                </li>
              </>
            ) : null}
          </ul>
        </>
      );
      return screen(c, kit, "Admin Area", body);
    });

    router.get("/posts", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.open")) return c.notFound();
      const q = (c.req.query("q") ?? "").trim().slice(0, 200);
      const posts = await postsForAdmin(kit.db, q);
      const body = (
        <>
          <p>
            <a href="/admin">Admin Area</a>
          </p>
          <h1>Posts</h1>
          <form class="row" method="get" action="/admin/posts">
            <Field label="Search titles" name="q" value={q} />
            <Button label="Search" kind="plain" />
          </form>
          <ul class="post-list">
            {posts.map((p) => (
              <li>
                <a href={`/admin/posts/${p.number}`}>{p.title}</a>
                <div class="meta">
                  {p.type}
                  {p.switchedOff ? ", disabled" : ""}
                  {p.editingOff ? ", editing disabled" : ""}
                  {p.layersOff ? ", layering disabled" : ""}
                </div>
              </li>
            ))}
          </ul>
        </>
      );
      return screen(c, kit, "Posts", body);
    });

    router.get("/posts/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "admin.open")) return c.notFound();
      const post = await postById(kit.db, c.req.param("id"));
      if (post === null) return c.notFound();
      const master = allowed(actor, "posts.switch-off");
      const body = (
        <>
          <p>
            <a href="/admin/posts">Posts</a>
          </p>
          <h1>Edit {post.title}</h1>
          <p>
            <a href={`/posts/${post.number}`}>Open the post</a>
          </p>
          <form method="post" action={`/admin/posts/${post.number}`}>
            {master ? <Check label="Disabled" name="off" checked={post.switchedOff} /> : null}
            <Check label="Editing disabled" name="editing" checked={post.editingOff} />
            <Check label="Layering disabled" name="layers" checked={post.layersOff} />
            <Button label="Update Post" />
          </form>
        </>
      );
      return screen(c, kit, `Edit ${post.title}`, body);
    });

    router.post("/posts/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "posts.lock")) return c.notFound();
      const post = await postById(kit.db, c.req.param("id"));
      if (post === null) return c.notFound();
      const form = await c.req.parseBody();
      const yes = (k: string) => form[k] === "yes";
      const off = allowed(actor, "posts.switch-off") ? yes("off") : post.switchedOff;
      await setSwitches(kit.db, post.id, { off, editing: yes("editing"), layers: yes("layers") });
      const by = { personId: actor.personId, throughAssistant: false };
      await kit.events.emit("admin.post-switches", by, null, {
        postId: post.id,
        off,
        editing: yes("editing"),
        layers: yes("layers"),
      });
      return c.redirect(`/admin/posts/${post.number}`, 303);
    });
  },
};
