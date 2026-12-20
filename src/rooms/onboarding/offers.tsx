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

// ---- Tours: a tutorial as a series of pages, each with words the AI helper says there. ----

export type TourStep = { address: string; words: string };
export type OnTour = {
  tourId: string;
  title: string;
  n: number;
  total: number;
  address: string;
  words: string;
  // When the person reached this step.
  since: Date;
};

// The most steps a tour has, and the longest words for one step.
const MAX_STEPS = 15;
const MAX_WORDS = 1500;

// The site's main pages, by the addresses people know, for the AI helper making tours.
export const SITE_PAGES: [string, string][] = [
  ["/posts", "Home: search posts (Subjects, Problems, Ideas and more) and #tags"],
  ["/posts/new", "Write a post: a Subject, Problem, Idea, Have, Want, Quick Share and others"],
  ["/geo_maxing_posts", "The world map: ideas pinned to places (geomaxing)"],
  ["/wall", "Your Wall: your profile, your posts, posts you liked"],
  ["/feed", "Your Feed: posts from friends and what you follow"],
  ["/friends", "Your friends"],
  ["/friend_request", "Friend requests to answer"],
  ["/conversations", "Messages with other people"],
  ["/about", "Your About details: about you, location, profile picture"],
  ["/pictures", "Your picture album"],
  ["/impacts", "Impacts: badges for what you've done"],
  ["/posts/have", "Things you have to offer (Have posts)"],
  ["/posts/want", "Things you want (Want posts)"],
  ["/tracking", "Posts you track, to hear when they change"],
  ["/debate_tokens", "Your debate tokens: arguments you added inside posts"],
  ["/question_tokens", "Your question tokens: questions you added inside posts"],
  ["/note_tokens", "Your note tokens: notes you added inside posts"],
  ["/Settings", "Settings: your updates, time zone, name, email, password, devices"],
  ["/notifications", "Notifications"],
  ["/groups", "Find groups, ask to join, flag a group"],
  ["/groups/new", "Start a new group"],
  ["/time_bank", "Time Bank: trade time with others"],
  ["/gigs", "Time gigs: jobs people offer for time credit"],
  ["/gigs/new", "Offer a time gig"],
  ["/ai", "The AI helper's full page with past chats"],
  ["/tutorials", "Find tours like this one"],
];

// What the AI helper is told about making tours, added to its instructions for signed-in people.
export function tourHow(saved: { id: string; title: string }[] = []): string {
  const pages = SITE_PAGES.map(([a, d]) => `${a} - ${d}`).join("\n");
  const kept = saved.map((t) => `${t.id} - ${t.title}`).join("\n");
  const reuse =
    kept === ""
      ? ""
      : "\nTours already saved (id - title). If one fits what the person asked, don't make a new" +
        " one: put [[USE TOUR id]] in your answer instead, which costs nothing.\n" +
        kept;
  return (
    "\n\nYou can make the person a guided tour of Needpedia when they ask how to do something or" +
    " ask for a tutorial. They then move from page to page, and on each page you say that step's" +
    " words beside it. To make one, put this in your answer exactly, one step a line:\n" +
    "[[TOUR Title of the tour]]\n/address | What to look at or do on this page, in a few plain" +
    " sentences.\n/another-address | The next step's words.\n[[/TOUR]]\n" +
    `Use at most ${MAX_STEPS} steps, and only these pages (a post's own page is /posts/NUMBER):\n` +
    pages +
    "\nOutside the tour block, say one short line that the tour is ready to start." +
    " A new tour is saved so others can use it later. If it fits only this person, so nobody" +
    " else would ever use it, start it with [[TOUR-ONLY-ME Title]] instead and it is not kept" +
    " for others." +
    reuse
  );
}

// Tours anyone may start again: the posted ones and those the helper saved for everyone.
export async function savedTours(db: Database): Promise<{ id: string; title: string }[]> {
  return await db.sql<{ id: string; title: string }[]>`
    select id, title from onboarding_tours
    where listed or (made_by = 'ai' and person_id is null)
    order by at desc limit 40
  `;
}

// A saved tour the helper named with [[USE TOUR id]], and the answer without the mark.
export async function reusedTour(
  db: Database,
  answer: string,
): Promise<{ id: string; title: string; rest: string } | null> {
  const m = /\[\[USE TOUR ([0-9a-z]{26})\]\]/.exec(answer);
  if (m === null) return null;
  const found = (await savedTours(db)).find((t) => t.id === m[1]);
  if (found === undefined) return null;
  const rest = (answer.slice(0, m.index) + answer.slice(m.index + m[0].length)).trim();
  return { id: found.id, title: found.title, rest };
}

