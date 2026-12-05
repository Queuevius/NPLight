// Room 5: Reactions and flags. A 0 to 5 rating, a Lol vote and a like, each kept on its own,
// so giving one never clears another. Flags send a post to the admins for review.
import type { Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { isId, newId } from "../../core/ids/offers.ts";
import { actorOf, allowed } from "../../core/permissions/offers.ts";
import { Button, Field, Hidden } from "../../theme/offers.tsx";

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

// The points heading at the top of a post. Opening it shows how many gave each score;
// signed-in people pick theirs there.
export function RatingHeading(props: {
  postId: string;
  summary: Summary;
  counts: Map<number, number>;
  total: number;
  signedIn: boolean;
}) {
  const s = props.summary;
  const avg = s.average === null ? "0" : s.average.toFixed(1);
  const base = `/reactions/${props.postId}`;
  return (
    <details class="rating">
      <summary>
        <span class="points">{props.total}</span> Points - {avg} Point Average ({s.ratings}{" "}
        {s.ratings === 1 ? "rating" : "ratings"})
      </summary>
      <table class="rating-table">
        <thead>
          <tr>
            {[0, 1, 2, 3, 4, 5].map((n) => (
              <th>{n}:</th>
            ))}
            <th>Lol:</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            {[0, 1, 2, 3, 4, 5].map((n) => (
              <td>
                {props.signedIn ? (
                  <form method="post" action={`${base}/rate`}>
                    <Hidden name="score" value={String(n)} />
                    <Button
                      label={String(props.counts.get(n) ?? 0)}
                      kind={s.mine.score === n ? "main" : "plain"}
                    />
                  </form>
                ) : (
                  String(props.counts.get(n) ?? 0)
                )}
              </td>
            ))}
            <td>
              {props.signedIn ? (
                <form method="post" action={`${base}/lol`}>
                  <Button label={String(s.lols)} kind={s.mine.lol ? "main" : "plain"} />
                </form>
              ) : (
                String(s.lols)
              )}
            </td>
          </tr>
        </tbody>
      </table>
      <p class="meta">
        {props.signedIn
          ? "Press a number's count to give that score. Your choice is filled in."
          : "Sign in to rate."}
      </p>
    </details>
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

// The posts one person shared, newest first, as IDs.
export async function sharedBy(db: Database, personId: string): Promise<string[]> {
  const rows = await db.sql<{ post_id: string }[]>`
    select post_id from reactions_shares where person_id = ${personId} order by at desc limit 100
  `;
  return rows.map((r) => r.post_id);
}

// The Report post, Share and Like controls under a post.
export function ReportShare(props: {
  postId: string;
  summary: Summary;
  shares: { count: number; mine: boolean };
  signedIn: boolean;
}) {
  const s = props.summary;
  const base = `/reactions/${props.postId}`;
  if (!props.signedIn) {
    return (
      <p class="meta">
        {s.flags} flags, {s.likes} likes, {props.shares.count} shares
      </p>
    );
  }
  return (
    <details class="modal-box report-share">
      <summary>
        <span class="points">{s.flags}</span> flags, <span class="points">{s.likes}</span> likes,{" "}
        <span class="points">{props.shares.count}</span> shares
      </summary>
      <div class="modal-card">
        <h3>Report, share and like</h3>
        {s.mine.flagged ? (
          <form method="post" action={`${base}/unflag`}>
            <Button label={`Un-flag (${s.flags})`} kind="main" />
          </form>
        ) : (
          <form method="post" action={`${base}/flag`}>
            <Field label="What is wrong?" name="reason" />
            <Button label="Send to admins" kind="danger" />
          </form>
        )}
        <form method="post" action={`${base}/share`}>
          <Button
            label={
              props.shares.mine ? `Shared (${props.shares.count})` : `Share (${props.shares.count})`
            }
            kind={props.shares.mine ? "main" : "plain"}
          />
        </form>
        <form method="post" action={`${base}/like`}>
          <Button
            label={s.mine.liked ? `Liked (${s.likes})` : `Like (${s.likes})`}
            kind={s.mine.liked ? "main" : "plain"}
          />
        </form>
      </div>
    </details>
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

export const room: Room = {
  key: "reactions",
  mount(router, kit) {
    const back = (id: string) => `/posts/${id}`;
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
      const postId = c.req.param("postId");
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
      return c.redirect(back !== "" && !back.startsWith("//") ? back : `/posts/${postId}`, 303);
    });

    router.post("/:postId/:what", async (c) => {
      const postId = c.req.param("postId");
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
        const had = await kit.db.sql`
          delete from reactions_shares where post_id = ${postId} and person_id = ${actor.personId}
          returning post_id
        `;
        if (had.length === 0) {
          await kit.db.sql`
            insert into reactions_shares (post_id, person_id) values (${postId}, ${actor.personId})
          `;
        }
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
      return c.redirect(back(postId), 303);
    });
  },
};
