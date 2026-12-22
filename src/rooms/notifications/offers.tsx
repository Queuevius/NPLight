// Room 6: Notifications. People track posts; when a tracked post is edited or gets a reply,
// a layer, a problem or an idea, everyone tracking it hears about it here.
// Writers track their own posts from the start.
import type { Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import type { HubEvent } from "../../core/events/offers.ts";
import { isId, newId } from "../../core/ids/offers.ts";
import { actorOf, allowed } from "../../core/permissions/offers.ts";
import {
  Button,
  Check,
  Hidden,
  Icon,
  Modal,
  SKINS,
  STAMP,
  cleanSheet,
  customLook,
  lookSheet,
  type LookChoice,
} from "../../theme/offers.tsx";
import { accountSettings, nameOf, screen } from "../accounts/offers.tsx";
import {
  GroupSymposiumSwitch,
  SubscriptionsCard,
  inGroupSymposiums,
  subscriptionsOf,
} from "../assistants/offers.tsx";
import { LOOK_GUIDE } from "./look-guide.tsx";
import { openPost, personMaySee, postLines, postAddress, postIdFor } from "../posts/offers.tsx";
import { membersOf, personScreen } from "../messages/offers.tsx";

// True when this person tracks this post.
// Each person's look (LNP35). skin is one of the SKINS keys, custom (colors made with Yvonne),
// sheet (their uploaded style sheet), or empty for the usual look.
export async function lookOf(db: Database, personId: string): Promise<LookChoice> {
  const rows = await db.sql<{ skin: string; custom: string; sheet: string; lines: boolean }[]>`
    select skin, custom, sheet, lines from notifications_looks where person_id = ${personId}`;
  const r = rows[0];
  let saved: Record<string, string> = {};
  try {
    saved =
      r === undefined || r.custom === "" ? {} : (JSON.parse(r.custom) as Record<string, string>);
  } catch {
    saved = {};
  }
  return {
    skin: r?.skin ?? "",
    custom: customLook(saved),
    sheet: r?.sheet ?? "",
    lines: r?.lines ?? false,
  };
}

async function keepLook(db: Database, personId: string, l: LookChoice): Promise<void> {
  const kept = JSON.stringify(l.custom);
  await db.sql`
    insert into notifications_looks (person_id) values (${personId})
    on conflict (person_id) do nothing`;
  await db.sql`
    update notifications_looks
    set skin = ${l.skin}, custom = ${kept}, sheet = ${l.sheet}, lines = ${l.lines}, at = now()
    where person_id = ${personId}`;
}

// Saves a look: a key or name from SKINS, custom (with its settings), sheet (when they have
// one), or anything else for the usual one. True when it changed.
export async function setLook(
  db: Database,
  personId: string,
  skin: string,
  custom: Record<string, string | undefined> = {},
): Promise<boolean> {
  const before = await lookOf(db, personId);
  const asked = skin.trim().toLowerCase();
  const named = SKINS.find((k) => k.key === asked || k.name.toLowerCase() === asked);
  let key = named?.key ?? "";
  if (asked === "custom") key = "custom";
  if (asked === "sheet" && before.sheet !== "") key = "sheet";
  const own = key === "custom" ? customLook({ ...before.custom, ...custom }) : before.custom;
  const after = { ...before, skin: key, custom: own };
  await keepLook(db, personId, after);
  return key !== before.skin || JSON.stringify(before.custom) !== JSON.stringify(own);
}

export async function setLines(db: Database, personId: string, strong: boolean): Promise<boolean> {
  const before = await lookOf(db, personId);
  await keepLook(db, personId, { ...before, lines: strong });
  return before.lines !== strong;
}

// What Yvonne is told of the looks: the list, and the one this person has now.
export async function looksForYvonne(db: Database, personId: string): Promise<string> {
  const now = await lookOf(db, personId);
  const named = SKINS.find((k) => k.key === now.skin);
  const has =
    named !== undefined
      ? named.name
      : now.skin === "custom"
        ? `their own colors (${JSON.stringify(now.custom)})`
        : now.skin === "sheet"
          ? "the style sheet they uploaded"
          : "the usual look";
  const list = SKINS.map((k) => `${k.key} (${k.name}: ${k.about})`).join("; ");
  const lines = now.lines ? "on" : "off";
  return ` The looks: ${list}. Their look now: ${has}; stronger lines ${lines}.`;
}

const SHEET_BYTES = 100 * 1024;
const LOOK_SAVED = "Your look is saved.";

// A small live example post in a look, for its sample: the whole page, shrunk. A click opens it.
function LookSample(props: { lookKey: string; name: string }) {
  return (
    <a class="look-thumb" href={`/notifications/look-preview/${props.lookKey}`}>
      <iframe
        src={`/notifications/look-preview/${props.lookKey}?small=yes`}
        title={`${props.name}, an example post`}
        loading="lazy"
        tabindex={-1}
      />
    </a>
  );
}

function LookCard(props: { look: LookChoice }) {
  const l = props.look;
  const choice = (value: string, name: string, about: string, sample: string) => (
    <div class="look-item">
      <LookSample lookKey={sample} name={name} />
      <label class="look-choice">
        <input type="radio" name="look" value={value} checked={l.skin === value} />
        <span>
          <strong>{name}</strong> - {about}
        </span>
      </label>
    </div>
  );
  return (
    <details class="card settings-card" id="look">
      <summary>
        <h2>Your Look</h2>
      </summary>
      <p class="meta">
        How Needpedia looks for you, on every page and every device you sign in on. Click an example
        to see it full size. You can also ask Yvonne to change it, or to make you a look from a few
        words.
      </p>
      <form method="post" action="/notifications/look">
        <div class="look-grid">
          {choice("", "Needpedia", "the usual look", "usual")}
          {SKINS.map((k) => choice(k.key, k.name, k.about, k.key))}
          {l.skin === "custom"
            ? choice("custom", "Made with Yvonne", "the colors Yvonne picked for you", "mine")
            : null}
          {l.sheet === ""
            ? null
            : choice("sheet", "Your style sheet", "the one you uploaded below", "sheet")}
        </div>
        <label class="look-choice">
          <input type="checkbox" name="lines" value="strong" checked={l.lines} />
          <span>
            <strong>Stronger lines</strong> - make the lines between things easier to see
          </span>
        </label>
        <button class="button button-main auth-submit" type="submit">
          Save Look
        </button>
      </form>
      <h3>Custom</h3>
      <p class="meta">
        Upload your own style sheet (a .css file). Easiest way: give an AI{" "}
        <a href="/look-guide">what our looks accept</a> and ask it to make you one.
      </p>
      <form
        class="look-drop"
        method="post"
        action="/notifications/look-sheet"
        enctype="multipart/form-data"
      >
        <p>Drop a style sheet here, or</p>
        <label class="button button-plain">
          Upload a style sheet
          <input class="look-file" type="file" name="sheet" accept=".css,text/css,text/plain" />
        </label>
        <noscript>
          <button class="button button-main" type="submit">
            Send
          </button>
        </noscript>
      </form>
      <p class="meta">
        If a look ever makes a page hard to use, open needpedia.org/look-reset to go back to the
        usual look.
      </p>
      <script src={`/browser/drop-sheet.js?v=${STAMP}`} defer></script>
    </details>
  );
}

// The example post each look's sample shows (LNP35; Tony: "we need to have an example post for
// each one"), made of the site's usual parts.
function ExamplePost() {
  return (
    <div class="look-example">
      <p class="meta">Idea - Water - 12 Dec 2026</p>
      <h1>Rain gardens for flooded streets</h1>
      <p class="meta">By Ana - 24 people tracking</p>
      <p>
        Streets on the east side flood after every big storm. A rain garden is a shallow bed of
        plants that soaks up water from roofs and roads before it reaches the drains.
      </p>
      <h2>How it would work</h2>
      <p>
        Neighbors pick a low spot, dig it out, and plant grasses that like wet feet. The city lends
        tools; a <a href="#example">how-to guide</a> covers the rest.
      </p>
      <div class="card">
        <h3>Problems this idea is for</h3>
        <ul>
          <li>Flooded basements on 49th Ave</li>
          <li>Storm drains that back up</li>
        </ul>
      </div>
      <p>
        <span class="button button-main">Track</span>{" "}
        <span class="button button-plain">Add an idea</span>
      </p>
      <label class="look-example-box">
        Comment
        <input type="text" value="Count me in for Saturday!" readonly />
      </label>
    </div>
  );
}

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

// One site announcement, as the old master admin Announcements list shows: its type, name,
// description and when it was published.
export type AdminAnnouncement = {
  id: string;
  type: string;
  name: string;
  description: string;
  at: Date;
};

// Every announcement, newest first, for the master admin Announcements list.
export async function announcementsForAdmin(db: Database): Promise<AdminAnnouncement[]> {
  const rows = await db.sql<
    {
      id: string;
      announcement_type: string;
      name: string;
      description: string;
      published_at: Date;
    }[]
  >`
    select id, announcement_type, name, description, published_at
    from notifications_announcements
    order by published_at desc, id
  `;
  return rows.map((r) => ({
    id: r.id,
    type: r.announcement_type,
    name: r.name,
    description: r.description,
    at: r.published_at,
  }));
}

// Removes one announcement, as the old master admin Destroy did.
export async function dropAnnouncement(db: Database, id: string): Promise<boolean> {
  const rows = await db.sql<{ id: string }[]>`
    delete from notifications_announcements where id = ${id} returning id
  `;
  return rows.length > 0;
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

// Every kind of notice, as the Settings page lists them: its group, what happens, and for
// messages, which always show at the message icon, no Off.
type Row = { kind: string; group: string; label: string; noOff?: boolean };
export const NOTICE_ROWS: Row[] = [
  { kind: "messages", group: "People", label: "Someone sends you a message", noOff: true },
  {
    kind: "yvonne",
    group: "People",
    label: "Yvonne, the AI helper, leaves you a note",
    noOff: true,
  },
  { kind: "friend-request", group: "People", label: "Someone sends you a friend request" },
  { kind: "wall-post", group: "People", label: "Someone posts on your Wall" },
  {
    kind: "post-comment",
    group: "Your posts and tokens",
    label: "Someone comments on your post or replies to your comment",
  },
  {
    kind: "token-reply",
    group: "Your posts and tokens",
    label: "Someone answers your question or argues in your debate",
  },
  { kind: "track:posts.edited", group: "Posts you track", label: "Someone edits it" },
  {
    kind: "track:posts.restored",
    group: "Posts you track",
    label: "Someone brings back an old version",
  },
  { kind: "track:posts.layer-added", group: "Posts you track", label: "Someone adds a layer" },
  {
    kind: "track:posts.child-added",
    group: "Posts you track",
    label: "Someone adds a Problem or Idea under it",
  },
  { kind: "track:posts.commented", group: "Posts you track", label: "Someone comments on it" },
  { kind: "track:tokens.added", group: "Posts you track", label: "Someone adds a token to it" },
  {
    kind: "track:sections.objective-added",
    group: "Posts you track",
    label: "Someone adds an objective",
  },
  {
    kind: "track:sections.interest-added",
    group: "Posts you track",
    label: "Someone says they are interested",
  },
  {
    kind: "track:sections.related-added",
    group: "Posts you track",
    label: "Someone adds related content",
  },
  {
    kind: "track:posts.access-asked",
    group: "Posts you track",
    label: "Someone asks to see it (private posts)",
  },
  { kind: "group-asked", group: "Groups", label: "Someone asks to join your group" },
  { kind: "group-joined", group: "Groups", label: "Someone joins your group" },
  { kind: "group-invited", group: "Groups", label: "You are invited to join a group" },
  { kind: "group-answered", group: "Groups", label: "Your request to join a group is answered" },
  { kind: "group-declined", group: "Groups", label: "Someone turns down your group's invitation" },
  { kind: "mod-aid", group: "Groups", label: "Your group's mod aid has an update for you" },
  {
    kind: "task-checkback",
    group: "Groups",
    label: "A task's checkback date passes and it isn't done (your posts and groups)",
  },
  {
    kind: "network",
    group: "Servers",
    label: "Another server asks to connect, parts or is cut off (master admins only)",
  },
  { kind: "gig-accepted", group: "Time Bank", label: "Someone accepts your gig" },
  { kind: "gig-awarded", group: "Time Bank", label: "Someone awards you time credit" },
  {
    kind: "receptionist-message",
    group: "Your receptionist",
    label: "It takes a message for you",
  },
  {
    kind: "receptionist-suspicious",
    group: "Your receptionist",
    label: "It turns down a question that looks suspicious",
  },
  {
    kind: "receptionist-new",
    group: "Your receptionist",
    label: "Someone new starts asking it",
  },
  {
    kind: "receptionist-flood",
    group: "Your receptionist",
    label: "It gets a flood of questions (30 or more in an hour)",
  },
  {
    kind: "receptionist-sensitive",
    group: "Your receptionist",
    label: "It finds something sensitive in your BCB",
  },
];

export const HOW = ["off", "bell", "instant", "daily"] as const;

// Every time zone people can pick for their daily email, UTC first.
const ZONES = ["UTC", ...Intl.supportedValuesOf("timeZone").filter((z) => z !== "UTC")];

// The time now in a time zone, as 11:24 AM.
function clockIn(zone: string): string {
  return new Date().toLocaleTimeString("en-US", {
    timeZone: zone,
    hour: "numeric",
    minute: "2-digit",
  });
}

// Settings: until someone saves a time zone, picks the one their browser is in, and keeps the
// "Right now there" time in step with the zone picked.
const ZONE_SCRIPT = `(function () {
  var pick = document.getElementById("field-tz");
  var now = document.getElementById("tz-now");
  if (!pick || !now) return;
  if (pick.dataset.chosen !== "yes") {
    try {
      var mine = Intl.DateTimeFormat().resolvedOptions().timeZone;
      for (var i = 0; i < pick.options.length; i++) if (pick.options[i].value === mine) pick.value = mine;
    } catch (e) {}
  }
  function show() {
    try {
      now.textContent = "Right now there: " + new Date().toLocaleTimeString("en-US",
        { timeZone: pick.value, hour: "numeric", minute: "2-digit" });
    } catch (e) {}
  }
  pick.addEventListener("change", show);
  show();
})();`;
export type How = (typeof HOW)[number];

// Sets the daily email's time (like 09:30) and the person's time zone (like America/Chicago);
// either may be "" to keep it. True when something was kept.
export async function setDaily(
  db: Database,
  personId: string,
  at: string,
  zone: string,
): Promise<boolean> {
  const okAt = /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(at);
  const okZone = ZONES.includes(zone);
  if (!okAt && !okZone) return false;
  const was = await db.sql<{ at_time: string; tz: string | null }[]>`
    select at_time, tz from notifications_daily where person_id = ${personId}
  `;
  const keepAt = okAt ? at : (was[0]?.at_time ?? "10:00");
  const keepZone = okZone ? zone : (was[0]?.tz ?? null);
  await db.sql`delete from notifications_daily where person_id = ${personId}`;
  await db.sql`
    insert into notifications_daily (person_id, at_time, tz) values (${personId}, ${keepAt}, ${keepZone})
  `;
  return true;
}

// For Yvonne (LNP41c): the kinds of updates with how this person hears about each (only those
// not on the usual Notification only), their daily email time and time zone. Short on purpose:
// it goes with every message she answers.
export async function updatesForYvonne(db: Database, personId: string): Promise<string> {
  const chosen = new Map<string, How>();
  for (const r of await db.sql<{ kind: string; how: How }[]>`
    select kind, how from notifications_choices where person_id = ${personId}
  `)
    chosen.set(r.kind, r.how);
  const daily = await db.sql<{ at_time: string; tz: string | null }[]>`
    select at_time, tz from notifications_daily where person_id = ${personId}
  `;
  const kinds = NOTICE_ROWS.map(
    (r) => `${r.kind} (${r.label}${r.noOff === true ? ", never off" : ""})`,
  );
  const theirs = NOTICE_ROWS.filter((r) => (chosen.get(r.kind) ?? "bell") !== "bell").map(
    (r) => `${r.kind}=${chosen.get(r.kind) ?? "bell"}`,
  );
  return (
    ` Kinds of updates: ${kinds.join("; ")}. Theirs: ` +
    `${theirs.length === 0 ? "all bell" : `${theirs.join(", ")}, the rest bell`}; ` +
    `daily email at ${daily[0]?.at_time ?? "10:00"}, time zone ${daily[0]?.tz ?? "not set (UTC)"}.`
  );
}

// How this person wants to hear about this kind of notice. The bell only, unless they chose.
export async function howFor(db: Database, personId: string, kind: string): Promise<How> {
  const rows = await db.sql<{ how: How }[]>`
    select how from notifications_choices where person_id = ${personId} and kind = ${kind}
  `;
  return rows[0]?.how ?? "bell";
}

// Sets how this person hears about one kind of notice (the receptionist page saves its own rows
// here, LNP39, so Settings and that page show the same choice).
export async function setHow(
  db: Database,
  personId: string,
  kind: string,
  how: How,
): Promise<void> {
  const row = NOTICE_ROWS.find((r) => r.kind === kind);
  if (row === undefined) return;
  const kept = how === "off" && row.noOff === true ? "bell" : how;
  await db.sql`delete from notifications_choices where person_id = ${personId} and kind = ${kind}`;
  await db.sql`
    insert into notifications_choices (person_id, kind, how) values (${personId}, ${kind}, ${kept})
  `;
}

// Puts a notice in line for an email: right away, or in the person's daily email.
async function queueEmail(
  db: Database,
  personId: string,
  kind: string,
  text: string,
  link: string,
  how: How,
) {
  if (how !== "instant" && how !== "daily") return;
  await db.sql`
    insert into notifications_emails (id, person_id, kind, text, link, how)
    values (${newId()}, ${personId}, ${kind}, ${text}, ${link}, ${how})
  `;
}

// Leaves a notice on one person's bell, unless they turned this kind off, and puts it in line
// for an email when they chose one.
async function leave(
  db: Database,
  personId: string,
  kind: string,
  text: string,
  link: string,
  extra: { buttons?: unknown; settle?: string | null } = {},
): Promise<void> {
  const how = await howFor(db, personId, kind);
  if (how === "off") return;
  const buttons = extra.buttons === undefined ? null : db.sql.json(extra.buttons as never);
  await db.sql`
    insert into notifications_items (id, person_id, text, link, buttons, settle_key)
    values (${newId()}, ${personId}, ${text}, ${link}, ${buttons}, ${extra.settle ?? null})
  `;
  await queueEmail(db, personId, kind, text, link, how);
}

// One admin notice, as the old master admin Admin Notifications page showed it: the message,
// who it is for, and when it was made.
export type AdminNotice = {
  id: string;
  message: string;
  personId: string | null;
  at: Date;
};

// Every admin notice, newest first.
export async function adminNotices(db: Database): Promise<AdminNotice[]> {
  const rows = await db.sql<
    { id: string; message: string; person_id: string | null; at: Date }[]
  >`select id, message, person_id, at from notifications_admin_notices order by at desc, id`;
  return rows.map((r) => ({ id: r.id, message: r.message, personId: r.person_id, at: r.at }));
}

// One admin notice by its id.
export async function adminNotice(db: Database, id: string): Promise<AdminNotice | null> {
  const rows = await db.sql<
    { id: string; message: string; person_id: string | null; at: Date }[]
  >`select id, message, person_id, at from notifications_admin_notices where id = ${id}`;
  const r = rows[0];
  if (r === undefined) return null;
  return { id: r.id, message: r.message, personId: r.person_id, at: r.at };
}

// Makes a new admin notice and gives back its id.
export async function addAdminNotice(
  db: Database,
  values: { message: string; personId: string | null },
): Promise<string> {
  const id = newId();
  await db.sql`
    insert into notifications_admin_notices (id, message, person_id)
    values (${id}, ${values.message}, ${values.personId})
  `;
  return id;
}

// Changes an admin notice. Gives back false when there is no such row.
export async function saveAdminNotice(
  db: Database,
  id: string,
  values: { message: string; personId: string | null },
): Promise<boolean> {
  const rows = await db.sql<{ id: string }[]>`
    update notifications_admin_notices
    set message = ${values.message}, person_id = ${values.personId}
    where id = ${id}
    returning id
  `;
  return rows.length > 0;
}

// Removes an admin notice. Gives back false when there is no such row.
export async function removeAdminNotice(db: Database, id: string): Promise<boolean> {
  const rows = await db.sql<{ id: string }[]>`
    delete from notifications_admin_notices where id = ${id} returning id
  `;
  return rows.length > 0;
}

// The old site's emails end with this line.
const FOOT = "If you have any questions or other feedback let us know at Needpedia@gmail.com";

// The time now in a time zone, as 09:05 (24 hours), and as minutes after midnight.
function minutesIn(zone: string, at: Date): number {
  let shown: string;
  try {
    shown = new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(at);
  } catch {
    shown = at.toISOString().slice(11, 16);
  }
  const [h, m] = shown.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

// Leaves a notice for one person. Kind is one of the kinds in NOTICE_ROWS.
export async function notifyPerson(
  db: Database,
  personId: string,
  text: string,
  link: string,
  kind: string,
): Promise<void> {
  await leave(db, personId, kind, text, link);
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
    // Delete account: this room's share of what the person made goes.
    kit.events.on("accounts.deleted", async (event) => {
      const p = event.data["person"];
      if (typeof p !== "string") return;
      await kit.db.sql`delete from notifications_tracks where person_id = ${p}`;
      await kit.db.sql`delete from notifications_items where person_id = ${p}`;
      await kit.db.sql`delete from notifications_choices where person_id = ${p}`;
      await kit.db.sql`delete from notifications_daily where person_id = ${p}`;
    });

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
        // Nothing about a private post goes to someone who may not see it (LNP54b).
        if (!(await personMaySee(kit.db, t.person_id, postId))) continue;
        await leave(kit.db, t.person_id, `track:${event.kind}`, text, link);
      }
    };
    for (const kind of Object.keys(SAYS)) kit.events.on(kind, tell);
    // Time Gigs: the old site told the person who offered a gig when someone accepted it, and
    // the person awarded its credit who gave it, each with a link to the other person's page.
    const gigNotice = (kind: string, says: (who: string) => string) => async (event: HubEvent) => {
      const to = event.data["to"];
      const actorId = event.actor.personId;
      if (typeof to !== "string" || actorId === null || to === actorId) return;
      const who = (await nameOf(kit.db, actorId)) ?? "Someone";
      await leave(kit.db, to, kind, says(who), `/posts/by/${encodeURIComponent(who)}`);
    };
    kit.events.on(
      "bartering.gig-accepted",
      gigNotice("gig-accepted", (who) => `${who} accepted your gig`),
    );
    kit.events.on(
      "bartering.gig-awarded",
      gigNotice("gig-awarded", (who) => `You were awarded time credit by ${who}`),
    );
    // Groups: asked to join, joined, left, invited, answered. The groups room writes the words.
    kit.events.on("groups.notice", async (event) => {
      const { to, says, link, key } = event.data;
      if (typeof to !== "string" || typeof says !== "string" || typeof link !== "string") return;
      if (to === event.actor.personId) return;
      const buttons = buttonsFrom(event.data["buttons"]);
      const settle = typeof key === "string" ? key : null;
      const topic = typeof event.data["topic"] === "string" ? event.data["topic"] : "asked";
      await leave(kit.db, to, `group-${topic}`, says, link, {
        ...(buttons.length === 0 ? {} : { buttons }),
        settle,
      });
    });
    // Posts: one person told of a comment, a reply, or an edit. The posts room writes the words.
    kit.events.on("posts.notice", async (event) => {
      const { to, says, link } = event.data;
      if (typeof to !== "string" || typeof says !== "string" || typeof link !== "string") return;
      if (to === event.actor.personId || !link.startsWith("/") || link.startsWith("//")) return;
      const kind = event.data["topic"] === "wall" ? "wall-post" : "post-comment";
      await leave(kit.db, to, kind, says.slice(0, 500), link);
    });
    // The question a notice asked was answered: its buttons go.
    kit.events.on("groups.settled", async (event) => {
      const key = event.data["key"];
      if (typeof key !== "string") return;
      await kit.db.sql`update notifications_items set buttons = null where settle_key = ${key}`;
    });
    // Messages always show at the message icon; an email comes too when the person chose one.
    kit.events.on("messages.sent", async (event) => {
      const conversation = event.data["conversationId"];
      const from = event.actor.personId;
      if (typeof conversation !== "string" || from === null) return;
      const who = (await nameOf(kit.db, from)) ?? "Someone";
      for (const to of await membersOf(kit.db, conversation)) {
        if (to === from) continue;
        const how = await howFor(kit.db, to, "messages");
        const says = `You received a new message from ${who}`;
        await queueEmail(kit.db, to, "messages", says, `/messages/c/${conversation}`, how);
      }
    });

    // Sends the emails waiting in line, as the old site worded them: each one right away, and
    // each person's daily email at the time they chose in their time zone (10:00 UTC until
    // they choose). A send that fails is marked and not tried again.
    const send = async (to: string, subject: string, text: string): Promise<boolean> => {
      try {
        await kit.email.send({ to, subject, text });
        return true;
      } catch (e) {
        console.log(`Email "${subject}" not sent: ${String(e)}`);
        return false;
      }
    };
    type Waiting = { id: string; person_id: string; kind: string; text: string; link: string };
    const sendNow = async () => {
      const rows = await kit.db.sql<Waiting[]>`
        update notifications_emails set sent_at = now()
        where id in (
          select id from notifications_emails where how = 'instant' and sent_at is null
          order by at limit 50
        )
        returning id, person_id, kind, text, link
      `;
      for (const r of rows) {
        const email = await kit.auth.emailOfPerson(r.person_id);
        if (email === null) continue;
        const name = (await nameOf(kit.db, r.person_id)) ?? "";
        const link = kit.home + r.link;
        const ok =
          r.kind === "messages"
            ? await send(email, "New Message", `Hello ${name}!\n\n${r.text}\n${link}\n\n${FOOT}`)
            : await send(
                email,
                "Notification",
                `Hi ${name}!\n\nyou have a notification\n\n${r.text}\n${link}\n\n${FOOT}`,
              );
        if (!ok) await kit.db.sql`update notifications_emails set failed = true where id = ${r.id}`;
      }
    };
    const sendDaily = async () => {
      const at = new Date();
      const people = await kit.db.sql<
        { person_id: string; at_time: string | null; tz: string | null }[]
      >`
        select w.person_id, d.at_time, d.tz from
          (select distinct person_id from notifications_emails where how = 'daily' and sent_at is null) w
          left join notifications_daily d on d.person_id = w.person_id
      `;
      for (const p of people) {
        const [h, m] = (p.at_time ?? "10:00").split(":").map(Number);
        const due = (h ?? 10) * 60 + (m ?? 0);
        // Due within the half hour after the chosen time, and not already sent today.
        if ((minutesIn(p.tz ?? "UTC", at) - due + 1440) % 1440 >= 30) continue;
        const last = await kit.db.sql<{ n: number }[]>`
          select count(*)::int as n from notifications_emails
          where person_id = ${p.person_id} and how = 'daily' and sent_at > now() - interval '2 hours'
        `;
        if ((last[0]?.n ?? 0) > 0) continue;
        const rows = await kit.db.sql<Waiting[]>`
          update notifications_emails set sent_at = now()
          where person_id = ${p.person_id} and how = 'daily' and sent_at is null
          returning id, person_id, kind, text, link
        `;
        const email = await kit.auth.emailOfPerson(p.person_id);
        if (email === null || rows.length === 0) continue;
        const name = (await nameOf(kit.db, p.person_id)) ?? "";
        const lines = rows.map((r) => `${r.text}\n${kit.home}${r.link}`).join("\n\n");
        const text =
          `Hi ${name}!\n\nToday's Activity:\n\n${lines}\n\n` +
          `See all your notification by clicking here: ${kit.home}/notifications\n\n${FOOT}`;
        if (!(await send(email, "Today's Notifications", text)))
          await kit.db
            .sql`update notifications_emails set failed = true where person_id = ${p.person_id}
            and sent_at > now() - interval '1 minute' and how = 'daily'`;
      }
    };
    kit.every(5000, async () => {
      await sendNow();
      await sendDaily();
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

    // Settings (old address /users/edit). The old page let people pick None, Daily or Instant
    // emails for messages and tracked posts. Tony (7 Dec 2026) asked for a better one: every
    // kind of notice gets its own row, each Off, the bell only, the bell and an email right
    // away, or the bell and a daily email, with one picker to set every row at once. Below:
    // the account and the devices signed in.
    router.get("/settings", async (c) => {
      const actor = await actorOf(kit.db, c);
      const me = actor.personId;
      if (me === null) return c.redirect("/accounts/sign-in", 303);
      const chosen = new Map<string, How>();
      for (const r of await kit.db.sql<{ kind: string; how: How }[]>`
        select kind, how from notifications_choices where person_id = ${me}
      `)
        chosen.set(r.kind, r.how);
      const daily = await kit.db.sql<{ at_time: string; tz: string | null }[]>`
        select at_time, tz from notifications_daily where person_id = ${me}
      `;
      const tz = daily[0]?.tz ?? null;
      const words = (row: Row): Record<How, string> => ({
        off: "Off",
        bell: row.noOff === true ? "Message icon only" : "Notification only",
        instant: row.noOff === true ? "Icon + email right away" : "Notification + email right away",
        daily: row.noOff === true ? "Icon + daily email" : "Notification + daily email",
      });
      const groups = [...new Set(NOTICE_ROWS.map((r) => r.group))];
      const note = c.req.query("note");
      const body = (
        <div class="settings-page">
          <p>
            <a class="button button-plain" href="/wall">
              Back to my account
            </a>
          </p>
          <h1 class="center">Settings</h1>
          {note === undefined ? null : <p class="notice">{note.slice(0, 300)}</p>}
          <details class="card settings-card" id="updates">
            <summary>
              <h2>Your Updates</h2>
            </summary>
            <p class="meta">
              Choose how you hear about each thing. Emails start once NP Light sends emails; your
              choices are kept until then.
            </p>
            <form class="settings-all" method="post" action="/notifications/settings">
              <label for="field-all">Set every row to</label>
              <select id="field-all" name="all">
                <option value="bell">Notification only</option>
                <option value="instant">Notification + email right away</option>
                <option value="daily">Notification + daily email</option>
                <option value="off">Off</option>
              </select>
              <button class="button button-plain" type="submit">
                Set all
              </button>
            </form>
            <form method="post" action="/notifications/settings">
              {groups.map((g) => (
                <div class="settings-group">
                  <h4>{g}</h4>
                  {NOTICE_ROWS.filter((r) => r.group === g).map((r) => {
                    const now = chosen.get(r.kind) ?? "bell";
                    const id = `field-${r.kind.replace(/[^a-z0-9]+/g, "-")}`;
                    return (
                      <div class="settings-row">
                        <label for={id}>{r.label}</label>
                        <select id={id} name={`how:${r.kind}`}>
                          {HOW.filter((h) => !(h === "off" && r.noOff === true)).map((h) => (
                            <option value={h} selected={h === now}>
                              {words(r)[h]}
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  })}
                </div>
              ))}
              <div class="settings-row">
                <label for="field-daily_at">Daily email at</label>
                <input
                  id="field-daily_at"
                  name="daily_at"
                  type="time"
                  value={daily[0]?.at_time ?? "10:00"}
                />
              </div>
              <div class="settings-row">
                <label for="field-tz">
                  Your time zone
                  <small class="settings-now meta" id="tz-now">
                    Right now there: {clockIn(tz ?? "UTC")}
                  </small>
                </label>
                <select id="field-tz" name="tz" data-chosen={tz === null ? "" : "yes"}>
                  {ZONES.map((z) => (
                    <option value={z} selected={z === (tz ?? "UTC")}>
                      {z.replace(/_/g, " ")}
                    </option>
                  ))}
                </select>
              </div>
              <script dangerouslySetInnerHTML={{ __html: ZONE_SCRIPT }} />
              <button class="button button-main auth-submit" type="submit">
                Save Changes
              </button>
            </form>
          </details>
          <LookCard look={await lookOf(kit.db, me)} />
          <SubscriptionsCard
            subs={await subscriptionsOf(kit.db, me)}
            payReady={kit.payments.ready}
          />
          <details class="card settings-card" id="group-symposiums">
            <summary>
              <h2>Group Symposiums</h2>
            </summary>
            <GroupSymposiumSwitch on={await inGroupSymposiums(kit.db, me)} back="/Settings" />
          </details>
          {await accountSettings(c, kit)}
          <script src={`/browser/open-section.js?v=${STAMP}`} defer></script>
        </div>
      );
      return screen(c, kit, "Settings", body);
    });

    // Each person's look (LNP35): every page loads this after the site's own look. Nothing for a
    // visitor or the usual look. With try (a look's key), that look alone, for its example.
    router.get("/look.css", async (c) => {
      const tryKey = c.req.query("try") ?? "";
      const actor = await actorOf(kit.db, c);
      const mine = actor.personId === null ? null : await lookOf(kit.db, actor.personId);
      let css = "";
      if (tryKey === "mine" || tryKey === "sheet") {
        if (mine !== null)
          css = lookSheet({
            ...mine,
            skin: tryKey === "sheet" ? "sheet" : mine.skin,
            lines: false,
          });
      } else if (tryKey !== "") {
        css = lookSheet({ skin: tryKey, custom: customLook({}), sheet: "", lines: false });
      } else if (mine !== null) css = lookSheet(mine);
      return c.body(css, 200, {
        "content-type": "text/css; charset=utf-8",
        "cache-control": "private, no-cache",
      });
    });

    // A look's example post, full size (or small, for its sample in Settings), with Use this look.
    router.get("/look-preview/:key", async (c) => {
      const key = c.req.param("key");
      const named = SKINS.find((k) => k.key === key);
      const known = named !== undefined || ["usual", "mine", "sheet"].includes(key);
      if (!known) return c.notFound();
      const name =
        named?.name ??
        (key === "usual" ? "Needpedia" : key === "mine" ? "Made with Yvonne" : "Your style sheet");
      const small = c.req.query("small") === "yes";
      const use = named?.key ?? (key === "usual" ? "" : key === "mine" ? "custom" : "sheet");
      const page = (
        <html lang="en" data-mode="light" data-view="plain">
          <head>
            <meta charset="utf-8" />
            <meta name="viewport" content="width=device-width, initial-scale=1" />
            <title>{name} - Needpedia</title>
            <link rel="stylesheet" href={`/theme/theme.css?v=${STAMP}`} />
            <link rel="stylesheet" href={`/theme/fonts.css?v=${STAMP}`} />
            <link rel="stylesheet" href={`/theme/look-light.css?v=${STAMP}`} />
            {key === "usual" ? null : (
              <link rel="stylesheet" href={`/notifications/look.css?try=${key}&v=${STAMP}`} />
            )}
          </head>
          <body>
            <header>
              <a class="brand" href={small ? "#example" : "/posts"}>
                Needpedia
              </a>
            </header>
            <main>
              {small ? null : (
                <form class="look-use" method="post" action="/notifications/look">
                  <strong>{name}</strong>
                  <input type="hidden" name="look" value={use} />
                  <input type="hidden" name="keep_lines" value="yes" />
                  <button class="button button-main" type="submit">
                    Use this look
                  </button>
                  <a class="button button-plain" href="/Settings#look">
                    Back to Settings
                  </a>
                </form>
              )}
              <ExamplePost />
            </main>
          </body>
        </html>
      );
      return c.html(`<!doctype html>${page}`);
    });

    // What our looks accept (LNP35), public, for people to hand to an AI: Tony, "Most users will
    // simply pass that to an AI and have it make a style sheet." Old address /look-guide.
    router.get("/look-guide", (c) => c.html(`<!doctype html>${LOOK_GUIDE}`));

    // Back to the usual look (old address /look-reset): a plain page with none of the person's
    // look on it, so it works even when an uploaded sheet broke the others.
    router.get("/look-reset", (c) =>
      c.html(
        `<!doctype html>${(
          <html lang="en">
            <head>
              <meta charset="utf-8" />
              <meta name="viewport" content="width=device-width, initial-scale=1" />
              <title>Back to the usual look - Needpedia</title>
            </head>
            <body>
              <h1>Back to the usual look</h1>
              <p>
                This puts Needpedia back to its usual look for you. Your uploaded sheet is kept.
              </p>
              <form method="post" action="/notifications/look">
                <input type="hidden" name="look" value="usual" />
                <button type="submit">Use the usual look</button>
              </form>
            </body>
          </html>
        )}`,
      ),
    );

    // Save Look (LNP35): a named look, theirs, or the usual one, and stronger lines; then back to
    // Settings. From an example page (keep_lines), the lines choice stays as it was.
    router.post("/look", async (c) => {
      const actor = await actorOf(kit.db, c);
      const me = actor.personId;
      if (me === null) return c.redirect("/accounts/sign-in", 303);
      if (!allowed(actor, "notifications.choose", { ownerId: me, members: [] }))
        return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody();
      const field = (k: string): string => {
        const v = form[k];
        return typeof v === "string" ? v : "";
      };
      await setLook(kit.db, me, field("look"));
      if (field("keep_lines") !== "yes") await setLines(kit.db, me, field("lines") === "strong");
      return c.redirect(`/Settings?note=${encodeURIComponent(LOOK_SAVED)}#look`, 303);
    });

    // An uploaded style sheet (LNP35): checked, kept, and used as their look straight away.
    router.post("/look-sheet", async (c) => {
      const actor = await actorOf(kit.db, c);
      const me = actor.personId;
      if (me === null) return c.redirect("/accounts/sign-in", 303);
      if (!allowed(actor, "notifications.choose", { ownerId: me, members: [] }))
        return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody();
      const file = form["sheet"];
      const back = (note: string) =>
        c.redirect(`/Settings?note=${encodeURIComponent(note)}#look`, 303);
      if (!(file instanceof File) || file.size === 0) return back("Please pick a style sheet.");
      if (file.size > SHEET_BYTES) return back("A style sheet can be up to 100 KB.");
      const raw = new TextDecoder().decode(new Uint8Array(await file.arrayBuffer()));
      const clean = cleanSheet(raw);
      if (clean.css === "") return back("That file has no style rules in it.");
      const before = await lookOf(kit.db, me);
      await keepLook(kit.db, me, { ...before, skin: "sheet", sheet: clean.css });
      const left =
        clean.removed.length === 0 ? "" : ` Taken out (not allowed): ${clean.removed.join(", ")}.`;
      return back(`Your style sheet is your look now.${left}`);
    });

    // Save Changes, or Set all: keeps each row's choice, then back to Settings.
    router.post("/settings", async (c) => {
      const actor = await actorOf(kit.db, c);
      const me = actor.personId;
      if (me === null) return c.redirect("/accounts/sign-in", 303);
      if (!allowed(actor, "notifications.choose", { ownerId: me, members: [] })) {
        return c.redirect("/accounts/sign-in", 303);
      }
      const form = await c.req.parseBody();
      const isHow = (v: unknown): v is How =>
        typeof v === "string" && (HOW as readonly string[]).includes(v);
      const all = form["all"];
      for (const r of NOTICE_ROWS) {
        let how = isHow(all) ? all : form[`how:${r.kind}`];
        if (!isHow(how)) continue;
        if (how === "off" && r.noOff === true) how = "bell";
        await kit.db
          .sql`delete from notifications_choices where person_id = ${me} and kind = ${r.kind}`;
        await kit.db.sql`
          insert into notifications_choices (person_id, kind, how) values (${me}, ${r.kind}, ${how})
        `;
      }
      const at = form["daily_at"];
      const zone = form["tz"];
      await setDaily(
        kit.db,
        me,
        typeof at === "string" ? at : "",
        typeof zone === "string" ? zone : "",
      );
      const done = encodeURIComponent("Your settings have been saved.");
      return c.redirect(`/Settings?note=${done}#updates`, 303);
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

    // The old What's New page (announcements/index): every announcement, newest first, each
    // with its date (a link to itself), its coloured type, its name and its words.
    router.get("/announcements", async (c) => {
      const list = await announcementsForAdmin(kit.db);
      const months = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
      const day = (d: Date) =>
        `${months[d.getUTCMonth()] ?? ""} ${String(d.getUTCDate()).padStart(2, "0")}`;
      const tone = (t: string) =>
        t === "update" ? "text-warning" : t === "fix" ? "text-danger" : "text-success";
      const titled = (t: string) =>
        t
          .replace(/_/g, " ")
          .trim()
          .replace(/\b\w/g, (ch) => ch.toUpperCase());
      // The words as the old simple_format wrote them: a paragraph per blank line.
      const paragraphs = (words: string) =>
        words
          .split(/\r?\n\s*\r?\n/)
          .filter((x) => x.trim() !== "")
          .map((para) => (
            <p>{para.split(/\r?\n/).map((line, i) => (i === 0 ? line : [<br />, line]))}</p>
          ));
      const body = (
        <div class="whats-new">
          <h1>What's New</h1>
          <div class="card">
            {list.map((a, i) => (
              <>
                {i === 0 ? null : <hr />}
                <div class="announcement" id={`announcement_${a.id}`}>
                  <div class="announcement-day">
                    <a href={`/announcements#announcement_${a.id}`}>
                      <strong>{day(a.at)}</strong>
                    </a>
                  </div>
                  <div class="announcement-words">
                    <strong class={tone(a.type)}>{titled(a.type)}:</strong>{" "}
                    <strong>{a.name}</strong>
                    {paragraphs(a.description)}
                  </div>
                </div>
              </>
            ))}
            {list.length === 0 ? <div>Exciting stuff coming very soon!</div> : null}
          </div>
        </div>
      );
      return screen(c, kit, "What's New", body, { bare: true });
    });

    router.post("/track/:postId", async (c) => {
      const postId = (await postIdFor(kit.db, c.req.param("postId"))) ?? "";
      if (!isId(postId)) return c.notFound();
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null || !allowed(actor, "notifications.follow"))
        return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody();
      const yes = (k: string) => form[k] === "yes";
      if (!yes("stop") && (await openPost(kit.db, actor, postId, false)) === null)
        return c.notFound();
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

// A notification as the admin Notifications list (the old dashboards/notification) shows it:
// who got it, what it says, where it leads, and whether it was read.
export type AdminItem = {
  id: string;
  personId: string;
  text: string;
  link: string;
  seen: boolean;
  at: Date;
};

// Every notification, newest first (or just one by its ID). At most 100000.
export async function adminItems(db: Database, id: string | null = null): Promise<AdminItem[]> {
  if (id !== null && !isId(id)) return [];
  const one = id === null ? db.sql`` : db.sql`where id = ${id}`;
  const rows = await db.sql<
    { id: string; person_id: string; text: string; link: string; seen: boolean; at: Date }[]
  >`
    select id, person_id, text, link, seen, at from notifications_items ${one}
    order by at desc, id limit 100000
  `;
  return rows.map((r) => ({
    id: r.id,
    personId: r.person_id,
    text: r.text,
    link: r.link,
    seen: r.seen,
    at: r.at,
  }));
}

// The admin Destroy on a notification.
export async function adminDropItem(db: Database, id: string): Promise<boolean> {
  if (!isId(id)) return false;
  const rows = await db.sql<{ id: string }[]>`
    delete from notifications_items where id = ${id} returning id
  `;
  return rows.length > 0;
}
