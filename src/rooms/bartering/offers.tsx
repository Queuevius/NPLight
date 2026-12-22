// Room 10: Bartering and time bank. The old site's Time Bank and Time Gigs (home time bank,
// gigs, transactions): people offer gigs paid in time credit, others accept them, and the
// person who offered one awards its credit to someone who worked on it. Everyone gets one
// credit when they join. Signed-in people only, as on the old site.
import type { Context } from "hono";
import type { Child } from "hono/jsx";
import type { Room } from "../../core/room-kit/offers.ts";
import { isId, newId, oldSiteId } from "../../core/ids/offers.ts";
import { actorOf, allowed } from "../../core/permissions/offers.ts";
import { cleanHtml, textOf } from "../../core/post-text/offers.ts";
import { NoPicture } from "../../theme/offers.tsx";
import { needsCheck, nameOf, screen } from "../accounts/offers.tsx";
import type { Database } from "../../core/db/offers.ts";
import { vyybeMeter } from "../reactions/offers.tsx";

type Gig = {
  id: string;
  person_id: string;
  title: string;
  area_tag: string;
  body: string;
  amount: number;
  status: string;
  disabled: boolean;
  created_at: Date;
};

const MAX_PICTURE_BYTES = 3 * 1024 * 1024;
const MAX_PICTURES = 10;

function text(form: Record<string, unknown>, key: string): string {
  const v = form[key];
  return typeof v === "string" ? v : "";
}

// A number the way the old site showed it: always with a decimal point, as 1.0 or 2.5.
export function shown(n: number): string {
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? r.toFixed(1) : String(r);
}

// The old site's day-month-year date.
function day(d: Date): string {
  const two = (n: number): string => String(n).padStart(2, "0");
  return `${two(d.getUTCDate())}-${two(d.getUTCMonth() + 1)}-${d.getUTCFullYear()}`;
}

// The time credit a person has left: what they were given, less what they gave, less what
// their open gigs (active or being worked on) have set aside. Never below nothing.
export async function creditOf(db: Database, personId: string): Promise<number> {
  const rows = await db.sql<{ got: number; gave: number; held: number }[]>`
    select
      coalesce((select sum(amount) from bartering_credits where recipient_id = ${personId}), 0)::float8 as got,
      coalesce((select sum(amount) from bartering_credits where actor_id = ${personId}), 0)::float8 as gave,
      coalesce((select sum(amount) from bartering_gigs where person_id = ${personId}
        and status in ('active', 'progress') and not disabled), 0)::float8 as held
  `;
  const r = rows[0];
  if (r === undefined) return 0;
  const left = Math.round((r.got - r.gave - r.held) * 10) / 10;
  return left < 0 ? 0 : left;
}

// A UserGig, as the old admin dashboard over the user_gigs join table showed it: which person
// accepted which gig, and when. This copy keeps those rows in bartering_workers.
export type AdminUserGig = {
  id: string;
  personId: string;
  user: string;
  gigId: string;
  gigTitle: string;
  at: Date;
};

// Every UserGig row, newest first, with the person's and the gig's names.
export async function adminUserGigs(db: Database): Promise<AdminUserGig[]> {
  const rows = await db.sql<{ gig_id: string; person_id: string; created_at: Date }[]>`
    select gig_id, person_id, created_at from bartering_workers order by created_at desc
  `;
  const out: AdminUserGig[] = [];
  for (const r of rows) {
    const g = await gigById(db, r.gig_id);
    out.push({
      id: `${r.gig_id}-${r.person_id}`,
      personId: r.person_id,
      user: (await nameOf(db, r.person_id)) ?? "",
      gigId: r.gig_id,
      gigTitle: g?.title ?? "",
      at: r.created_at,
    });
  }
  return out;
}

// One UserGig row by its id (gig id and person id joined by a dash).
export async function adminUserGig(db: Database, id: string): Promise<AdminUserGig | null> {
  const at = id.lastIndexOf("-");
  if (at < 0) return null;
  const gigId = id.slice(0, at);
  const personId = id.slice(at + 1);
  const rows = await db.sql<{ created_at: Date }[]>`
    select created_at from bartering_workers where gig_id = ${gigId} and person_id = ${personId}
  `;
  const r = rows[0];
  if (r === undefined) return null;
  const g = await gigById(db, gigId);
  return {
    id,
    personId,
    user: (await nameOf(db, personId)) ?? "",
    gigId,
    gigTitle: g?.title ?? "",
    at: r.created_at,
  };
}

