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

// The rating, Lol, like and flag buttons shown on a post.
export function ReactionBox(props: { postId: string; summary: Summary; signedIn: boolean }) {
  const s = props.summary;
  const avg = s.average === null ? "not rated yet" : `${s.average.toFixed(1)} of 5`;
  const counts = `${avg} (${s.ratings} ratings), ${s.lols} Lol, ${s.likes} likes`;
  if (!props.signedIn) return <p class="meta">{counts}</p>;
  const base = `/reactions/${props.postId}`;
  return (
    <div>
      <p class="meta">{counts}</p>
      <div class="row">
        <span>Rate:</span>
        {[0, 1, 2, 3, 4, 5].map((n) => (
          <form method="post" action={`${base}/rate`}>
            <Hidden name="score" value={String(n)} />
            <Button label={String(n)} kind={s.mine.score === n ? "main" : "plain"} />
          </form>
        ))}
        <form method="post" action={`${base}/lol`}>
          <Button label="Lol" kind={s.mine.lol ? "main" : "plain"} />
        </form>
        <form method="post" action={`${base}/like`}>
          <Button label={s.mine.liked ? "Liked" : "Like"} kind={s.mine.liked ? "main" : "plain"} />
        </form>
      </div>
      {s.mine.flagged ? (
        <p class="meta">You flagged this post for the admins.</p>
      ) : (
        <details>
          <summary>Flag this post</summary>
          <form method="post" action={`${base}/flag`}>
            <Field label="What is wrong?" name="reason" />
            <Button label="Send to admins" kind="danger" />
          </form>
        </details>
      )}
    </div>
  );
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
