// Room 5: Reactions and flags. A 0 to 5 rating, a Lol vote and a like, each kept on its own,
// so giving one never clears another. Flags send a post to the admins for review.
// The Vyybe Meter: people's own row of vyybes on every post (wiki posts too) and every time bank
// gig, one tap each; the gear picks which vyybes are on it.
import type { Context } from "hono";
import type { Child } from "hono/jsx";
import type { Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { isId, newId } from "../../core/ids/offers.ts";
import { actorOf, allowed } from "../../core/permissions/offers.ts";
import { Button, Hidden, Icon, Modal, TextArea } from "../../theme/offers.tsx";
import { openPost, postAddress } from "../posts/offers.tsx";
import { fediverseName, screen } from "../accounts/offers.tsx";
import { gigHolder } from "../bartering/offers.tsx";

export type Summary = {
  average: number | null;
  ratings: number;
  lols: number;
  likes: number;
  flags: number;
  mine: { score: number | null; lol: boolean; liked: boolean; flagged: boolean };
};

// What everyone, and this person, gave a post.
export async function summaryOf(
  db: Database,
  postId: string,
  personId: string | null,
): Promise<Summary> {
  const all = await db.sql<
    { average: string | null; ratings: string; lols: string; likes: string }[]
  >`
    select avg(score)::text as average, count(score)::text as ratings,
      count(*) filter (where lol)::text as lols, count(*) filter (where liked)::text as likes
    from reactions_given where post_id = ${postId}
  `;
  const flagRows = await db.sql<{ n: string }[]>`
    select count(*)::text as n from reactions_flags where post_id = ${postId} and open
  `;
  const row = all[0];
  let mine = { score: null as number | null, lol: false, liked: false, flagged: false };
  if (personId !== null) {
    const m = await db.sql<{ score: number | null; lol: boolean; liked: boolean }[]>`
      select score, lol, liked from reactions_given
      where post_id = ${postId} and person_id = ${personId}
    `;
    const f = await db.sql<{ id: string }[]>`
      select id from reactions_flags
      where post_id = ${postId} and person_id = ${personId} and open
    `;
    mine = {
      score: m[0]?.score ?? null,
      lol: m[0]?.lol ?? false,
      liked: m[0]?.liked ?? false,
      flagged: f.length > 0,
    };
  }
  return {
    average: row?.average === null || row?.average === undefined ? null : Number(row.average),
    ratings: Number(row?.ratings ?? 0),
    lols: Number(row?.lols ?? 0),
    likes: Number(row?.likes ?? 0),
    flags: Number(flagRows[0]?.n ?? 0),
    mine,
  };
}

// The average rating of each post in a list, for ranking ideas. Unrated posts are left out.
export async function averagesOf(db: Database, postIds: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (postIds.length === 0) return out;
  const rows = await db.sql<{ post_id: string; average: string }[]>`
    select post_id, avg(score)::text as average from reactions_given
    where post_id in ${db.sql(postIds)} and score is not null group by post_id
  `;
  for (const r of rows) out.set(r.post_id, Number(r.average));
  return out;
}

// The points total of each post in a list, as the old site's search results show it: every
// score added up, with Lol (6) left out. Posts nobody rated are 0.
export async function pointsOf(db: Database, postIds: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  for (const id of postIds) out.set(id, 0);
  if (postIds.length === 0) return out;
  const rows = await db.sql<{ post_id: string; total: string }[]>`
    select post_id, sum(score)::text as total from reactions_given
    where post_id in ${db.sql(postIds)} and score is not null and score <> 6 group by post_id
  `;
  for (const r of rows) out.set(r.post_id, Number(r.total));
  return out;
}

// The open flags, newest first, for the admins.
export async function openFlags(
  db: Database,
): Promise<{ id: string; postId: string; personId: string; reason: string; at: Date }[]> {
  const rows = await db.sql<
    { id: string; post_id: string; person_id: string; reason: string; at: Date }[]
  >`
    select id, post_id, person_id, reason, at from reactions_flags where open order by at desc
  `;
  return rows.map((r) => ({
    id: r.id,
    postId: r.post_id,
    personId: r.person_id,
    reason: r.reason,
    at: r.at,
  }));
}

export type AnyFlag = {
  id: string;
  // What was flagged: a post, or a comment or old version inside one.
  kind: "post" | "comment" | "version";
  itemId: string;
  postId: string;
  personId: string;
  reason: string;
  at: Date;
};

// Every open flag, on posts and on things inside them, newest first, for the admins' Flags page.
export async function allOpenFlags(db: Database): Promise<AnyFlag[]> {
  const rows = await db.sql<
    {
      id: string;
      kind: string;
      item_id: string;
      post_id: string;
      person_id: string;
      reason: string;
      at: Date;
    }[]
  >`
    select id, 'post' as kind, post_id as item_id, post_id, person_id, reason, at
    from reactions_flags where open
    union all
    select id, item_kind as kind, item_id, post_id, person_id, reason, at
    from reactions_item_flags where open
    order by at desc, id
  `;
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind === "comment" ? "comment" : r.kind === "version" ? "version" : "post",
    itemId: r.item_id,
    postId: r.post_id,
    personId: r.person_id,
    reason: r.reason,
    at: r.at,
  }));
}