// The admin Destroy on a UserGig row: the person is taken off the gig.
export async function adminDestroyUserGig(db: Database, id: string): Promise<boolean> {
  const at = id.lastIndexOf("-");
  if (at < 0) return false;
  const gigId = id.slice(0, at);
  const personId = id.slice(at + 1);
  const rows = await db.sql<{ gig_id: string }[]>`
    delete from bartering_workers where gig_id = ${gigId} and person_id = ${personId}
    returning gig_id
  `;
  return rows.length > 0;
}

async function gigById(db: Database, id: string): Promise<Gig | null> {
  if (!isId(id)) return null;
  const rows = await db.sql<Gig[]>`select * from bartering_gigs where id = ${id}`;
  return rows[0] ?? null;
}

// A gig as other rooms need it (the Vyybe Meter, tokens): its title, its page, who offered it
// and whether admins switched it off. Null when there is no such gig.
export async function gigHolder(
  db: Database,
  id: string,
): Promise<{
  id: string;
  title: string;
  address: string;
  ownerId: string;
  disabled: boolean;
} | null> {
  const gig = await gigById(db, id);
  if (gig === null) return null;
  return {
    id: gig.id,
    title: gig.title,
    address: `/bartering/gigs/${gig.id}`,
    ownerId: gig.person_id,
    disabled: gig.disabled,
  };
}

// The kind of picture file, read from its first bytes, or null when it is not JPEG or PNG.
function pictureType(bytes: Uint8Array): string | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47)
    return "image/png";
  return null;
}

// Typed words become gig text: each line kept, as the old site's text box made it.
function bodyFrom(typed: string): string {
  const safe = typed
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\r\n?/g, "\n")
    .trim();
  return safe === "" ? "" : cleanHtml(`<div>${safe.replace(/\n/g, "<br>")}</div>`);
}

function Note(props: { note: string | undefined }) {
  if (props.note === undefined || props.note === "") return null;
  return (
    <p class="notice" role="alert">
      {props.note.slice(0, 300)}
    </p>
  );
}

// The three buttons and the credit line on top of every Time Bank page.
function OfferButtons(props: { credit: number }) {
  return (
    <>
      <div class="offer-buttons">
        <a class="button button-grey" href="/bartering/gigs/new">
          Offer Time Gigs
        </a>{" "}
        <a class="button button-grey" href="/bartering/search">
          Search Time Gigs
        </a>{" "}
        <a class="button button-grey" href="/bartering/gigs">
          My Time Gigs
        </a>
      </div>
      <div class="block credit-left">
        <p>
          You have <strong>{shown(props.credit)}</strong> Credit Left
        </p>
      </div>
    </>
  );
}

function GigText(props: { html: string }) {
  return <div class="gig-text" dangerouslySetInnerHTML={{ __html: cleanHtml(props.html) }} />;
}

