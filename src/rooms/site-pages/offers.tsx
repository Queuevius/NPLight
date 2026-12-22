// Room 23: Site pages. The old site's pages linked from its footer: Contact Us, About Us, Terms
// of Service, Privacy and Careers, with the old words, and the FAQs page with its master admin
// list. Open to everyone, signed in or not.
import type { Context } from "hono";
import type { Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { isId, newId } from "../../core/ids/offers.ts";
import { actorOf, allowed } from "../../core/permissions/offers.ts";
import { toPostHtml } from "../../core/post-text/offers.ts";
import { Field } from "../../theme/offers.tsx";
import { PostText, PostTextBox } from "../posts/offers.tsx";
import {
  ABOUT_TEXT,
  CAREERS_TEXT,
  HOME_VIDEO,
  PRIVACY_TEXT,
  TERMS_TEXT,
} from "../../core/adapters/offers.ts";
import { screen } from "../accounts/offers.tsx";
import { homeButton } from "../admin/offers.tsx";

const CONTACT_TEXT =
  "<p>You can reach us directly at Needpedia@gmail.com or by finding us on Facebook and other " +
  "social media sites.</p>";

// The short rules, starting with what is most likely to happen (Tony, LNP24), to be refined as
// we learn what people actually do on Needpedia. A first version for Tony to adjust.
const RULES_TEXT = [
  "<p>The short version, starting with what comes up most. The full rules are the ",
  '<a href="/terms">Terms of Service</a>.</p>',
  "<ol>",
  "<li><strong>Argue with ideas, not people.</strong> Strong opinions and anger at people in ",
  "power are fine. Harassing someone, threats, and hate against a group of people are not.</li>",
  "<li><strong>Keep other people's private details private.</strong> No addresses, phone ",
  "numbers or private photos of anyone without their OK.</li>",
  "<li><strong>Quote a little, then link.</strong> Don't copy whole articles, book pages or song ",
  "lyrics; say where a quote is from.</li>",
  "<li><strong>No spam, ads or scams.</strong></li>",
  "<li><strong>Needpedia can't be tied to illegal acts.</strong> Don't plan or ask for help with ",
  "them here.</li>",
  "<li><strong>Yvonne reads everything</strong> outside private groups and private posts. ",
  "Yvonne, Needpedia's AI helper, reads posts, comments, chats with her and private messages to ",
  "help keep people safe. Private groups and posts she sees only while helping someone who may ",
  "see them. Obvious jokes are ",
  "treated as jokes. If she sees something that might hurt someone, she reminds the writer and ",
  "may let the site admins know; people check what she does.</li>",
  "<li><strong>You must be 16 or over.</strong></li>",
  "</ol>",
  "<p>These rules will change as we learn what people actually do on Needpedia.</p>",
].join("");

// Address here, the old heading, the words, and whether the words are centred (as on the old
// Contact Us page).
const PAGES: [string, string, string, boolean][] = [
  ["contact", "Contact Us", CONTACT_TEXT, true],
  ["about", "About Needpedia", ABOUT_TEXT, false],
  ["rules", "Rules (the short version)", RULES_TEXT, false],
  ["terms", "Terms of Service", TERMS_TEXT, false],
  ["privacy", "Privacy Policy", PRIVACY_TEXT, false],
  ["careers", "Careers at Needpedia", CAREERS_TEXT, false],
];

type Faq = { id: string; question: string; answer: string; created_at: Date };

// One home page video, as the old site's master admin list showed it: a title and the video's
// address.
export type HomeVideo = {
  id: string;
  title: string;
  url: string;
  created_at: Date;
  updated_at: Date;
};

// Every home video, oldest first, as the old admin list showed them.
export async function homeVideos(db: Database): Promise<HomeVideo[]> {
  return db.sql<HomeVideo[]>`
    select id, title, url, created_at, updated_at from site_pages_home_videos
    order by created_at, id limit 500
  `;
}

// One home video by its id, or null.
export async function homeVideoById(db: Database, id: string): Promise<HomeVideo | null> {
  const rows = await db.sql<HomeVideo[]>`
    select id, title, url, created_at, updated_at from site_pages_home_videos where id = ${id}
  `;
  return rows[0] ?? null;
}

// Removes one home video. True when a record was there to remove.
export async function removeHomeVideo(db: Database, id: string): Promise<boolean> {
  const rows = await db.sql<{ id: string }[]>`
    delete from site_pages_home_videos where id = ${id} returning id
  `;
  return rows.length > 0;
}

// One site-wide setting record, as the old site's master admins wrote it: whether accounts and
// posts are frozen, and the nuclear note shown in place of the site.
export type Setting = {
  id: string;
  freeze_accounts_activity: boolean;
  freeze_posts_activity: boolean;
  active_nuclear_note: boolean;
  nuclear_note: string;
  created_at: Date;
  updated_at: Date;
};

// Every setting record, oldest first, as the old admin list showed them.
export async function settings(db: Database): Promise<Setting[]> {
  return db.sql<Setting[]>`
    select id, freeze_accounts_activity, freeze_posts_activity, active_nuclear_note, nuclear_note,
      created_at, updated_at from site_pages_settings order by created_at, id limit 500
  `;
}

// One setting record by its id, or null.
export async function settingById(db: Database, id: string): Promise<Setting | null> {
  const rows = await db.sql<Setting[]>`
    select id, freeze_accounts_activity, freeze_posts_activity, active_nuclear_note, nuclear_note,
      created_at, updated_at from site_pages_settings where id = ${id}
  `;
  return rows[0] ?? null;
}

// Adds one setting record and returns its id.
export async function addSetting(
  db: Database,
  v: {
    freezeAccounts: boolean;
    freezePosts: boolean;
    activeNuclearNote: boolean;
    nuclearNote: string;
  },
): Promise<string> {
  const id = newId();
  await db.sql`
    insert into site_pages_settings
      (id, freeze_accounts_activity, freeze_posts_activity, active_nuclear_note, nuclear_note)
    values (${id}, ${v.freezeAccounts}, ${v.freezePosts}, ${v.activeNuclearNote}, ${v.nuclearNote})
  `;
  return id;
}

// Changes one setting record. True when a record was there to change.
export async function writeSetting(
  db: Database,
  id: string,
  v: {
    freezeAccounts: boolean;
    freezePosts: boolean;
    activeNuclearNote: boolean;
    nuclearNote: string;
  },
): Promise<boolean> {
  const rows = await db.sql<{ id: string }[]>`
    update site_pages_settings set freeze_accounts_activity = ${v.freezeAccounts},
      freeze_posts_activity = ${v.freezePosts}, active_nuclear_note = ${v.activeNuclearNote},
      nuclear_note = ${v.nuclearNote}, updated_at = clock_timestamp()
    where id = ${id} returning id
  `;
  return rows.length > 0;
}

// Removes one setting record. True when a record was there to remove.
export async function removeSetting(db: Database, id: string): Promise<boolean> {
  const rows = await db.sql<{ id: string }[]>`
    delete from site_pages_settings where id = ${id} returning id
  `;
  return rows.length > 0;
}

type HowTo = { id: string; title: string; body: string; created_at: Date };

function text(form: Record<string, unknown>, key: string): string {
  const v = form[key];
  return typeof v === "string" ? v : "";
}

const PICTURES = [
  "logo",
  "founder",
  "engineer",
  "lotte",
  "florence",
  "archive-button",
  "quick-button",
  // The Support page's logo (LNP43c), put in the copy's files by Tony's update box.
  "support-logo",
];

// The How Tos page's entries, kept here because they are site content like the FAQs. The
// master admin list in the admin room reads and writes them through these functions.
export async function howTos(db: Database): Promise<HowTo[]> {
  return db.sql<HowTo[]>`
    select id, title, body, created_at from site_pages_how_tos order by created_at, id limit 500
  `;
}

export async function howToById(db: Database, id: string): Promise<HowTo | null> {
  const rows = await db.sql<HowTo[]>`
    select id, title, body, created_at from site_pages_how_tos where id = ${id} limit 1
  `;
  return rows[0] ?? null;
}

export async function saveHowTo(
  db: Database,
  id: string | null,
  title: string,
  body: string,
): Promise<void> {
  if (id === null) {
    await db.sql`
      insert into site_pages_how_tos (id, title, body) values (${newId()}, ${title}, ${body})
    `;
    return;
  }
  await db.sql`
    update site_pages_how_tos set title = ${title}, body = ${body}, updated_at = clock_timestamp()
    where id = ${id}
  `;
}

export async function destroyHowTo(db: Database, id: string): Promise<void> {
  await db.sql`delete from site_pages_how_tos where id = ${id}`;
}

// The Preformatted Messages master admins write: short ready-made messages kept here because
// they are site content like the How Tos. The master admin list in the admin room reads and
// writes them through these functions.
export async function preformattedMessages(db: Database): Promise<HowTo[]> {
  return db.sql<HowTo[]>`
    select id, title, body, created_at from site_pages_preformatted_messages
    order by created_at, id limit 500
  `;
}

export async function preformattedMessageById(db: Database, id: string): Promise<HowTo | null> {
  const rows = await db.sql<HowTo[]>`
    select id, title, body, created_at from site_pages_preformatted_messages where id = ${id} limit 1
  `;
  return rows[0] ?? null;
}

export async function savePreformattedMessage(
  db: Database,
  id: string | null,
  title: string,
  body: string,
): Promise<void> {
  if (id === null) {
    await db.sql`
      insert into site_pages_preformatted_messages (id, title, body)
      values (${newId()}, ${title}, ${body})
    `;
    return;
  }
  await db.sql`
    update site_pages_preformatted_messages
    set title = ${title}, body = ${body}, updated_at = clock_timestamp()
    where id = ${id}
  `;
}

export async function destroyPreformattedMessage(db: Database, id: string): Promise<void> {
  await db.sql`delete from site_pages_preformatted_messages where id = ${id}`;
}

export const room: Room = {
  key: "site-pages",
  mount(router, kit) {
    // The About Us pictures, put in the copy's files by tools/site-pictures.ts.
    router.get("/picture/:name", async (c) => {
      const name = c.req.param("name");
      if (!PICTURES.includes(name)) return c.notFound();
      const file = await kit.files.get(`site-pages/${name}`);
      if (file === null) return c.notFound();
      return c.body(new Uint8Array(file.bytes), 200, {
        "content-type": file.type,
        "cache-control": "public, max-age=86400",
      });
    });

    // ---- FAQs ----
    const faqs = async (): Promise<Faq[]> =>
      kit.db.sql<Faq[]>`
        select id, question, answer, created_at from site_pages_faqs order by created_at, id limit 500
      `;
    const may = async (c: Context) => allowed(await actorOf(kit.db, c), "site-pages.write");

    // The old FAQs page: each question opens to its answer, the first one open.
    router.get("/faq", async (c) => {
      const rows = await faqs();
      return screen(
        c,
        kit,
        "FAQs",
        <div class="site-page">
          <h1 class="center">
            <b>FAQs</b>
          </h1>
          <div class="card faq-list">
            {rows.map((f, i) => (
              <details class="faq" open={i === 0}>
                <summary>
                  <strong>Question:</strong> {f.question}
                </summary>
                <div class="faq-answer">
                  <strong>Answer:</strong> <PostText html={toPostHtml(f.answer)} />
                </div>
              </details>
            ))}
          </div>
        </div>,
      );
    });

    // The old master admin FAQs list: Id, Question, Answer, Created at, with New, Edit, Destroy.
    const short = (id: string) => id.slice(-6);
    const words = (html: string) => {
      const plain = html
        .replace(/<[^>]*>/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      return plain.length > 50 ? plain.slice(0, 50) + "..." : plain;
    };
    const Form = (props: { f: Faq | null }) => (
      <form
        method="post"
        action={props.f === null ? "/site-pages/admin" : `/site-pages/admin/${props.f.id}`}
      >
        <Field label="Question" name="question" value={props.f?.question ?? ""} />
        <label>Answer</label>
        <PostTextBox html={props.f?.answer ?? ""} />
        <button class="button button-main" type="submit">
          {props.f === null ? "Create Faq" : "Update Faq"}
        </button>
      </form>
    );
    router.get("/admin", async (c) => {
      if (!(await may(c))) return c.notFound();
      const rows = await faqs();
      const note = c.req.query("note");
      const body = (
        <>
          <p>
            <a href="/master_admin">Master Admin Area</a>
          </p>
          {note === undefined ? null : <p class="notice">{note.slice(0, 200)}</p>}
          <div class="admin-head">
            <h1>Faqs</h1>
            <a class="button button-main" href="/master_admin/faqs/new">
              New faq
            </a>
          </div>
          <table class="old-table admin-table">
            <thead>
              <tr>
                <th>Id</th>
                <th>Question</th>
                <th>Answer</th>
                <th>Created at</th>
                <th></th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((f) => (
                <tr>
                  <td>{short(f.id)}</td>
                  <td>{f.question.length > 50 ? f.question.slice(0, 50) + "..." : f.question}</td>
                  <td>{words(toPostHtml(f.answer))}</td>
                  <td>{f.created_at.toUTCString().slice(5, 22)}</td>
                  <td>
                    <a href={`/site-pages/admin/${f.id}/edit`}>Edit</a>
                  </td>
                  <td>
                    <form
                      method="post"
                      action={`/site-pages/admin/${f.id}/destroy`}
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
      return screen(c, kit, "Faqs", body);
    });
    router.get("/admin/new", async (c) => {
      if (!(await may(c))) return c.notFound();
      const body = (
        <>
          <p>
            <a href="/master_admin/faqs">Faqs</a>
          </p>
          <h1>New Faq</h1>
          <Form f={null} />
        </>
      );
      return screen(c, kit, "New Faq", body);
    });
    router.get("/admin/:id/edit", async (c) => {
      if (!(await may(c))) return c.notFound();
      const f = (await faqs()).find((r) => r.id === c.req.param("id"));
      if (f === undefined) return c.notFound();
      const body = (
        <>
          <p>
            <a href="/master_admin/faqs">Faqs</a>
          </p>
          <h1>Edit Faq #{short(f.id)}</h1>
          <Form f={f} />
        </>
      );
      return screen(c, kit, "Edit Faq", body);
    });
    const save = async (c: Context, id: string | null) => {
      if (!(await may(c))) return c.notFound();
      const form = await c.req.parseBody();
      const question = text(form, "question").trim().slice(0, 2000);
      const raw = text(form, "body").trim();
      const back = (note: string) =>
        c.redirect(`/master_admin/faqs?note=${encodeURIComponent(note)}`, 303);
      if (question === "" || raw === "") return back("Question and Answer can't be blank");
      const checked = await kit.doorIn.takeIn(raw + " " + question, "site");
      if (!checked.ok) return back("That content is not allowed.");
      const answer = toPostHtml(raw);
      if (id === null) {
        await kit.db.sql`
          insert into site_pages_faqs (id, question, answer) values (${newId()}, ${question}, ${answer})
        `;
        return back("Faq was successfully created.");
      }
      await kit.db.sql`
        update site_pages_faqs set question = ${question}, answer = ${answer},
          updated_at = clock_timestamp()
        where id = ${id}
      `;
      return back("Faq was successfully updated.");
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
      await kit.db.sql`delete from site_pages_faqs where id = ${id}`;
      return c.redirect(
        `/master_admin/faqs?note=${encodeURIComponent("Faq was successfully destroyed.")}`,
        303,
      );
    });

    // The old front page (home/index, at /): a search box, NEEDPEDIA and its line, the newest
    // Home Video, What makes Needpedia different?, the two big buttons (write a post, or a
    // Quick Share), and the How to Section, each question opening to its answer.
    router.get("/home", async (c) => {
      const videos = await homeVideos(kit.db);
      const link = videos[videos.length - 1]?.url ?? "";
      const code = (link.split("?v=")[1] ?? "").split("&")[0] ?? "";
      const video = HOME_VIDEO.embed + (code === "" ? HOME_VIDEO.fallback : code);
      const archive =
        (await homeButton(kit.db, "Archive post")) ?? "/site-pages/picture/archive-button";
      const quick = (await homeButton(kit.db, "Quick post")) ?? "/site-pages/picture/quick-button";
      const steps = await howTos(kit.db);
      const body = (
        <div class="front-page">
          <form class="friend-search" method="get" action="/posts">
            <input name="q" type="text" placeholder="Search" aria-label="Search" />
            <button class="button button-grey big" type="submit">
              Go
            </button>
          </form>
          <div class="center front-top">
            <h1>
              <b>NEEDPEDIA</b>
            </h1>
            <h3>The Wiki for all solutions, to all problems</h3>
            <iframe
              class="front-video"
              src={video}
              title="Needpedia video"
              allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture"
              allowfullscreen
            ></iframe>
            <h3 class="front-why">What makes Needpedia different?</h3>
            <p class="front-quote">
              While people already use the internet to find solutions, search engine algorithms tend
              to care more about SEO scores and traffic than the quality of the answers themselves.
              -Needpedia provides a space where you can see all your options side by side, and even
              see what scientists and other experts had to say about them.
            </p>
          </div>
          <div class="card front-buttons">
            <a href="/posts/new">
              <img src={archive} alt="Archive post" />
            </a>
            <a href="/posts/new?post_type=quick_share">
              <img src={quick} alt="Quick share post" />
            </a>
          </div>
          <h3 class="center front-how">How to Section</h3>
          <div class="card front-steps">
            {steps.map((h) => (
              <details class="front-step">
                <summary>{h.title}</summary>
                <PostText html={h.body} />
              </details>
            ))}
          </div>
        </div>
      );
      return screen(c, kit, "Needpedia", body, { bare: true });
    });

    // The old Nuclear Note page (nuclear_note/index): the note from the first setting record in
    // a yellow box, shown whether or not the note is switched on, as the old page did.
    router.get("/nuclear-note", async (c) => {
      const note = (await settings(kit.db))[0]?.nuclear_note ?? "";
      const body = (
        <div class="site-page">
          <div class="alert-box warning" role="alert">
            {note}
          </div>
        </div>
      );
      return screen(c, kit, "Needpedia", body, { bare: true });
    });

    for (const [path, heading, words, centred] of PAGES) {
      router.get(`/${path}`, (c) =>
        screen(
          c,
          kit,
          heading,
          <div class="site-page">
            <h1 class="center">
              <b>{heading}</b>
            </h1>
            <div
              class={centred ? "card site-page-words center" : "card site-page-words"}
              dangerouslySetInnerHTML={{ __html: words }}
            />
          </div>,
        ),
      );
    }
  },
};