// One open flag by its id, for the master admin Flags page. Null when it is gone.
export async function openFlagById(db: Database, id: string): Promise<AnyFlag | null> {
  const rows = await db.sql<
    {
      id: string;
      kind: string;
      item_id: string;
      post_id: string;
      person_id: string;
      reason: string;
      at: Date;
    }[]
  >`
    select id, 'post' as kind, post_id as item_id, post_id, person_id, reason, at
    from reactions_flags where id = ${id} and open
    union all
    select id, item_kind as kind, item_id, post_id, person_id, reason, at
    from reactions_item_flags where id = ${id} and open
  `;
  const r = rows[0];
  if (r === undefined) return null;
  return {
    id: r.id,
    kind: r.kind === "comment" ? "comment" : r.kind === "version" ? "version" : "post",
    itemId: r.item_id,
    postId: r.post_id,
    personId: r.person_id,
    reason: r.reason,
    at: r.at,
  };
}

// The open flags on one post, oldest first, for its admin page.
export async function flagsOnPost(
  db: Database,
  postId: string,
): Promise<{ personId: string; reason: string }[]> {
  const rows = await db.sql<{ person_id: string; reason: string }[]>`
    select person_id, reason from reactions_flags where post_id = ${postId} and open order by at, id
  `;
  return rows.map((r) => ({ personId: r.person_id, reason: r.reason }));
}

// Closes a flag once an admin has looked at it.
export async function closeFlag(db: Database, id: string): Promise<void> {
  await db.sql`update reactions_flags set open = false where id = ${id}`;
}

// How many people gave each score, and the points total the old site showed (Lol not counted).
export async function scoreCounts(
  db: Database,
  postId: string,
): Promise<{ counts: Map<number, number>; total: number }> {
  const rows = await db.sql<{ score: number; n: string }[]>`
    select score, count(*)::text as n from reactions_given
    where post_id = ${postId} and score is not null group by score
  `;
  const counts = new Map<number, number>();
  let total = 0;
  for (const r of rows) {
    counts.set(r.score, Number(r.n));
    // The old site never counted a score of 6 in the points total.
    if (r.score !== 6) total += r.score * Number(r.n);
  }
  return { counts, total };
}

// The Rate box that opens from the points heading, as the old site's pop-up: the number of
// people who gave each score, and pressing a number gives that score.
export function RatingModal(props: {
  postId: string;
  title: string;
  summary: Summary;
  counts: Map<number, number>;
  id?: string;
  back?: string;
}) {
  const s = props.summary;
  const base = `/reactions/${props.postId}`;
  return (
    <Modal id={props.id ?? "rate"} title={`Rate ${props.title}`}>
      <div class="rating-grid">
        {[0, 1, 2, 3, 4, 5].map((n) => (
          <b>{n}:</b>
        ))}
        <b>Lol:</b>
        {[0, 1, 2, 3, 4, 5].map((n) => (
          <form method="post" action={`${base}/rate`}>
            <Hidden name="score" value={String(n)} />
            {props.back === undefined ? null : <Hidden name="back" value={props.back} />}
            <button class={s.mine.score === n ? "as-link mine" : "as-link"} type="submit">
              {String(props.counts.get(n) ?? 0)}
            </button>
          </form>
        ))}
        <form method="post" action={`${base}/lol`}>
          {props.back === undefined ? null : <Hidden name="back" value={props.back} />}
          <button class={s.mine.lol ? "as-link mine" : "as-link"} type="submit">
            {String(s.lols)}
          </button>
        </form>
      </div>
    </Modal>
  );
}