export const room: Room = {
  key: "bartering",
  mount(router, kit) {
    // Delete account: this room's share of what the person made goes.
    kit.events.on("accounts.deleted", async (event) => {
      const p = event.data["person"];
      if (typeof p !== "string") return;
      const gigs = await kit.db.sql<{ id: string }[]>`
        select id from bartering_gigs where person_id = ${p}
      `;
      for (const g of gigs) {
        for (const f of await kit.db.sql<{ file_key: string }[]>`
          select file_key from bartering_pictures where gig_id = ${g.id}
        `)
          await kit.files.remove(f.file_key);
        await kit.db.sql`delete from bartering_pictures where gig_id = ${g.id}`;
        await kit.db.sql`delete from bartering_workers where gig_id = ${g.id}`;
      }
      await kit.db.sql`delete from bartering_workers where person_id = ${p}`;
      await kit.db.sql`
        update bartering_gigs set title = '', body = '', disabled = true where person_id = ${p}
      `;
    });

    // The signed-in person, or null for a visitor (sent to Log in).
    const me = async (c: Context): Promise<string | null> => {
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null || !allowed(actor, "bartering.use")) return null;
      return actor.personId;
    };
    const page = async (c: Context, title: string, personId: string, body: Child) => {
      const credit = await creditOf(kit.db, personId);
      const all = (
        <div class="time-bank">
          <Note note={c.req.query("note")} />
          <OfferButtons credit={credit} />
          {body}
        </div>
      );
      return screen(c, kit, title, all, { bare: true });
    };
    const back = (c: Context, to: string, note: string) =>
      c.redirect(`${to}?note=${encodeURIComponent(note)}`, 303);
    const nameFor = async (personId: string): Promise<string> =>
      (await nameOf(kit.db, personId)) ?? "Someone";
    const workersOf = async (gigId: string): Promise<{ person_id: string; name: string }[]> => {
      const rows = await kit.db.sql<{ person_id: string }[]>`
        select person_id from bartering_workers where gig_id = ${gigId} order by created_at
      `;
      const out: { person_id: string; name: string }[] = [];
      for (const r of rows) out.push({ person_id: r.person_id, name: await nameFor(r.person_id) });
      return out;
    };
    const awardOf = async (gigId: string): Promise<{ recipient_id: string } | null> => {
      const rows = await kit.db.sql<{ recipient_id: string }[]>`
        select recipient_id from bartering_credits where gig_id = ${gigId} limit 1
      `;
      return rows[0] ?? null;
    };
    const picturesOf = async (gigId: string): Promise<string[]> => {
      const rows = await kit.db.sql<{ id: string }[]>`
        select id from bartering_pictures where gig_id = ${gigId} order by created_at, id
      `;
      return rows.map((r) => r.id);
    };
    const keepPictures = async (gigId: string, form: Record<string, unknown>): Promise<void> => {
      const raw = form["images"];
      const files = (Array.isArray(raw) ? raw : [raw]).filter(
        (f): f is File => f instanceof File && f.size > 0,
      );
      const have = (await picturesOf(gigId)).length;
      for (const [i, f] of files.entries()) {
        if (have + i >= MAX_PICTURES || f.size > MAX_PICTURE_BYTES) continue;
        const bytes = new Uint8Array(await f.arrayBuffer());
        const type = pictureType(bytes);
        if (type === null) continue;
        const id = newId();
        const key = `bartering/${gigId}/${id}`;
        await kit.files.put(key, { bytes, type });
        await kit.db.sql`
          insert into bartering_pictures (id, gig_id, file_key, file_type)
          values (${id}, ${gigId}, ${key}, ${type})
        `;
      }
    };

    // One free credit for everyone who joins, as the old site gave.
    kit.events.on("accounts.signed-up", async (event) => {
      const personId = event.actor.personId;
      if (personId === null) return;
      await kit.db.sql`
        insert into bartering_credits (id, recipient_id, actor_id, kind, amount)
        values (${newId()}, ${personId}, null, 'default', 1)
      `;
    });

    // The Time Bank (old /time_bank).
    router.get("/", async (c) => {
      const personId = await me(c);
      if (personId === null) return c.redirect("/accounts/sign-in", 303);
      return page(c, "Time Bank", personId, null);
    });

    // The old gigs/_list: each gig with Edit and Delete for the person who offered it, its
    // title, area tag, author, day, words and amount.
    const gigItems = async (gigs: Gig[], personId: string, here: string): Promise<Child[]> => {
      const items: Child[] = [];
      for (const g of gigs) {
        const mine = g.person_id === personId;
        items.push(
          <div class="block gig-item">
            {mine ? (
              <div class="gig-tools">
                <a class="button button-light text-main" href={`/bartering/gigs/${g.id}/edit`}>
                  Edit
                </a>
                <form
                  class="inline"
                  method="post"
                  action={`/bartering/gigs/${g.id}/delete`}
                  onsubmit="return confirm('Are you sure?')"
                >
                  <button class="button button-light text-danger" type="submit">
                    Delete
                  </button>
                </form>
              </div>
            ) : null}
            <h1>
              <a class="text-dark" href={`/bartering/gigs/${g.id}`}>
                {g.title}
              </a>
            </h1>
            <h5>
              <p>{g.area_tag}</p>
            </h5>
            <em>Author: {await nameFor(g.person_id)}</em>
            <br />
            <em>{day(g.created_at)}</em>
            <GigText html={g.body} />
            <p>{shown(g.amount)}</p>
            {await vyybeMeter(kit.db, "gig", g.id, personId, here)}
          </div>,
        );
      }
      return items;
    };

    // My Gigs: the gigs the person offered and the ones they accepted.
    router.get("/gigs", async (c) => {
      const personId = await me(c);
      if (personId === null) return c.redirect("/accounts/sign-in", 303);
      const gigs = await kit.db.sql<Gig[]>`
        select * from bartering_gigs where person_id = ${personId}
        union
        select g.* from bartering_gigs g join bartering_workers w on w.gig_id = g.id
          where w.person_id = ${personId}
        order by created_at
      `;
      const items = await gigItems(gigs, personId, "/bartering/gigs");
      const body = (
        <div class="gig-page">
          <h1 class="center">
            <b>My Gigs</b>
          </h1>
          {gigs.length === 0 ? (
            <h4 class="alert-box warning center">There are no gig created yet</h4>
          ) : null}
          {items}
        </div>
      );
      return page(c, "My Gigs", personId, body);
    });

    // The old /gigs/my_accepted page, as its code was written to show it (the old page itself
    // showed an error, its code having been switched off): My Gigs, the gigs the person
    // accepted to work on.
    router.get("/gigs/my-accepted", async (c) => {
      const personId = await me(c);
      if (personId === null) return c.redirect("/accounts/sign-in", 303);
      const gigs = await kit.db.sql<Gig[]>`
        select g.* from bartering_gigs g join bartering_workers w on w.gig_id = g.id
        where w.person_id = ${personId} order by g.created_at
      `;
      const body = (
        <div class="gig-page">
          <h1 class="center">
            <b>My Gigs</b>
          </h1>
          {gigs.length === 0 ? (
            <h4 class="alert-box warning center">You have not accepted any gig yet</h4>
          ) : null}
          {await gigItems(gigs, personId, "/bartering/gigs/my-accepted")}
        </div>
      );
      return page(c, "My Gigs", personId, body);
    });

    // The Add Gig and Edit Gig form.
    const form = (
      c: Context,
      personId: string,
      gig: Gig | null,
      typed: { title: string; area: string; body: string; amount: string },
      pictures: string[],
      problem: string,
    ) => {
      const action = gig === null ? "/bartering/gigs" : `/bartering/gigs/${gig.id}`;
      const body = (
        <div class="block gig-form">
          <h1 class="center">{gig === null ? "Add Gig" : "Edit Gig"}</h1>
          {problem === "" ? null : (
            <p class="notice warning" role="alert">
              {problem}
            </p>
          )}
          <form method="post" action={action} enctype="multipart/form-data">
            <div class="form-group">
              <input
                class="form-box"
                type="text"
                name="title"
                value={typed.title}
                placeholder="Title"
                aria-label="Title"
              />
            </div>
            <div class="form-group">
              <input
                class="form-box"
                type="text"
                name="area_tag"
                value={typed.area}
                placeholder="Area tag"
                aria-label="Area tag"
              />
            </div>
            <div class="form-group">
              <textarea class="form-box" name="body" rows={8} placeholder="Body" aria-label="Body">
                {typed.body}
              </textarea>
            </div>
            <div class="form-group">
              <input
                class="form-box"
                type="number"
                step="0.1"
                name="amount"
                value={typed.amount}
                placeholder="Amount"
                aria-label="Amount"
              />
            </div>
            <div class="form-group">
              <input
                type="file"
                name="images"
                multiple
                accept="image/jpeg, image/png"
                aria-label="Pictures"
              />
            </div>
            {pictures.length === 0 ? null : (
              <div class="gig-form-pictures">
                {pictures.map((p) => (
                  <img src={`/bartering/picture/${p}`} alt="" width="250" loading="lazy" />
                ))}
              </div>
            )}
            <div class="form-group">
              {gig === null ? null : (
                <button
                  class="as-link text-danger float-end"
                  type="submit"
                  formaction={`/bartering/gigs/${gig.id}/delete`}
                  onclick="return confirm('Are you sure?')"
                >
                  Destroy
                </button>
              )}
              <button class="button button-main" type="submit">
                {gig === null ? "Create Gig" : "Update Gig"}
              </button>
            </div>
          </form>
        </div>
      );
      return page(c, gig === null ? "Add Gig" : "Edit Gig", personId, body);
    };

    // What is wrong with a filled-in form, in the old site's words, or "" when nothing is.
    const problems = (
      typed: { title: string; area: string; body: string; amount: string },
      available: number,
    ): string => {
      const list: string[] = [];
      if (typed.title.trim() === "") list.push("Title can't be blank");
      if (typed.area.trim() === "") list.push("Area tag can't be blank");
      if (typed.body.trim() === "") list.push("Body can't be blank");
      const amount = Number(typed.amount);
      if (typed.amount.trim() === "" || !Number.isFinite(amount)) {
        list.push("Amount can't be blank");
        list.push("Amount can not be greater than available credit");
      } else if (amount > available) {
        list.push("Amount can not be greater than available credit");
      }
      return list.join(",");
    };
    const typedFrom = (f: Record<string, unknown>) => ({
      title: text(f, "title").slice(0, 200),
      area: text(f, "area_tag").slice(0, 100),
      body: text(f, "body").slice(0, 20000),
      amount: text(f, "amount").slice(0, 20),
    });
    const checked = async (s: string): Promise<string | null> => {
      if (s.trim() === "") return s;
      const r = await kit.doorIn.takeIn(s, "site");
      return r.ok ? r.text : null;
    };

    router.get("/gigs/new", async (c) => {
      const personId = await me(c);
      if (personId === null) return c.redirect("/accounts/sign-in", 303);
      if ((await creditOf(kit.db, personId)) <= 0)
        return back(c, "/bartering", "You dont have enough credit hours to Post a gig");
      return form(c, personId, null, { title: "", area: "", body: "", amount: "" }, [], "");
    });

    router.post("/gigs", async (c) => {
      const personId = await me(c);
      if (personId === null) return c.redirect("/accounts/sign-in", 303);
      // A first gig waits for the one-time check (it pops up on the Add Gig page).
      if (await needsCheck(kit, personId)) return c.redirect("/bartering/gigs/new", 303);
      const credit = await creditOf(kit.db, personId);
      if (credit <= 0)
        return back(c, "/bartering", "You dont have enough credit hours to Post a gig");
      const f = await c.req.parseBody({ all: true });
      const typed = typedFrom(f);
      const problem = problems(typed, credit);
      if (problem !== "") return form(c, personId, null, typed, [], problem);
      const title = await checked(typed.title);
      const area = await checked(typed.area);
      const words = await checked(typed.body);
      if (title === null || area === null || words === null)
        return form(c, personId, null, typed, [], "That uses a word this site does not allow.");
      const id = newId();
      await kit.db.sql`
        insert into bartering_gigs (id, person_id, title, area_tag, body, amount, status)
        values (${id}, ${personId}, ${title.trim()}, ${area.trim()}, ${bodyFrom(words)},
          ${Number(typed.amount)}, 'active')
      `;
      await keepPictures(id, f);
      await kit.events.emit("bartering.gig-created", { personId, throughAssistant: false }, null, {
        gigId: id,
      });
      return back(c, "/bartering/gigs", "Gig was successfully created.");
    });

    router.get("/gigs/:id", async (c) => {
      const personId = await me(c);
      if (personId === null) return c.redirect("/accounts/sign-in", 303);
      const gig = await gigById(kit.db, c.req.param("id"));
      if (gig === null) return c.notFound();
      if (gig.disabled) {
        const off = (
          <h4 class="alert-box warning center">
            This Page has been disabled by Admin, No activity is allowed
          </h4>
        );
        return page(c, gig.title, personId, off);
      }
      const mine = gig.person_id === personId;
      const workers = await workersOf(gig.id);
      const award = await awardOf(gig.id);
      const pictures = await picturesOf(gig.id);
      let status = "";
      if (award !== null) {
        if (gig.status === "progress") {
          const names = workers.map((w) => w.name).join(", ");
          status = names + (workers.length > 1 ? " are" : " is") + " currently working on this Gig";
        } else if (gig.status === "active") {
          status = "This Gig is currently Active and is available in Search";
        } else if (gig.status === "awarded") {
          status = "This Gig is awarded to " + (await nameFor(award.recipient_id));
        } else if (gig.status === "disable") {
          status = "This Gig has been disabled";
        }
      }
      const accepted = workers.some((w) => w.person_id === personId);
      const body = (
        <div class="gig-page">
          <h1 class="center">{gig.title}</h1>
          <div class="gig-head">
            <a class="button button-main" href="/bartering/gigs">
              Back
            </a>
            {mine ? (
              <div class="gig-tools">
                <a class="button button-light text-main" href={`/bartering/gigs/${gig.id}/edit`}>
                  Edit
                </a>
                {gig.status === "active" ? (
                  <form
                    class="inline"
                    method="post"
                    action={`/bartering/gigs/${gig.id}/disable`}
                    onsubmit="return confirm('Are you sure?')"
                  >
                    <button class="button button-light text-warning" type="submit">
                      Disable
                    </button>
                  </form>
                ) : null}
                <form
                  class="inline"
                  method="post"
                  action={`/bartering/gigs/${gig.id}/delete`}
                  onsubmit="return confirm('Are you sure?')"
                >
                  <button class="button button-light text-danger" type="submit">
                    Delete
                  </button>
                </form>
              </div>
            ) : null}
          </div>
          <div class="block">
            <div class="gig-top">
              <div>
                <h1>{gig.area_tag}</h1>
                <h5 class="text-info">Credits: {shown(gig.amount)}</h5>
              </div>
              <div class="gig-by">
                <em>Author: {await nameFor(gig.person_id)}</em>
                <br />
                <em>{day(gig.created_at)}</em>
              </div>
            </div>
            {gig.status === "pending" ? null : (
              <div class="gig-status">
                <div class="text-warning">{status}</div>
                <div class="pill pill-main">{gig.status}</div>
              </div>
            )}
            <GigText html={gig.body} />
            {pictures.length === 0 ? null : (
              <div class="gig-pictures">
                {pictures.map((p) => (
                  <img src={`/bartering/picture/${p}`} alt="" loading="lazy" />
                ))}
              </div>
            )}
            <div class="user-post-bar">
              {await vyybeMeter(kit.db, "gig", gig.id, personId, `/bartering/gigs/${gig.id}`)}
            </div>
            <div class="gig-actions">
              {award === null && !mine ? (
                accepted ? (
                  <button
                    type="button"
                    title="You have accepted this already"
                    class="button button-green"
                    disabled
                  >
                    Accept
                  </button>
                ) : (
                  <form class="inline" method="post" action={`/bartering/gigs/${gig.id}/accept`}>
                    <button class="button button-green" type="submit">
                      Accept
                    </button>
                  </form>
                )
              ) : null}
              {mine && award === null ? (
                workers.length === 0 ? (
                  <button
                    type="button"
                    title="No User accepted this Gig yet"
                    class="button button-main"
                    disabled
                  >
                    Award
                  </button>
                ) : (
                  <a class="button button-main" href={`/bartering/gigs/${gig.id}/award`}>
                    Award
                  </a>
                )
              ) : null}
            </div>
          </div>
        </div>
      );
      return page(c, gig.title, personId, body);
    });

    // The rest of a gig's buttons are for the person who offered it.
    const ownGig = async (
      c: Context,
      id = c.req.param("id") ?? "",
    ): Promise<{ personId: string; gig: Gig } | Response> => {
      const personId = await me(c);
      if (personId === null) return c.redirect("/accounts/sign-in", 303);
      const gig = await gigById(kit.db, id);
      if (gig === null) return c.notFound();
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "bartering.manage-own", { ownerId: gig.person_id, members: [] }))
        return back(c, `/bartering/gigs/${gig.id}`, "Only the person who offered this gig can.");
      return { personId, gig };
    };

    router.get("/gigs/:id/edit", async (c) => {
      const got = await ownGig(c);
      if (got instanceof Response) return got;
      const { personId, gig } = got;
      const typed = {
        title: gig.title,
        area: gig.area_tag,
        body: textOf(gig.body),
        amount: String(gig.amount),
      };
      return form(c, personId, gig, typed, await picturesOf(gig.id), "");
    });

    router.post("/gigs/:id", async (c) => {
      const got = await ownGig(c);
      if (got instanceof Response) return got;
      const { personId, gig } = got;
      const f = await c.req.parseBody({ all: true });
      const typed = typedFrom(f);
      const held = (gig.status === "active" || gig.status === "progress") && !gig.disabled;
      const available = (await creditOf(kit.db, personId)) + (held ? gig.amount : 0);
      const problem = problems(typed, available);
      const pictures = await picturesOf(gig.id);
      if (problem !== "") return form(c, personId, gig, typed, pictures, problem);
      const title = await checked(typed.title);
      const area = await checked(typed.area);
      const words = await checked(typed.body);
      if (title === null || area === null || words === null)
        return form(
          c,
          personId,
          gig,
          typed,
          pictures,
          "That uses a word this site does not allow.",
        );
      await kit.db.sql`
        update bartering_gigs set title = ${title.trim()}, area_tag = ${area.trim()},
          body = ${bodyFrom(words)}, amount = ${Number(typed.amount)}, updated_at = now()
        where id = ${gig.id}
      `;
      await keepPictures(gig.id, f);
      return back(c, "/bartering/gigs", "Gig was successfully updated.");
    });

    router.post("/gigs/:id/delete", async (c) => {
      const got = await ownGig(c);
      if (got instanceof Response) return got;
      const { gig } = got;
      for (const p of await kit.db.sql<{ file_key: string }[]>`
        select file_key from bartering_pictures where gig_id = ${gig.id}
      `)
        await kit.files.remove(p.file_key);
      await kit.db.sql`delete from bartering_pictures where gig_id = ${gig.id}`;
      await kit.db.sql`delete from bartering_workers where gig_id = ${gig.id}`;
      await kit.db.sql`delete from bartering_gigs where id = ${gig.id}`;
      return back(c, "/bartering/gigs", "Post was successfully destroyed.");
    });

    router.post("/gigs/:id/disable", async (c) => {
      const got = await ownGig(c);
      if (got instanceof Response) return got;
      const { gig } = got;
      await kit.db.sql`update bartering_gigs set status = 'disable' where id = ${gig.id}`;
      const said = "Gig is disabled and wont be available in search anymore.";
      return back(c, `/bartering/gigs/${gig.id}`, said);
    });

    router.post("/gigs/:id/accept", async (c) => {
      const personId = await me(c);
      if (personId === null) return c.redirect("/accounts/sign-in", 303);
      const gig = await gigById(kit.db, c.req.param("id"));
      if (gig === null) return c.notFound();
      const to = `/bartering/gigs/${gig.id}`;
      if (gig.person_id === personId || gig.disabled || (await awardOf(gig.id)) !== null)
        return back(c, to, "Your request could not be completed, please try again");
      await kit.db.sql`
        insert into bartering_workers (gig_id, person_id) values (${gig.id}, ${personId})
        on conflict do nothing
      `;
      await kit.db.sql`update bartering_gigs set status = 'progress' where id = ${gig.id}`;
      await kit.events.emit("bartering.gig-accepted", { personId, throughAssistant: false }, null, {
        gigId: gig.id,
        to: gig.person_id,
      });
      return back(c, to, "Gig Accepted successfully.");
    });

    router.get("/gigs/:id/award", (c) => awardPage(c, c.req.param("id")));

    // The old address of Award Time Gig, /transactions/award?gig_id= the old number.
    router.get("/award", (c) => {
      const id = (c.req.query("gig_id") ?? "").trim().slice(0, 40);
      return awardPage(c, /^\d+$/.test(id) ? oldSiteId("gig", id) : id);
    });

    const awardPage = async (c: Context, id: string) => {
      const got = await ownGig(c, id);
      if (got instanceof Response) return got;
      const { personId, gig } = got;
      const workers = await workersOf(gig.id);
      const body = (
        <div class="block gig-form">
          <h1 class="center">Award Time Gig</h1>
          {workers.length === 0 ? (
            <div class="alert-box warning">No users are currently working on this gig</div>
          ) : null}
          <form method="post" action={`/bartering/gigs/${gig.id}/award`}>
            <div class="form-group">
              <select class="form-box" name="recipient" required aria-label="Awardee">
                <option value="">Select Awardee</option>
                {workers.map((w) => (
                  <option value={w.person_id}>{w.name}</option>
                ))}
              </select>
            </div>
            <button class="button button-main" type="submit">
              Award
            </button>
            <a class="button button-link" href={`/bartering/gigs/${gig.id}`}>
              Cancel
            </a>
          </form>
        </div>
      );
      return page(c, "Award Time Gig", personId, body);
    };

    router.post("/gigs/:id/award", async (c) => {
      const got = await ownGig(c);
      if (got instanceof Response) return got;
      const { personId, gig } = got;
      const to = `/bartering/gigs/${gig.id}`;
      const f = await c.req.parseBody();
      const recipient = text(f, "recipient");
      const workers = await workersOf(gig.id);
      if (!workers.some((w) => w.person_id === recipient) || (await awardOf(gig.id)) !== null)
        return back(c, to, "This Gig can not be awarded.");
      await kit.db.sql`
        insert into bartering_credits (id, recipient_id, actor_id, kind, amount, gig_id)
        values (${newId()}, ${recipient}, ${personId}, 'gig', ${gig.amount}, ${gig.id})
      `;
      await kit.db.sql`update bartering_gigs set status = 'awarded' where id = ${gig.id}`;
      await kit.events.emit("bartering.gig-awarded", { personId, throughAssistant: false }, null, {
        gigId: gig.id,
        to: recipient,
      });
      return back(c, to, "Gig Awarded successfully.");
    });

    router.get("/search", async (c) => {
      const personId = await me(c);
      if (personId === null) return c.redirect("/accounts/sign-in", 303);
      const body = (
        <form class="gig-search" method="get" action="/bartering/search-results">
          <input
            class="form-box big"
            type="text"
            name="q"
            placeholder="Search"
            aria-label="Search"
          />
          <button class="button button-grey big" type="submit">
            Go
          </button>
        </form>
      );
      return page(c, "Search Time Gigs", personId, body);
    });

    router.get("/search-results", async (c) => {
      const personId = await me(c);
      if (personId === null) return c.redirect("/accounts/sign-in", 303);
      const q = (c.req.query("q") ?? "").slice(0, 200);
      const like = `%${q.replace(/[\\%_]/g, (m) => "\\" + m)}%`;
      const gigs = await kit.db.sql<Gig[]>`
        select * from bartering_gigs
        where status = 'active' and (title ilike ${like} or area_tag ilike ${like})
        order by created_at
      `;
      const items: Child[] = [];
      for (const g of gigs) {
        const pictures = await picturesOf(g.id);
        const last = pictures[pictures.length - 1];
        const words = textOf(g.body);
        items.push(
          <div class="block gig-result">
            <div class="gig-thumb">
              {last === undefined ? (
                <NoPicture />
              ) : (
                <img src={`/bartering/picture/${last}`} alt="" loading="lazy" />
              )}
            </div>
            <div>
              <h3>
                <a class="text-dark" href={`/bartering/gigs/${g.id}`}>
                  {g.title}
                </a>
              </h3>
              <p>{words.length > 300 ? words.slice(0, 297) + "..." : words}</p>
              <em class="meta">Author: {await nameFor(g.person_id)}</em>
              <br />
              <em class="meta">{day(g.created_at)}</em>
            </div>
          </div>,
        );
      }
      const body = (
        <div class="gig-page">
          <h1 class="center">
            <b>Search results</b>
          </h1>
          <h5 class="alert-box info center">
            {gigs.length} results found for "{q}"
          </h5>
          {items}
        </div>
      );
      return page(c, "Search results", personId, body);
    });

    router.get("/picture/:id", async (c) => {
      const personId = await me(c);
      if (personId === null) return c.notFound();
      const id = c.req.param("id");
      if (!isId(id)) return c.notFound();
      const rows = await kit.db.sql<{ file_key: string }[]>`
        select file_key from bartering_pictures where id = ${id}
      `;
      const row = rows[0];
      if (row === undefined) return c.notFound();
      const file = await kit.files.get(row.file_key);
      if (file === null) return c.notFound();
      return c.body(new Uint8Array(file.bytes), 200, {
        "content-type": file.type,
        "cache-control": "private, max-age=86400",
      });
    });
  },
};

