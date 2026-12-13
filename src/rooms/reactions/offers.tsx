// Room 5: Reactions and flags. A 0 to 5 rating, a Lol vote and a like, each kept on its own,
// so giving one never clears another. Flags send a post to the admins for review.
import type { Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { isId, newId } from "../../core/ids/offers.ts";
import { actorOf, allowed } from "../../core/permissions/offers.ts";
import { Button, Hidden, Icon, Modal, TextArea } from "../../theme/offers.tsx";
import { postAddress, postIdFor } from "../posts/offers.tsx";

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

    // A flag on a comment or an old version, for the admins.
    router.post("/:postId/item/:kind/:itemId", async (c) => {
      const postId = (await postIdFor(kit.db, c.req.param("postId"))) ?? "";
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
      const postId = (await postIdFor(kit.db, c.req.param("postId"))) ?? "";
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
      const postId = (await postIdFor(kit.db, c.req.param("postId"))) ?? "";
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