// How many people shared a post, and whether this person did.
export async function sharesOf(
  db: Database,
  postId: string,
  personId: string | null,
): Promise<{ count: number; mine: boolean }> {
  const rows = await db.sql<{ person_id: string }[]>`
    select person_id from reactions_shares where post_id = ${postId}
  `;
  return {
    count: rows.length,
    mine: personId !== null && rows.some((r) => r.person_id === personId),
  };
}

// The newest shares on the whole site: which post, who, when.
export async function recentShares(
  db: Database,
  limit: number,
): Promise<{ postId: string; personId: string; at: Date }[]> {
  const rows = await db.sql<{ post_id: string; person_id: string; at: Date }[]>`
    select post_id, person_id, at from reactions_shares order by at desc limit ${limit}
  `;
  return rows.map((r) => ({ postId: r.post_id, personId: r.person_id, at: r.at }));
}

// The posts one person shared, newest first, as IDs.
export async function sharedBy(db: Database, personId: string): Promise<string[]> {
  const rows = await db.sql<{ post_id: string }[]>`
    select post_id from reactions_shares where person_id = ${personId} order by at desc limit 100
  `;
  return rows.map((r) => r.post_id);
}

// The posts one person liked, as IDs (the old Wall's Liked Posts).
export async function likedBy(db: Database, personId: string): Promise<string[]> {
  const rows = await db.sql<{ post_id: string }[]>`
    select post_id from reactions_given where person_id = ${personId} and liked limit 100
  `;
  return rows.map((r) => r.post_id);
}

// The Report post and Share buttons under a post, as on the old site.
export function ReportShare(props: {
  postId: string;
  summary: Summary;
  shares: { count: number; mine: boolean };
  signedIn: boolean;
  bare?: boolean;
}) {
  const s = props.summary;
  const base = `/reactions/${props.postId}`;
  if (!props.signedIn) {
    return (
      <>
        <span>
          <span>{s.flags}</span> flags
        </span>
        <span>
          <span>{s.likes}</span> likes
        </span>
        <span>
          <span>{props.shares.count}</span> shares
        </span>
      </>
    );
  }
  return (
    <>
      {props.bare === true ? null : <strong>Report post:</strong>}
      <span class="count-button">
        {s.mine.flagged ? (
          <form method="post" action={`${base}/unflag`}>
            <button class="button button-main" type="submit" title="Un-Flag this post">
              <Icon name="flag" label="Un-Flag this post" />
            </button>
          </form>
        ) : (
          <a class="button button-plain" href="#flag-post" title="Flag this post">
            <Icon name="flag-checkered" label="Flag this post" />
          </a>
        )}
        <span>{s.flags}</span>
      </span>
      {props.bare === true ? null : <strong>Share:</strong>}
      <span class="count-button">
        {props.shares.mine ? (
          <span class="button button-main" title="Already Shared by me">
            <Icon name="share" label="Already Shared by me" />
          </span>
        ) : (
          <form method="post" action={`${base}/share`}>
            <button class="button button-plain" type="submit" title="Share this post">
              <Icon name="share" label="Share this post" />
            </button>
          </form>
        )}
        <span>{props.shares.count}</span>
      </span>
      {s.mine.flagged ? null : (
        <Modal id="flag-post" title="Flag this post">
          <form method="post" action={`${base}/flag`}>
            <TextArea label="Reason" name="reason" quiet id="flag-post-reason" />
            <Button label="Create" />
          </form>
        </Modal>
      )}
    </>
  );
}