// A gig as the admin Gigs list (the old dashboards/gig) shows it, with the people working it.
export type AdminGig = {
  id: string;
  personId: string;
  title: string;
  areaTag: string;
  body: string;
  amount: number;
  status: string;
  disabled: boolean;
  createdAt: Date;
  updatedAt: Date;
  workerIds: string[];
};

// Every gig, newest first (or just one by its ID). At most 100000.
export async function adminGigs(db: Database, id: string | null = null): Promise<AdminGig[]> {
  if (id !== null && !isId(id)) return [];
  const one = id === null ? db.sql`` : db.sql`where g.id = ${id}`;
  const rows = await db.sql<
    {
      id: string;
      person_id: string;
      title: string;
      area_tag: string;
      body: string;
      amount: number;
      status: string;
      disabled: boolean;
      created_at: Date;
      updated_at: Date;
      workers: string[] | null;
    }[]
  >`
    select g.id, g.person_id, g.title, g.area_tag, g.body, g.amount, g.status, g.disabled,
      g.created_at, g.updated_at,
      (select array_agg(w.person_id order by w.created_at) from bartering_workers w
        where w.gig_id = g.id) as workers
    from bartering_gigs g ${one}
    order by g.created_at desc, g.id limit 100000
  `;
  return rows.map((r) => ({
    id: r.id,
    personId: r.person_id,
    title: r.title,
    areaTag: r.area_tag,
    body: r.body,
    amount: Number(r.amount),
    status: r.status,
    disabled: r.disabled,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    workerIds: r.workers ?? [],
  }));
}

// The admin Destroy on a gig: the gig goes, with its pictures and the people working it, as
// when its owner deletes it.
export async function adminDestroyGig(db: Database, id: string): Promise<boolean> {
  if (!isId(id)) return false;
  await db.sql`delete from bartering_pictures where gig_id = ${id}`;
  await db.sql`delete from bartering_workers where gig_id = ${id}`;
  const rows = await db.sql<{ id: string }[]>`
    delete from bartering_gigs where id = ${id} returning id
  `;
  return rows.length > 0;
}

// Gigs written or changed since a time, for the AI check (phone-alerts).
export async function gigsSince(db: Database, after: Date) {
  const rows = await db.sql<
    { id: string; person_id: string; title: string; body: string; at: Date }[]
  >`
    select id, person_id, title, body, updated_at as at from bartering_gigs
    where updated_at > ${after} and not disabled order by updated_at, id limit 100`;
  return rows.map((r) => ({
    id: `gig-${r.id}`,
    personId: r.person_id,
    text: `${r.title}\n\n${r.body}`,
    link: `/bartering/gigs/${r.id}`,
    at: r.at,
  }));
}