// Steps from lines of "address | words". Bad lines are left out.
export function stepsFrom(lines: string): TourStep[] {
  const out: TourStep[] = [];
  for (const line of lines.split("\n")) {
    const at = line.indexOf("|");
    const address = (at < 0 ? line : line.slice(0, at)).trim();
    const words = at < 0 ? "" : line.slice(at + 1).trim();
    if (!address.startsWith("/") || address.startsWith("//") || address.length > 300) continue;
    if (/\s/.test(address)) continue;
    out.push({ address, words: words.slice(0, MAX_WORDS) });
    if (out.length >= MAX_STEPS) break;
  }
  return out;
}

// A tour the AI helper wrote in its answer, and the answer without it; null when it wrote none.
export function tourFromAnswer(
  answer: string,
): { title: string; steps: TourStep[]; rest: string; onlyMe: boolean } | null {
  const m = /\[\[TOUR(-ONLY-ME)?([^\]]*)\]\]([\s\S]*?)\[\[\/TOUR\]\]/.exec(answer);
  if (m === null) return null;
  const steps = stepsFrom(m[3] ?? "");
  if (steps.length === 0) return null;
  const title = (m[2] ?? "").trim().slice(0, 150) || "Your tour";
  const rest = (answer.slice(0, m.index) + answer.slice(m.index + m[0].length)).trim();
  return { title, steps, rest, onlyMe: m[1] !== undefined };
}

// Saves a tour. The AI helper's tours are unlisted: kept for everyone to reuse, or with
// TOUR-ONLY-ME only for the person who asked.
export async function makeTour(
  db: Database,
  t: { title: string; steps: TourStep[]; listed: boolean; personId: string | null; madeBy: string },
): Promise<string> {
  const id = newId();
  await db.sql`
    insert into onboarding_tours (id, title, listed, person_id, made_by)
    values (${id}, ${t.title}, ${t.listed}, ${t.personId}, ${t.madeBy})
  `;
  for (const [i, st] of t.steps.entries()) {
    await db.sql`
      insert into onboarding_tour_steps (tour_id, n, address, words)
      values (${id}, ${i + 1}, ${st.address}, ${st.words})
    `;
  }
  return id;
}

// The step of the tour a person is on now, or null when they are on none.
export async function tourStepFor(db: Database, personId: string): Promise<OnTour | null> {
  const rows = await db.sql<
    {
      tour_id: string;
      title: string;
      n: number;
      total: number;
      address: string;
      words: string;
      since: Date;
    }[]
  >`
    select o.tour_id, t.title, s.n, s.address, s.words, o.since,
      (select count(*)::int from onboarding_tour_steps a where a.tour_id = o.tour_id) as total
    from onboarding_on_tour o
      join onboarding_tours t on t.id = o.tour_id
      join onboarding_tour_steps s on s.tour_id = o.tour_id and s.n = o.step
    where o.person_id = ${personId}
  `;
  const r = rows[0];
  return r === undefined
    ? null
    : {
        tourId: r.tour_id,
        title: r.title,
        n: r.n,
        total: r.total,
        address: r.address,
        words: r.words,
        since: r.since,
      };
}

// What the AI helper is told about the step the person is on, so it can explain it.
export function tourContext(step: OnTour | null): string {
  if (step === null) return "";
  return (
    `\n\nThe person is on your guided tour "${step.title}", step ${step.n} of ${step.total}, ` +
    `on the page ${step.address}. You told them: ${step.words}\nHelp them with this step; if they ask for another page, ` +
    "take them there (the tour ends)."
  );
}