// The comments and versions of a post this person flagged.
export async function myItemFlags(
  db: Database,
  postId: string,
  personId: string | null,
): Promise<Set<string>> {
  if (personId === null) return new Set();
  const rows = await db.sql<{ item_id: string }[]>`
    select item_id from reactions_item_flags
    where post_id = ${postId} and person_id = ${personId} and open
  `;
  return new Set(rows.map((r) => r.item_id));
}

// How many open flags each comment or version of a post has.
export async function itemFlagCounts(db: Database, postId: string): Promise<Map<string, number>> {
  const rows = await db.sql<{ item_id: string; n: number }[]>`
    select item_id, count(*)::int as n from reactions_item_flags
    where post_id = ${postId} and open group by item_id
  `;
  return new Map(rows.map((r) => [r.item_id, r.n]));
}

// The Vyybe Meter. Each vyybe has a short key (kept in the tables), the name people see, and its
// emoji written as character numbers, since code holds English letters only.
// A far one is a post from another server, kept for the Fediverse feed.
export type VyybeKind = "post" | "gig" | "far";
type Vyybe = { key: string; name: string; marks: number[] };
const V = (key: string, name: string, ...marks: number[]): Vyybe => ({ key, name, marks });
// Picture characters that ask to be drawn in colour need this mark after them.
const COLOUR = 65039;

export const VYYBE_GROUPS: { title: string; vyybes: Vyybe[] }[] = [
  {
    title: "Love it",
    vyybes: [
      V("updoot", "Updoot", 128077),
      V("love", "Love", 10084, COLOUR),
      V("fire", "Fire", 128293),
      V("nailed-it", "Nailed it", 127919),
      V("thank-you", "Thank you", 128591),
      V("celebrate", "Celebrate", 127881),
    ],
  },
  {
    title: "Laughs",
    vyybes: [
      V("haha-clever", "Haha clever", 128527),
      V("haha-stupid", "Haha stupid", 129313),
      V("laughing-crying", "Laughing crying", 128514),
      V("dead", "Dead (I'm done)", 128128),
    ],
  },
  {
    title: "Feels",
    vyybes: [
      V("hug", "Hug", 129730),
      V("sad", "Sad", 128546),
      V("touched", "Touched", 129401),
      V("wow", "Wow", 128558),
      V("scary", "Scary", 128552),
      V("angry", "Angry about this", 128545),
    ],
  },
  {
    title: "Thinking",
    vyybes: [
      V("hmm", "Hmm", 129300),
      V("big-brain", "Big brain", 128161),
      V("confused", "Confused", 10067),
      V("source", "Source?", 129488),
      V("sus", "Sus", 129320),
    ],
  },
  {
    title: "Not it",
    vyybes: [
      V("disagree", "Disagree", 128078),
      V("boo", "Boo", 127813),
      V("eye-roll", "Eye roll", 128580),
      V("cringe", "Cringe", 128556),
      V("boring", "Boring", 129393),
    ],
  },
  {
    title: "Organizing",
    vyybes: [
      V("solidarity", "Solidarity", 9994),
      V("im-in", "I'm in", 128170),
      V("can-help", "I can help", 128736, COLOUR),
    ],
  },
];

const ALL_VYYBES = VYYBE_GROUPS.flatMap((g) => g.vyybes);
const VYYBE_BY_KEY = new Map(ALL_VYYBES.map((v) => [v.key, v]));
// Everyone starts with this meter until they change theirs with the gear.
export const STARTING_METER = [
  "updoot",
  "haha-clever",
  "haha-stupid",
  "sad",
  "source",
  "boo",
  "can-help",
];

export function vyybeMark(key: string): string {
  const v = VYYBE_BY_KEY.get(key);
  return v === undefined ? "" : String.fromCodePoint(...v.marks);
}

export function vyybeName(key: string): string {
  return VYYBE_BY_KEY.get(key)?.name ?? key;
}

// Known vyybe keys only, each once, in the list's order.
function cleanMeter(keys: string[]): string[] {
  const wanted = new Set(keys);
  return ALL_VYYBES.filter((v) => wanted.has(v.key)).map((v) => v.key);
}

