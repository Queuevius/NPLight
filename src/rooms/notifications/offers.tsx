// Room 6: Notifications. People track posts; when a tracked post is edited or gets a reply,
// a layer, a problem or an idea, everyone tracking it hears about it here.
// Writers track their own posts from the start.
import type { Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import type { HubEvent } from "../../core/events/offers.ts";
import { isId, newId } from "../../core/ids/offers.ts";
import { actorOf, allowed } from "../../core/permissions/offers.ts";
import { Button, Check, Hidden, Icon, Modal } from "../../theme/offers.tsx";
import { nameOf, screen } from "../accounts/offers.tsx";
import { postLines, postAddress, postIdFor } from "../posts/offers.tsx";
import { personScreen } from "../messages/offers.tsx";

// True when this person tracks this post.
export async function isTracking(db: Database, personId: string, postId: string): Promise<boolean> {
  const rows = await db.sql<{ post_id: string }[]>`
    select post_id from notifications_tracks where person_id = ${personId} and post_id = ${postId}
  `;
  return rows.length > 0;
}

// How many notices this person has not opened.
export async function unreadCount(db: Database, personId: string): Promise<number> {
  const rows = await db.sql<{ n: string }[]>`
    select count(*)::text as n from notifications_items where person_id = ${personId} and not seen
  `;
  return Number(rows[0]?.n ?? 0);
}

export type TrackChoices = { edits: boolean; layers: boolean; related: boolean };

// This person's choices for a post they track, or null when they do not track it.
export async function trackChoices(
  db: Database,
  personId: string,
  postId: string,
): Promise<TrackChoices | null> {
  const rows = await db.sql<TrackChoices[]>`
    select edits, layers, related from notifications_tracks
    where person_id = ${personId} and post_id = ${postId}
  `;
  return rows[0] ?? null;
}

// Leaves a notice for one person.
export async function notifyPerson(
  db: Database,
  personId: string,
  text: string,
  link: string,
): Promise<void> {
  await db.sql`
    insert into notifications_items (id, person_id, text, link)
    values (${newId()}, ${personId}, ${text}, ${link})
  `;
}

function ChoiceBoxes(props: { choices: TrackChoices; withRelated: boolean }) {
  return (
    <>
      <Check
        label="When someone edits this post (public layer only)"
        name="edits"
        checked={props.choices.edits}
      />
      <Check
        label="When someone adds or edits expert layers"
        name="layers"
        checked={props.choices.layers}
      />
      {props.withRelated ? (
        <Check
          label="When someone adds a related wiki post"
          name="related"
          checked={props.choices.related}
        />
      ) : null}
    </>
  );
}

// Track Post, as on the old site: a tick box. Ticking it opens Notification Events to pick
// what to hear about; unticking it stops tracking.
export function TrackButton(props: {
  postId: string;
  choices: TrackChoices | null;
  withRelated?: boolean;
}) {
  const action = `/notifications/track/${props.postId}`;
  const withRelated = props.withRelated ?? true;
  if (props.choices !== null) {
    return (
      <form method="post" action={action}>
        <Hidden name="stop" value="yes" />
        <button class="button button-plain tick" type="submit" title="Stop tracking this post">
          <span class="tick-box ticked">
            <Icon name="check" label="Tracking" />
          </span>
        </button>
      </form>
    );
  }
  return (
    <>
      <a class="button button-plain tick" href="#track-post" title="Track this post">
        <span class="tick-box"></span>
      </a>
      <Modal id="track-post" title="Notification Events">
        <form method="post" action={action}>
          <ChoiceBoxes
            choices={{ edits: false, layers: false, related: false }}
            withRelated={withRelated}
          />
          <Button label="Submit" />
        </form>
      </Modal>
    </>
  );
}

// What each event kind says in a notice.
const SAYS: Record<string, string> = {
  "posts.edited": "edited",
  "posts.layer-added": "added a layer to",
  "posts.child-added": "added to",
  "posts.commented": "commented on",
  "posts.restored": "restored an old version of",
  "posts.access-asked": "asked to see",
  "sections.objective-added": "added an objective to",
  "sections.interest-added": "said they are interested in",
  "sections.related-added": "added related content to",
  "tokens.added": "added a token to",
};

// Which choice each kind of event needs. Kinds not listed always come through.
const NEEDS_CHOICE: Record<string, keyof TrackChoices> = {
  "posts.edited": "edits",
  "posts.restored": "edits",
  "posts.layer-added": "layers",
  "sections.related-added": "related",
};

// A button inside a notice: a link to look at something, or a form that sends an answer.
type NoticeButton = {
  label: string;
  href?: string;
  post?: string;
  confirm?: string;
  kind?: string;
};

// Keeps only well-formed buttons whose addresses stay on this site.
function buttonsFrom(raw: unknown): NoticeButton[] {
  if (!Array.isArray(raw)) return [];
  const local = (v: unknown) =>
    typeof v === "string" && v.startsWith("/") && !v.startsWith("//") ? v : undefined;
  const out: NoticeButton[] = [];
  for (const b of raw.slice(0, 4)) {
    if (typeof b !== "object" || b === null) continue;
    const r = b as Record<string, unknown>;
    if (typeof r["label"] !== "string") continue;
    const one: NoticeButton = { label: r["label"].slice(0, 40) };
    const href = local(r["href"]);
    const post = local(r["post"]);
    if (href !== undefined) one.href = href;
    else if (post !== undefined) one.post = post;
    else continue;
    if (typeof r["confirm"] === "string") one.confirm = r["confirm"].replace(/'/g, "").slice(0, 80);
    if (r["kind"] === "info" || r["kind"] === "danger") one.kind = r["kind"];
    out.push(one);
  }
  return out;
}

function NoticeButtons(props: { buttons: NoticeButton[] }) {
  if (props.buttons.length === 0) return null;
  return (
    <p class="notice-buttons">
      {props.buttons.map((b) => {
        const cls = `pill pill-${b.kind ?? "info"}`;
        if (b.href !== undefined)
          return (
            <a class={cls} href={b.href}>
              {b.label}
            </a>
          );
        return (
          <form
            class="inline"
            method="post"
            action={b.post}
            onsubmit={b.confirm === undefined ? undefined : `return confirm('${b.confirm}')`}
          >
            <input type="hidden" name="back" value="/notifications" />
            <button class={cls} type="submit" title={b.label}>
              {b.label}
            </button>
          </form>
        );
      })}
    </p>
  );
}

// A notice's time as the old site wrote it: 11 Jun 2026 04:50 AM.
function noticeTime(d: Date): string {
  const month = d.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  const h = d.getUTCHours();
  const two = (n: number) => String(n).padStart(2, "0");
  const hour = two(h % 12 === 0 ? 12 : h % 12);
  return `${String(d.getUTCDate()).padStart(2, " ")} ${month} ${d.getUTCFullYear()} ${hour}:${two(d.getUTCMinutes())} ${h < 12 ? "AM" : "PM"}`;
}

export const room: Room = {
  key: "notifications",
  mount(router, kit) {
    const tell = async (event: HubEvent): Promise<void> => {
      const postId = event.ref?.id;
      if (postId === undefined) return;
      const fixed = SAYS[event.kind];
      if (fixed === undefined) return;
      const says = typeof event.data["what"] === "string" ? event.data["what"] : fixed;
      const actorId = event.actor.personId;
      const who = actorId === null ? "Someone" : ((await nameOf(kit.db, actorId)) ?? "Someone");
      const title = typeof event.data["title"] === "string" ? event.data["title"] : "a post";
      const link =
        typeof event.data["link"] === "string"
          ? event.data["link"]
          : await postAddress(kit.db, postId);
      const text = `${who} ${says} ${title}`;
      const trackers = await kit.db.sql<({ person_id: string } & TrackChoices)[]>`
        select person_id, edits, layers, related from notifications_tracks where post_id = ${postId}
      `;
      const choice = NEEDS_CHOICE[event.kind];
      // People already sent their own notice for this, such as a post's writer on a comment.
      const skip = Array.isArray(event.data["skip"]) ? event.data["skip"] : [];
      for (const t of trackers) {
        if (t.person_id === actorId || skip.includes(t.person_id)) continue;
        if (choice !== undefined && !t[choice]) continue;
        await kit.db.sql`
          insert into notifications_items (id, person_id, text, link)
          values (${newId()}, ${t.person_id}, ${text}, ${link})
        `;
      }
    };
    for (const kind of Object.keys(SAYS)) kit.events.on(kind, tell);
    // Time Gigs: the old site told the person who offered a gig when someone accepted it, and
    // the person awarded its credit who gave it, each with a link to the other person's page.
    const gigNotice = (says: (who: string) => string) => async (event: HubEvent) => {
      const to = event.data["to"];
      const actorId = event.actor.personId;
      if (typeof to !== "string" || actorId === null || to === actorId) return;
      const who = (await nameOf(kit.db, actorId)) ?? "Someone";
      await kit.db.sql`
        insert into notifications_items (id, person_id, text, link)
        values (${newId()}, ${to}, ${says(who)}, ${`/posts/by/${encodeURIComponent(who)}`})
      `;
    };
    kit.events.on(
      "bartering.gig-accepted",
      gigNotice((who) => `${who} accepted your gig`),
    );
    kit.events.on(
      "bartering.gig-awarded",
      gigNotice((who) => `You were awarded time credit by ${who}`),
    );
    // Groups: asked to join, joined, left, invited, answered. The groups room writes the words.
    kit.events.on("groups.notice", async (event) => {
      const { to, says, link, key } = event.data;
      if (typeof to !== "string" || typeof says !== "string" || typeof link !== "string") return;
      if (to === event.actor.personId) return;
      const buttons = buttonsFrom(event.data["buttons"]);
      const settle = typeof key === "string" ? key : null;
      await kit.db.sql`
        insert into notifications_items (id, person_id, text, link, buttons, settle_key)
        values (${newId()}, ${to}, ${says}, ${link},
          ${buttons.length === 0 ? null : kit.db.sql.json(buttons as never)}, ${settle})
      `;
    });
    // Posts: one person told of a comment, a reply, or an edit. The posts room writes the words.
    kit.events.on("posts.notice", async (event) => {
      const { to, says, link } = event.data;
      if (typeof to !== "string" || typeof says !== "string" || typeof link !== "string") return;
      if (to === event.actor.personId || !link.startsWith("/") || link.startsWith("//")) return;
      await kit.db.sql`
        insert into notifications_items (id, person_id, text, link)
        values (${newId()}, ${to}, ${says.slice(0, 500)}, ${link})
      `;
    });
    // The question a notice asked was answered: its buttons go.
    kit.events.on("groups.settled", async (event) => {
      const key = event.data["key"];
      if (typeof key !== "string") return;
      await kit.db.sql`update notifications_items set buttons = null where settle_key = ${key}`;
    });
    kit.events.on("posts.created", async (event) => {
      const postId = event.ref?.id;
      const personId = event.actor.personId;
      if (postId === undefined || personId === null) return;
      await kit.db.sql`
        insert into notifications_tracks (person_id, post_id) values (${personId}, ${postId})
        on conflict do nothing
      `;
    });

    // The old Tracking page (profile/tracking): the posts a person tracks, oldest first, each
    // with the time they began tracking it. Its old address is /tracking.
    router.get("/tracking", (c) =>
      personScreen(c, kit, "Tracking", "/tracking", async (p) => {
        const items = await kit.db.sql<{ post_id: string; at: Date }[]>`
          select post_id, at from notifications_tracks where person_id = ${p.personId}
          order by at, post_id limit 1000
        `;
        return (
          <div id="about_location">
            <h4>Tracking:</h4>
            {await postLines({
              db: kit.db,
              actor: p.actor,
              items: items.map((i) => ({ postId: i.post_id, at: i.at })),
              gap: "",
              empty: "Not tracking any post yet",
            })}
          </div>
        );
      }),
    );

    router.get("/", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (
        actor.personId === null ||
        !allowed(actor, "notifications.read", { ownerId: actor.personId, members: [] })
      )
        return c.redirect("/accounts/sign-in", 303);
      const items = await kit.db.sql<
        { id: string; text: string; link: string; seen: boolean; at: Date; buttons: unknown }[]
      >`
        select id, text, link, seen, at, buttons from notifications_items
        where person_id = ${actor.personId} order by at desc limit 200
      `;
      await kit.db.sql`
        update notifications_items set seen = true where person_id = ${actor.personId} and not seen
      `;
      const note = c.req.query("note");
      const body = (
        <>
          <h1 class="center">
            <b>Notifications</b>
          </h1>
          {note === undefined || note === "" ? null : (
            <p class="notice" role="alert">
              {note.slice(0, 300)}
            </p>
          )}
          {items.map((i) => (
            <div class={i.seen ? "card notice-card" : "card notice-card unread"}>
              <h5 class="notice-text">
                <a href={i.link}>{i.text}</a>
              </h5>
              <NoticeButtons buttons={buttonsFrom(i.buttons)} />
              <em class="meta">{noticeTime(i.at)}</em>
            </div>
          ))}
        </>
      );
      return screen(c, kit, "Notifications", body, { bare: true });
    });

    router.post("/track/:postId", async (c) => {
      const postId = (await postIdFor(kit.db, c.req.param("postId"))) ?? "";
      if (!isId(postId)) return c.notFound();
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null || !allowed(actor, "notifications.follow"))
        return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody();
      const yes = (k: string) => form[k] === "yes";
      if (yes("stop")) {
        await kit.db.sql`
          delete from notifications_tracks
          where person_id = ${actor.personId} and post_id = ${postId}
        `;
      } else {
        await kit.db.sql`
          delete from notifications_tracks
          where person_id = ${actor.personId} and post_id = ${postId}
        `;
        await kit.db.sql`
          insert into notifications_tracks (person_id, post_id, edits, layers, related)
          values (${actor.personId}, ${postId}, ${yes("edits")}, ${yes("layers")}, ${yes("related")})
        `;
      }
      return c.redirect(await postAddress(kit.db, postId), 303);
    });
  },
};