// The panel beside every page while someone is on a tour: the AI helper's chat, which says the
// step's words, with Back, Next and End tour.
export function TourPanel(props: { step: OnTour; here: string }) {
  const s = props.step;
  const away = props.here !== s.address.split("?")[0];
  // LNP46: the panel folds down to its title bar (Hide / Show), shows how far along the tour
  // is, and a one-page trip (Yvonne's Take me there) has just Close, no step count.
  const one = s.total === 1;
  return (
    <aside class="tour-panel" aria-label="Tour">
      <details class="tour-fold" open>
        <summary class="tour-head">
          <b>{s.title}</b>
          {one ? null : (
            <span class="meta">
              Step {s.n} of {s.total}
            </span>
          )}
          <span class="tour-toggle">
            <span class="tour-hide">Hide</span>
            <span class="tour-show">Show</span>
          </span>
        </summary>
        {one ? null : (
          <progress class="tour-progress" value={s.n} max={s.total}>
            Step {s.n} of {s.total}
          </progress>
        )}
        <div class="tour-buttons">
          {s.n > 1 ? (
            <form method="post" action="/onboarding/tour/back">
              <button class="button button-plain" type="submit">
                Back
              </button>
            </form>
          ) : null}
          {away ? (
            <a class="button button-main" href={s.address}>
              Go to this step
            </a>
          ) : null}
          <form method="post" action="/onboarding/tour/next">
            <button class="button button-main" type="submit">
              {s.n < s.total ? "Next" : one ? "Close" : "Finish"}
            </button>
          </form>
          {one ? null : (
            <form method="post" action="/onboarding/tour/end">
              <button class="as-link text-danger" type="submit">
                End tour
              </button>
            </form>
          )}
        </div>
        <iframe class="tour-chat" src="/assistants/chat?sidebar=false#end" title="AI helper" />
      </details>
    </aside>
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
      await kit.db.sql`delete from onboarding_on_tour where person_id = ${p}`;
      await kit.db.sql`delete from onboarding_tours where person_id = ${p}`;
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
          {props.t === null ? "Create Pop-up" : "Update Pop-up"}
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
            <a href="/master_admin">Master Admin Area</a>
          </p>
          {note === undefined ? null : <p class="notice">{note.slice(0, 200)}</p>}
          <div class="admin-head">
            <h1>Pop-ups</h1>
            <a class="button button-main" href="/admin/pop-ups/new">
              New pop-up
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
                    <a href={`/admin/pop-ups/${t.id}/edit`}>Edit</a>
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
      return screen(c, kit, "Pop-ups", body);
    });

    router.get("/admin/new", async (c) => {
      if (!(await may(c))) return c.notFound();
      const body = (
        <>
          <p>
            <a href="/admin/pop-ups">Pop-ups</a>
          </p>
          <h1>New Pop-up</h1>
          <Form t={null} />
        </>
      );
      return screen(c, kit, "New Pop-up", body);
    });

    router.get("/admin/:id/edit", async (c) => {
      if (!(await may(c))) return c.notFound();
      const t = (await tutorials()).find((r) => r.id === c.req.param("id"));
      if (t === undefined) return c.notFound();
      const body = (
        <>
          <p>
            <a href="/admin/pop-ups">Pop-ups</a>
          </p>
          <h1>Edit Pop-up #{short(t.id)}</h1>
          <Form t={t} />
          <h5>Preview</h5>
          <PostText html={toPostHtml(t.content)} />
        </>
      );
      return screen(c, kit, "Edit Pop-up", body);
    });

    // Saves a new tutorial, or changes one (which shows it to everyone again).
    const save = async (c: Context, id: string | null) => {
      if (!(await may(c))) return c.notFound();
      const form = await c.req.parseBody();
      const raw = text(form, "body").trim();
      const link = text(form, "link").trim().slice(0, 300);
      const back = (note: string) =>
        c.redirect(`/admin/pop-ups?note=${encodeURIComponent(note)}`, 303);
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
        return back("Pop-up was successfully created.");
      }
      await kit.db.sql`
        update onboarding_tutorials
        set link = ${link}, content = ${content}, show = ${show}, updated_at = clock_timestamp()
        where id = ${id}
      `;
      return back("Pop-up was successfully updated.");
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
        `/admin/pop-ups?note=${encodeURIComponent("Pop-up was successfully destroyed.")}`,
        303,
      );
    });

    // ---- Tours ----
    // Find a tour: every listed tour, and the ones the AI helper made for you, with Start.
    router.get("/tours", async (c) => {
      const me = (await actorOf(kit.db, c)).personId;
      const q = (c.req.query("q") ?? "").trim().slice(0, 100);
      const like = `%${q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
      const rows = await kit.db.sql<
        { id: string; title: string; listed: boolean; steps: number; first: string }[]
      >`
        select t.id, t.title, t.listed,
          (select count(*)::int from onboarding_tour_steps s where s.tour_id = t.id) as steps,
          coalesce((select s.words from onboarding_tour_steps s where s.tour_id = t.id and s.n = 1), '')
            as first
        from onboarding_tours t
        where t.listed
          and (${q} = '' or t.title ilike ${like} or exists (
            select 1 from onboarding_tour_steps s where s.tour_id = t.id and s.words ilike ${like}))
        order by t.at desc limit 200
      `;
      const Row = (t: (typeof rows)[number]) => (
        <li class="tour-item">
          <div>
            <b>{t.title}</b> <span class="meta">({t.steps} steps)</span>
            <div class="meta">{t.first.length > 160 ? t.first.slice(0, 160) + "..." : t.first}</div>
          </div>
          {me === null ? (
            <a class="button button-plain" href="/accounts/sign-in">
              Log in to start
            </a>
          ) : (
            <form method="post" action={`/onboarding/tours/${t.id}/start`}>
              <button class="button button-main" type="submit">
                Start
              </button>
            </form>
          )}
        </li>
      );
      const listed = rows;
      const body = (
        <div class="tours-page">
          <h1>Tutorials</h1>
          <p>
            Each tutorial walks you around Needpedia page by page, with the AI helper beside you
            explaining. Can't find one? Ask the AI helper (the assistant button at the top) for any
            tutorial you want, and it will make one for you.
          </p>
          <form class="search" method="get" action="/tutorials">
            <input
              name="q"
              type="search"
              value={q}
              placeholder="Search tutorials"
              aria-label="Search tutorials"
            />
            <button class="button button-main" type="submit">
              Search
            </button>
          </form>
          <h4>Tutorials</h4>
          {listed.length === 0 ? (
            <p class="meta">{q === "" ? "No tutorials yet." : "No tutorials match."}</p>
          ) : (
            <ul class="tour-list">{listed.map(Row)}</ul>
          )}
        </div>
      );
      return screen(c, kit, "Tutorials", body);
    });

    // Each step's words go into the person's usual chat with the AI helper, as the helper
    // saying them (the assistants room listens for this).
    const say = async (personId: string, step: OnTour | null) => {
      if (step === null) return;
      await kit.events.emit("onboarding.tour-step", { personId, throughAssistant: false }, null, {
        title: step.title,
        n: step.n,
        total: step.total,
        words: step.words,
      });
    };

    // Start a tour: step 1, on its page.
    router.post("/tours/:id/start", async (c) => {
      const me = (await actorOf(kit.db, c)).personId;
      if (me === null) return c.redirect("/accounts/sign-in", 303);
      const id = c.req.param("id");
      if (!isId(id)) return c.notFound();
      const ok = await kit.db.sql`
        select 1 from onboarding_tours
        where id = ${id} and (listed or person_id = ${me} or (made_by = 'ai' and person_id is null))
      `;
      const trying =
        (await may(c)) &&
        (
          await kit.db.sql`
        select 1 from onboarding_tours where id = ${id} and made_by = 'admin'
      `
        ).length > 0;
      if (ok.length === 0 && !trying) return c.notFound();
      await kit.db.sql`delete from onboarding_on_tour where person_id = ${me}`;
      await kit.db
        .sql`insert into onboarding_on_tour (person_id, tour_id, step) values (${me}, ${id}, 1)`;
      const step = await tourStepFor(kit.db, me);
      await say(me, step);
      return c.redirect(step === null ? "/tutorials" : local(step.address), 303);
    });

    // Back, Next (Finish on the last step) and End tour.
    const move = async (c: Context, by: number) => {
      const me = (await actorOf(kit.db, c)).personId;
      if (me === null) return c.redirect("/accounts/sign-in", 303);
      const now = await tourStepFor(kit.db, me);
      if (now === null) return c.redirect("/tutorials", 303);
      const to = now.n + by;
      if (to > now.total) {
        await kit.db.sql`delete from onboarding_on_tour where person_id = ${me}`;
        // A one-page trip (LNP45b, Yvonne's Take me there) ends where they are.
        if (now.total === 1) return c.redirect(local(now.address), 303);
        return c.redirect(`/tutorials?done=1`, 303);
      }
      await kit.db.sql`
        update onboarding_on_tour set step = ${Math.max(1, to)}, since = clock_timestamp()
        where person_id = ${me}
      `;
      const step = await tourStepFor(kit.db, me);
      await say(me, step);
      return c.redirect(step === null ? "/tutorials" : local(step.address), 303);
    };
    router.post("/tour/next", (c) => move(c, 1));
    router.post("/tour/back", (c) => move(c, -1));
    router.post("/tour/end", async (c) => {
      const me = (await actorOf(kit.db, c)).personId;
      if (me !== null) await kit.db.sql`delete from onboarding_on_tour where person_id = ${me}`;
      return c.redirect("/tutorials", 303);
    });

    // The admins' Tutorials (/admin/tutorials): tutorials they write, or have the AI draft, try,
    // change, then post on /tutorials. One step a line: address | words.
    const adminTours = async () =>
      kit.db.sql<{ id: string; title: string; listed: boolean; steps: string }[]>`
        select t.id, t.title, t.listed,
          coalesce((select string_agg(s.address || ' | ' || s.words, E'\n' order by s.n)
            from onboarding_tour_steps s where s.tour_id = t.id), '') as steps
        from onboarding_tours t where t.made_by = 'admin' order by t.at desc limit 500
      `;
    const ADMIN = "/admin/tutorials";
    const TryIt = (props: { id: string }) => (
      <form method="post" action={`/onboarding/tours/${props.id}/start`}>
        <button class="button button-plain" type="submit">
          Try it
        </button>
      </form>
    );
    const TourForm = (props: {
      t: { id: string; title: string; listed: boolean; steps: string } | null;
    }) => (
      <form
        method="post"
        action={
          props.t === null ? "/onboarding/tours/admin" : `/onboarding/tours/admin/${props.t.id}`
        }
      >
        <Field label="Title" name="title" value={props.t?.title ?? ""} />
        <label for="field-steps">Steps</label>
        <textarea id="field-steps" class="form-box" name="steps" rows={12}>
          {props.t?.steps ?? ""}
        </textarea>
        <p class="meta">
          One step a line: the page's address, a | mark, then what the AI helper says there. For
          example: /groups | This is where you find groups to join.
        </p>
        <Check
          label="Posted on /tutorials (untick to keep it a draft only admins can try)"
          name="listed"
          checked={props.t?.listed ?? false}
        />
        <button class="button button-main" type="submit">
          Save
        </button>
      </form>
    );

    router.get("/tours/admin", async (c) => {
      if (!(await may(c))) return c.notFound();
      const rows = await adminTours();
      const note = c.req.query("note");
      const body = (
        <>
          <p>
            <a href="/master_admin">Master Admin Area</a>
          </p>
          {note === undefined ? null : <p class="notice">{note.slice(0, 300)}</p>}
          <div class="admin-head">
            <h1>Tutorials</h1>
            <a class="button button-main" href={`${ADMIN}/new`}>
              New tutorial
            </a>
          </div>
          <p class="meta">
            What's posted here shows on /tutorials. Anyone can also ask the AI helper for a tutorial
            of their own in chat; those stay in their chat and don't show here.
          </p>
          <form class="tour-ai" method="post" action="/onboarding/tours/admin/ai">
            <label for="field-ask">Make one with AI</label>
            <textarea
              id="field-ask"
              class="form-box"
              name="ask"
              rows={3}
              placeholder="What should it teach? For example: how to find and join a group"
            ></textarea>
            <button class="button button-main" type="submit">
              Make a draft
            </button>
            <p class="meta">
              The AI writes a draft (not posted). Try it, change anything, then tick Posted on
              /tutorials and Save.
            </p>
          </form>
          <table class="old-table admin-table">
            <thead>
              <tr>
                <th>Title</th>
                <th>Steps</th>
                <th>On /tutorials</th>
                <th></th>
                <th></th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((t) => (
                <tr>
                  <td>{t.title}</td>
                  <td>{t.steps === "" ? 0 : t.steps.split("\n").length}</td>
                  <td>{t.listed ? "Posted" : "Draft"}</td>
                  <td>
                    <TryIt id={t.id} />
                  </td>
                  <td>
                    <a href={`${ADMIN}/${t.id}/edit`}>Edit</a>
                  </td>
                  <td>
                    <form
                      method="post"
                      action={`/onboarding/tours/admin/${t.id}/destroy`}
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

    router.get("/tours/admin/new", async (c) => {
      if (!(await may(c))) return c.notFound();
      const body = (
        <>
          <p>
            <a href={ADMIN}>Tutorials</a>
          </p>
          <h1>New Tutorial</h1>
          <TourForm t={null} />
        </>
      );
      return screen(c, kit, "New Tutorial", body);
    });

    router.get("/tours/admin/:id/edit", async (c) => {
      if (!(await may(c))) return c.notFound();
      const t = (await adminTours()).find((r) => r.id === c.req.param("id"));
      if (t === undefined) return c.notFound();
      const note = c.req.query("note");
      const body = (
        <>
          <p>
            <a href={ADMIN}>Tutorials</a>
          </p>
          {note === undefined ? null : <p class="notice">{note.slice(0, 300)}</p>}
          <div class="admin-head">
            <h1>Edit Tutorial</h1>
            <TryIt id={t.id} />
          </div>
          <TourForm t={t} />
        </>
      );
      return screen(c, kit, "Edit Tutorial", body);
    });

    // Saves a tutorial's title, steps and whether it's posted. Changing one keeps anyone on it
    // where they are.
    const saveTour = async (c: Context, id: string | null) => {
      if (!(await may(c))) return c.notFound();
      const form = await c.req.parseBody();
      const back = (note: string) => c.redirect(`${ADMIN}?note=${encodeURIComponent(note)}`, 303);
      const rawTitle = text(form, "title").trim().slice(0, 150);
      const rawSteps = text(form, "steps").slice(0, 30000);
      if (rawTitle === "") return back("Title can't be blank");
      const checked = await kit.doorIn.takeIn(`${rawTitle}\n${rawSteps}`, "site");
      if (!checked.ok) return back("That tutorial has words that are not allowed.");
      const [title = "", ...rest] = checked.text.split("\n");
      const steps = stepsFrom(rest.join("\n"));
      if (steps.length === 0) return back("A tutorial needs at least one step: /address | words");
      const listed = form["listed"] !== undefined && form["listed"] !== "";
      if (id === null) {
        await makeTour(kit.db, { title, steps, listed, personId: null, madeBy: "admin" });
        return back("Tutorial was successfully created.");
      }
      const had = await kit.db.sql`
        update onboarding_tours set title = ${title}, listed = ${listed}
        where id = ${id} and made_by = 'admin' returning id
      `;
      if (had.length === 0) return c.notFound();
      await kit.db.sql`delete from onboarding_tour_steps where tour_id = ${id}`;
      for (const [i, st] of steps.entries()) {
        await kit.db.sql`
          insert into onboarding_tour_steps (tour_id, n, address, words)
          values (${id}, ${i + 1}, ${st.address}, ${st.words})
        `;
      }
      await kit.db.sql`
        update onboarding_on_tour set step = least(step, ${steps.length}) where tour_id = ${id}
      `;
      return back(
        listed ? "Tutorial saved and posted on /tutorials." : "Tutorial saved as a draft.",
      );
    };

    // Make one with AI: the AI drafts it, saved as a draft for the admin to try and change.
    router.post("/tours/admin/ai", async (c) => {
      if (!(await may(c))) return c.notFound();
      const form = await c.req.parseBody();
      const back = (note: string) => c.redirect(`${ADMIN}?note=${encodeURIComponent(note)}`, 303);
      const checked = await kit.doorIn.takeIn(text(form, "ask").trim().slice(0, 2000), "site");
      if (!checked.ok) return back("Please say what the tutorial should teach.");
      if (kit.ai === null) return back("The AI is switched off on this copy.");
      let answer = "";
      try {
        const system =
          "You write guided tutorials for Needpedia's website. Answer with the tutorial only." +
          tourHow();
        answer = (await kit.ai.reply({ system, messages: [{ role: "user", text: checked.text }] }))
          .text;
      } catch {
        return back("The AI did not answer. Please try again.");
      }
      const made = tourFromAnswer(answer);
      if (made === null) return back("The AI didn't write a tutorial. Try asking another way.");
      const id = await makeTour(kit.db, {
        title: made.title,
        steps: made.steps,
        listed: false,
        personId: null,
        madeBy: "admin",
      });
      const note = "Draft made. Try it, change anything, then tick Posted on /tutorials and Save.";
      return c.redirect(`${ADMIN}/${id}/edit?note=${encodeURIComponent(note)}`, 303);
    });

    router.post("/tours/admin", (c) => saveTour(c, null));
    router.post("/tours/admin/:id", (c) => {
      const id = c.req.param("id");
      return isId(id) ? saveTour(c, id) : c.notFound();
    });
    router.post("/tours/admin/:id/destroy", async (c) => {
      if (!(await may(c))) return c.notFound();
      const id = c.req.param("id");
      if (!isId(id)) return c.notFound();
      await kit.db.sql`delete from onboarding_tours where id = ${id} and made_by = 'admin'`;
      return c.redirect(
        `${ADMIN}?note=${encodeURIComponent("Tutorial was successfully destroyed.")}`,
        303,
      );
    });
  },
};