// The vyybes on this person's meter. Visitors and people who never changed it get the starting one.
export async function meterOf(db: Database, personId: string | null): Promise<string[]> {
  if (personId === null) return STARTING_METER;
  const rows = await db.sql<{ vyybes: string }[]>`
    select vyybes from reactions_meters where person_id = ${personId}
  `;
  const kept = cleanMeter((rows[0]?.vyybes ?? "").split(","));
  return kept.length === 0 ? STARTING_METER : kept;
}

// How many of each vyybe every listed thing got.
export async function vyybeTotals(
  db: Database,
  kind: VyybeKind,
  ids: string[],
): Promise<Map<string, Map<string, number>>> {
  const out = new Map<string, Map<string, number>>();
  if (ids.length === 0) return out;
  const rows = await db.sql<{ item_id: string; vyybe: string; n: number }[]>`
    select item_id, vyybe, count(*)::int as n from reactions_vyybes
    where item_kind = ${kind} and item_id in ${db.sql(ids)} group by item_id, vyybe
  `;
  for (const r of rows) {
    const m = out.get(r.item_id) ?? new Map<string, number>();
    m.set(r.vyybe, r.n);
    out.set(r.item_id, m);
  }
  return out;
}

// Under a post or gig, two rows. First what everyone gave it: every vyybe it got, most given
// first, with how many. Then this person's own meter: just the emoji they picked, and the gear
// to change them. A tap in either row gives that vyybe, or takes it back. back is where a tap
// returns to; after goes at the end of the meter's row (the flag, in post lists).
export async function vyybeMeter(
  db: Database,
  kind: VyybeKind,
  itemId: string,
  personId: string | null,
  back: string,
  after: Child = null,
): Promise<Child> {
  const meter = await meterOf(db, personId);
  const totals = (await vyybeTotals(db, kind, [itemId])).get(itemId) ?? new Map<string, number>();
  const mine = new Set<string>();
  if (personId !== null) {
    const rows = await db.sql<{ vyybe: string }[]>`
      select vyybe from reactions_vyybes
      where item_kind = ${kind} and item_id = ${itemId} and person_id = ${personId}
    `;
    for (const r of rows) mine.add(r.vyybe);
  }
  const box = `vyybes-${itemId}`;
  const backTo = `${back.split("#")[0] ?? back}#${box}`;
  const tap = (key: string, count: number | null) => {
    const name = vyybeName(key);
    const label = mine.has(key) ? `${name} (yours, tap to take it back)` : name;
    return (
      <form method="post" action={`/reactions/vyybe/${kind}/${itemId}/${key}`}>
        <Hidden name="back" value={backTo} />
        <button class={mine.has(key) ? "vyybe mine" : "vyybe"} type="submit" title={label}>
          <span class="vyybe-mark" aria-label={label}>
            {vyybeMark(key)}
          </span>
          {count === null ? null : <span class="vyybe-count">{String(count)}</span>}
        </button>
      </form>
    );
  };
  const given = ALL_VYYBES.map((v) => v.key)
    .filter((key) => (totals.get(key) ?? 0) > 0)
    .sort((x, y) => (totals.get(y) ?? 0) - (totals.get(x) ?? 0));
  return (
    <div class="vyybe-box" id={box}>
      {given.length === 0 ? null : (
        <div class="vyybes-given" title="What everyone gave this">
          {given.map((key) => tap(key, totals.get(key) ?? 0))}
        </div>
      )}
      <div class="vyybe-meter">
        {meter.map((key) => tap(key, null))}
        {personId === null ? null : (
          <a
            class="vyybe-gear"
            href={`/reactions/meter?back=${encodeURIComponent(backTo)}`}
            title="Change your Vyybe Meter"
          >
            <Icon name="bi-gear" label="Change your Vyybe Meter" />
          </a>
        )}
        {after}
      </div>
    </div>
  );
}

// Changes a person's meter to these vyybes, the list's order kept. Unknown ones are dropped;
// none left keeps the meter as it was. Returns the meter now. Yvonne uses it too.
export async function setMeter(db: Database, personId: string, keys: string[]): Promise<string[]> {
  const picked = cleanMeter(keys);
  if (picked.length > 0) {
    await db.sql`delete from reactions_meters where person_id = ${personId}`;
    await db.sql`
      insert into reactions_meters (person_id, vyybes) values (${personId}, ${picked.join(",")})
    `;
  }
  return meterOf(db, personId);
}

