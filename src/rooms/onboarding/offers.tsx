// Room 17: Onboarding and help. The old Tutorials page (profile/tutorials): every tutorial the
// site's admins wrote, each a heading that opens to show its text. Old address: /user_tutorials.
// Each tutorial also pops up once for each person on the page its link names, and the master
// admins write them on the old admin Tutorials pages.
import type { Context } from "hono";
import type { Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { isId, newId } from "../../core/ids/offers.ts";
import { actorOf, allowed } from "../../core/permissions/offers.ts";
import { Check, Field, Icon } from "../../theme/offers.tsx";
import { toPostHtml } from "../../core/post-text/offers.ts";
import { personScreen } from "../messages/offers.tsx";
import { screen } from "../accounts/offers.tsx";
import { PostText, PostTextBox } from "../posts/offers.tsx";

type Tutorial = { id: string; link: string; content: string; show: boolean; at: Date };

// A link as typed, made into a page address: "/problems", "problems" and "/problems/" all mean
// the same page. The old site's links were "controller/action" names, which read the same way.
function addressOf(link: string): string {
  const a = link.trim().split(/[?#]/)[0] ?? "";
  return ("/" + a.replace(/^\/+|\/+$/g, "")).toLowerCase();
}

// The tutorial to pop up for this person on a page, or null: one that is on, whose link is
// this page (by its address here or its needpedia.org address), not seen since it last changed.
export async function tutorialFor(
  db: Database,
  personId: string,
  addresses: string[],
): Promise<{ id: string; content: string } | null> {
  const want = [...new Set(addresses.filter((a) => a !== "").map(addressOf))];
  if (want.length === 0) return null;
  const rows = await db.sql<{ id: string; link: string; content: string }[]>`
    select t.id, t.link, t.content from onboarding_tutorials t
    where t.show and not exists (
      select 1 from onboarding_seen s
      where s.tutorial_id = t.id and s.person_id = ${personId} and s.seen_at >= t.updated_at)
    order by t.at desc, t.id desc limit 500
  `;
  const hit = rows.find((r) => want.includes(addressOf(r.link)));
  return hit === undefined ? null : { id: hit.id, content: hit.content };
}

// The old pop-up: open as the page loads, big words, a close cross. Closing it marks it seen.
export function TutorialPopUp(props: { id: string; content: string; back: string }) {
  return (
    <div class="modal tutorial-pop-up" id="tutorialModal" role="dialog" aria-label="Tutorial">
      <div class="modal-dialog">
        <form
          class="tutorial-close"
          method="post"
          action={`/onboarding/tutorials/${props.id}/seen`}
        >
          <input type="hidden" name="back" value={props.back} />
          <button class="modal-close as-link" type="submit" aria-label="Close" title="Close">
            &times;
          </button>
        </form>
        <div
          class="modal-body tutorial-big post-text"
          dangerouslySetInnerHTML={{ __html: toPostHtml(props.content) }}
        />
      </div>
    </div>
  );
}

// Only an address on this site, never somewhere else.
function local(address: string): string {
  return address.startsWith("/") && !address.startsWith("//") ? address : "/posts";
}

function text(form: Record<string, unknown>, key: string): string {
  const v = form[key];
  return typeof v === "string" ? v : "";
}

export const room: Room = {
  key: "onboarding",
  mount(router, kit) {
    // Delete account: this room's share of what the person made goes.
    kit.events.on("accounts.deleted", async (event) => {
      const p = event.data["person"];
      if (typeof p !== "string") return;
      await kit.db.sql`delete from onboarding_seen where person_id = ${p}`;
    });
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

    // Closing the pop-up: this person has seen it, until an admin changes it.
    router.post("/tutorials/:id/seen", async (c) => {
      const me = (await actorOf(kit.db, c)).personId;
      const form = await c.req.parseBody();
      const back = local(text(form, "back"));
      const id = c.req.param("id");
      if (me === null || !isId(id)) return c.redirect(back, 303);
      await kit.db.sql`
        insert into onboarding_seen (person_id, tutorial_id) values (${me}, ${id})
        on conflict (person_id, tutorial_id) do nothing
      `;
      await kit.db.sql`
        update onboarding_seen set seen_at = clock_timestamp()
        where person_id = ${me} and tutorial_id = ${id}
      `;
      return c.redirect(back, 303);
    });

    // The old master admin Tutorials list: Id, Content, Link, Show, with New, Edit and Destroy.
    const tutorials = async (): Promise<Tutorial[]> =>
      kit.db.sql<Tutorial[]>`
        select id, link, content, show, at from onboarding_tutorials order by at desc, id limit 500
      `;
    const may = async (c: Context) => allowed(await actorOf(kit.db, c), "onboarding.write");
    const short = (id: string) => id.slice(-6);
    const words = (html: string) => {
      const plain = html
        .replace(/<[^>]*>/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      return plain.length > 50 ? plain.slice(0, 50) + "..." : plain;
    };
    const Form = (props: { t: Tutorial | null }) => (
      <form
        method="post"
        action={props.t === null ? "/onboarding/admin" : `/onboarding/admin/${props.t.id}`}
      >
        <label>Content</label>
        <PostTextBox html={props.t?.content ?? ""} />
        <Field label="Link" name="link" value={props.t?.link ?? ""} />
        <p class="meta">
          The page it pops up on, such as /problems or /wall (needpedia.org addresses work).
        </p>
        <Check label="Show" name="show" checked={props.t === null ? true : props.t.show} />
        <button class="button button-main" type="submit">
          {props.t === null ? "Create Tutorial" : "Update Tutorial"}
        </button>
      </form>
    );

    router.get("/admin", async (c) => {
      if (!(await may(c))) return c.notFound();
      const rows = await tutorials();
      const note = c.req.query("note");
      const body = (
        <>
          <p>
            <a href="/admin">Admin Area</a>
          </p>
          {note === undefined ? null : <p class="notice">{note.slice(0, 200)}</p>}
          <div class="admin-head">
            <h1>Tutorials</h1>
            <a class="button button-main" href="/onboarding/admin/new">
              New tutorial
            </a>
          </div>
          <table class="old-table admin-table">
            <thead>
              <tr>
                <th>Id</th>
                <th>Content</th>
                <th>Link</th>
                <th>Show</th>
                <th></th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((t) => (
                <tr>
                  <td>{short(t.id)}</td>
                  <td>{words(toPostHtml(t.content))}</td>
                  <td>{t.link}</td>
                  <td>{t.show ? "true" : "false"}</td>
                  <td>
                    <a href={`/onboarding/admin/${t.id}/edit`}>Edit</a>
                  </td>
                  <td>
                    <form
                      method="post"
                      action={`/onboarding/admin/${t.id}/destroy`}
                      onsubmit="return confirm('Are you sure?')"
                    >
                      <button class="as-link admin-danger" type="submit">
                        Destroy
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      );
      return screen(c, kit, "Tutorials", body);
    });

    router.get("/admin/new", async (c) => {
      if (!(await may(c))) return c.notFound();
      const body = (
        <>
          <p>
            <a href="/onboarding/admin">Tutorials</a>
          </p>
          <h1>New Tutorial</h1>
          <Form t={null} />
        </>
      );
      return screen(c, kit, "New Tutorial", body);
    });

    router.get("/admin/:id/edit", async (c) => {
      if (!(await may(c))) return c.notFound();
      const t = (await tutorials()).find((r) => r.id === c.req.param("id"));
      if (t === undefined) return c.notFound();
      const body = (
        <>
          <p>
            <a href="/onboarding/admin">Tutorials</a>
          </p>
          <h1>Edit Tutorial #{short(t.id)}</h1>
          <Form t={t} />
          <h5>Preview</h5>
          <PostText html={toPostHtml(t.content)} />
        </>
      );
      return screen(c, kit, "Edit Tutorial", body);
    });

    // Saves a new tutorial, or changes one (which shows it to everyone again).
    const save = async (c: Context, id: string | null) => {
      if (!(await may(c))) return c.notFound();
      const form = await c.req.parseBody();
      const raw = text(form, "body").trim();
      const link = text(form, "link").trim().slice(0, 300);
      const back = (note: string) =>
        c.redirect(`/onboarding/admin?note=${encodeURIComponent(note)}`, 303);
      if (raw === "" || link === "") return back("Content and Link can't be blank");
      const checked = await kit.doorIn.takeIn(raw, "site");
      if (!checked.ok) return back("That content is not allowed.");
      const content = toPostHtml(checked.text);
      const show = form["show"] !== undefined && form["show"] !== "";
      if (id === null) {
        await kit.db.sql`
          insert into onboarding_tutorials (id, link, content, show)
          values (${newId()}, ${link}, ${content}, ${show})
        `;
        return back("Tutorial was successfully created.");
      }
      await kit.db.sql`
        update onboarding_tutorials
        set link = ${link}, content = ${content}, show = ${show}, updated_at = clock_timestamp()
        where id = ${id}
      `;
      return back("Tutorial was successfully updated.");
    };
    router.post("/admin", (c) => save(c, null));
    router.post("/admin/:id", (c) => {
      const id = c.req.param("id");
      return isId(id) ? save(c, id) : c.notFound();
    });

    router.post("/admin/:id/destroy", async (c) => {
      if (!(await may(c))) return c.notFound();
      const id = c.req.param("id");
      if (!isId(id)) return c.notFound();
      await kit.db.sql`delete from onboarding_seen where tutorial_id = ${id}`;
      await kit.db.sql`delete from onboarding_tutorials where id = ${id}`;
      return c.redirect(
        `/onboarding/admin?note=${encodeURIComponent("Tutorial was successfully destroyed.")}`,
        303,
      );
    });
  },
};