// The vyybes and their keys, and this person's meter, in words for Yvonne.
export async function meterForYvonne(db: Database, personId: string): Promise<string> {
  const all = ALL_VYYBES.map((v) => `${v.key} (${v.name})`).join(", ");
  const on = (await meterOf(db, personId)).join(", ");
  return `Vyybes (key and name): ${all}. Their Vyybe Meter now: ${on}.`;
}

// A safe place on this site to go back to, or the fallback.
function backOf(raw: unknown, fallback: string): string {
  const to = typeof raw === "string" ? raw : "";
  // Two slashes, or a slash then a backslash, would lead browsers to another site.
  const elsewhere = to.startsWith("//") || to.startsWith("/\\");
  return to.startsWith("/") && !elsewhere ? to.slice(0, 500) : fallback;
}

export const room: Room = {
  key: "reactions",
  mount(router, kit) {
    // Delete account: this room's share of what the person made goes.
    kit.events.on("accounts.deleted", async (event) => {
      const p = event.data["person"];
      if (typeof p !== "string") return;
      await kit.db.sql`delete from reactions_given where person_id = ${p}`;
      await kit.db.sql`delete from reactions_shares where person_id = ${p}`;
      await kit.db.sql`delete from reactions_flags where person_id = ${p}`;
      await kit.db.sql`delete from reactions_item_flags where person_id = ${p}`;
      await kit.db.sql`delete from reactions_vyybes where person_id = ${p}`;
      await kit.db.sql`delete from reactions_meters where person_id = ${p}`;
    });

    // The gear: every vyybe with its emoji and name, grouped, to tick the ones on the meter.
    const meterPage = async (c: Context, note: string) => {
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null) return c.redirect("/accounts/sign-in", 303);
      const back = backOf(c.req.query("back"), "/posts/feed");
      const on = new Set(await meterOf(kit.db, actor.personId));
      const body = (
        <div class="card vyybe-settings">
          <h1 class="center">Your Vyybe Meter</h1>
          <p>
            Tick the vyybes you want under every post. Keep as few as one or as many as you like.
            Only you see your meter; everyone's taps add up the same.
          </p>
          {note === "" ? null : <p class="notice">{note}</p>}
          <form method="post" action="/reactions/meter">
            <Hidden name="back" value={back} />
            <div class="vyybe-list">
              {VYYBE_GROUPS.map((g) => (
                <fieldset class="vyybe-group">
                  <legend>{g.title}</legend>
                  {g.vyybes.map((v) => (
                    <label class="vyybe-choice">
                      <input type="checkbox" name="vyybe" value={v.key} checked={on.has(v.key)} />
                      <span class="vyybe-mark">{vyybeMark(v.key)}</span> <span>{v.name}</span>
                    </label>
                  ))}
                </fieldset>
              ))}
            </div>
            <div class="row">
              <Button label="Save" />
              <a class="button button-plain" href={back}>
                Back
              </a>
            </div>
          </form>
          <form method="post" action="/reactions/meter/start">
            <Hidden name="back" value={back} />
            <Button label="Back to the starting meter" kind="plain" />
          </form>
        </div>
      );
      return screen(c, kit, "Your Vyybe Meter", body);
    };

    router.get("/meter", (c) => meterPage(c, (c.req.query("note") ?? "").slice(0, 200)));

    router.post("/meter", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null) return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody({ all: true });
      const raw = form["vyybe"];
      const picked = cleanMeter((Array.isArray(raw) ? raw : [raw]).map((x) => String(x ?? "")));
      const back = backOf(form["back"], "/posts/feed");
      if (picked.length === 0) {
        const note = encodeURIComponent("Pick at least one vyybe.");
        return c.redirect(`/reactions/meter?back=${encodeURIComponent(back)}&note=${note}`, 303);
      }
      await setMeter(kit.db, actor.personId, picked);
      return c.redirect(back, 303);
    });

    router.post("/meter/start", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null) return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody();
      await kit.db.sql`delete from reactions_meters where person_id = ${actor.personId}`;
      return c.redirect(backOf(form["back"], "/posts/feed"), 303);
    });

    // One tap on the meter: gives that vyybe, or takes it back when it was already given.
    // A post from another server hears of the first vyybe this person still gives it, as a like
    // with its emoji; none left takes the like back. Sent while the page goes on.
    const sendFarLike = async (personId: string, itemId: string, objectId: string) => {
      const rows = await kit.db.sql<{ vyybe: string }[]>`
        select vyybe from reactions_vyybes
        where item_kind = 'far' and item_id = ${itemId} and person_id = ${personId}
        order by at limit 1
      `;
      const first = rows[0]?.vyybe;
      const name = await fediverseName(kit.db, personId);
      if (name === null) return;
      const emoji = first === undefined ? null : vyybeMark(first);
      void kit.fediverse.react(name, objectId, emoji).catch((e: unknown) => {
        console.log(`Vyybe not sent to the fediverse: ${String(e)}`);
      });
    };

    router.post("/vyybe/:kind/:id/:vyybe", async (c) => {
      const kind = c.req.param("kind");
      const key = c.req.param("vyybe");
      if ((kind !== "post" && kind !== "gig" && kind !== "far") || !VYYBE_BY_KEY.has(key))
        return c.notFound();
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null) return c.redirect("/accounts/sign-in", 303);
      let itemId = "";
      let home = "";
      let far: { objectId: string } | null = null;
      if (kind === "far") {
        far = await kit.fediverse.farPost(c.req.param("id"));
        if (far !== null) {
          itemId = c.req.param("id");
          home = "/fediverse/feed";
        }
      } else if (kind === "post") {
        itemId = (await openPost(kit.db, actor, c.req.param("id"), false))?.id ?? "";
        if (isId(itemId)) home = await postAddress(kit.db, itemId);
      } else {
        const gig = await gigHolder(kit.db, c.req.param("id"));
        if (gig !== null && !gig.disabled) {
          itemId = gig.id;
          home = gig.address;
        }
      }
      if (!isId(itemId) && far === null) return c.notFound();
      const form = await c.req.parseBody();
      if (allowed(actor, "reactions.react")) {
        const gone = await kit.db.sql`
          delete from reactions_vyybes
          where item_kind = ${kind} and item_id = ${itemId} and person_id = ${actor.personId}
            and vyybe = ${key}
          returning vyybe
        `;
        if (gone.length === 0) {
          await kit.db.sql`
            insert into reactions_vyybes (item_kind, item_id, person_id, vyybe)
            values (${kind}, ${itemId}, ${actor.personId}, ${key})
            on conflict do nothing
          `;
          const by = { personId: actor.personId, throughAssistant: false };
          await kit.events.emit("reactions.vyybed", by, null, { kind, itemId, vyybe: key });
        }
        if (far !== null) await sendFarLike(actor.personId, itemId, far.objectId);
      }
      return c.redirect(backOf(form["back"], home), 303);
    });

    const save = async (postId: string, personId: string, change: string, score?: number) => {
      await kit.db.sql`
        insert into reactions_given (post_id, person_id) values (${postId}, ${personId})
        on conflict do nothing
      `;
      if (change === "score") {
        await kit.db.sql`
          update reactions_given set score = ${score ?? null}
          where post_id = ${postId} and person_id = ${personId}
        `;
      } else if (change === "lol") {
        await kit.db.sql`
          update reactions_given set lol = not lol
          where post_id = ${postId} and person_id = ${personId}
        `;
      } else {
        await kit.db.sql`
          update reactions_given set liked = not liked
          where post_id = ${postId} and person_id = ${personId}
        `;
      }
    };

    // The post named in the address, for someone who may see it; empty otherwise (LNP54b).
    const seenPost = async (c: Context): Promise<string> =>
      (await openPost(kit.db, await actorOf(kit.db, c), c.req.param("postId") ?? "", false))?.id ??
      "";

    // A flag on a comment or an old version, for the admins.
    router.post("/:postId/item/:kind/:itemId", async (c) => {
      const postId = await seenPost(c);
      const kind = c.req.param("kind");
      const itemId = c.req.param("itemId");
      if (!isId(postId) || !isId(itemId) || (kind !== "comment" && kind !== "version"))
        return c.notFound();
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null || !allowed(actor, "reactions.flag"))
        return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody();
      const raw = typeof form["reason"] === "string" ? form["reason"] : "";
      const checked = await kit.doorIn.takeIn(raw === "" ? "No reason given" : raw, "site");
      const reason = checked.ok ? checked.text.slice(0, 500) : "No reason given";
      await kit.db.sql`
        insert into reactions_item_flags (id, item_kind, item_id, post_id, person_id, reason)
        values (${newId()}, ${kind}, ${itemId}, ${postId}, ${actor.personId}, ${reason})
      `;
      const by = { personId: actor.personId, throughAssistant: false };
      await kit.events.emit("reactions.item-flagged", by, null, { postId, kind, itemId, reason });
      const back =
        typeof form["back"] === "string" && form["back"].startsWith("/") ? form["back"] : "";
      return c.redirect(
        back !== "" && !back.startsWith("//") ? back : await postAddress(kit.db, postId),
        303,
      );
    });

    // Takes back this person's flag on a comment or an old version, as the old Un-Flag button.
    router.post("/:postId/item/:kind/:itemId/unflag", async (c) => {
      const postId = await seenPost(c);
      const itemId = c.req.param("itemId");
      if (!isId(postId) || !isId(itemId)) return c.notFound();
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null || !allowed(actor, "reactions.flag"))
        return c.redirect("/accounts/sign-in", 303);
      await kit.db.sql`
        update reactions_item_flags set open = false
        where post_id = ${postId} and item_id = ${itemId} and person_id = ${actor.personId} and open
      `;
      return c.redirect(`${await postAddress(kit.db, postId)}#comments`, 303);
    });

    router.post("/:postId/:what", async (c) => {
      const postId = await seenPost(c);
      const what = c.req.param("what");
      if (!isId(postId)) return c.notFound();
      const actor = await actorOf(kit.db, c);
      if (actor.personId === null) return c.redirect("/accounts/sign-in", 303);
      const form = await c.req.parseBody();
      if (what === "rate" && allowed(actor, "reactions.react")) {
        const score = Number(form["score"]);
        if (Number.isInteger(score) && score >= 0 && score <= 5) {
          await save(postId, actor.personId, "score", score);
        }
      } else if ((what === "lol" || what === "like") && allowed(actor, "reactions.react")) {
        await save(postId, actor.personId, what);
      } else if (what === "share" && allowed(actor, "reactions.react")) {
        // As on the old site, a share stays: the button shows "Already Shared by me".
        await kit.db.sql`
          insert into reactions_shares (post_id, person_id) values (${postId}, ${actor.personId})
          on conflict do nothing
        `;
      } else if (what === "unflag" && allowed(actor, "reactions.flag")) {
        await kit.db.sql`
          update reactions_flags set open = false
          where post_id = ${postId} and person_id = ${actor.personId} and open
        `;
      } else if (what === "flag" && allowed(actor, "reactions.flag")) {
        const raw = typeof form["reason"] === "string" ? form["reason"] : "";
        const checked = await kit.doorIn.takeIn(raw === "" ? "No reason given" : raw, "site");
        const reason = checked.ok ? checked.text.slice(0, 500) : "No reason given";
        await kit.db.sql`
          insert into reactions_flags (id, post_id, person_id, reason)
          values (${newId()}, ${postId}, ${actor.personId}, ${reason})
        `;
        const by = { personId: actor.personId, throughAssistant: false };
        await kit.events.emit("reactions.flagged", by, null, { postId, reason });
      } else {
        return c.notFound();
      }
      // A list page, such as search results, can ask to come back to itself.
      const to = typeof form["back"] === "string" ? form["back"] : "";
      if (to.startsWith("/") && !to.startsWith("//")) return c.redirect(to, 303);
      return c.redirect(await postAddress(kit.db, postId), 303);
    });
  },
};
