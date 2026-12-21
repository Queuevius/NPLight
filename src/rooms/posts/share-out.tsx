// A post also put on social media (LNP47). Tony (LNP46): "Ideally when I make a post from my
// own account it goes in a few platforms at once." The new post form shows Also post to, with
// a tick for each place this copy can post (only for whoever may: the master admin, for now).
// Mastodon and Bluesky go out right after the post is made; the others wait for the night
// program on Tony's computer. A post too long for a platform goes out as a short thread
// (Mastodon, Bluesky) or as a short version a quick AI writes, always with the link back.
// Private posts never go out. The post's page shows its writer where it went.
import type { Kit } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { newId } from "../../core/ids/offers.ts";
import { textOf } from "../../core/post-text/offers.ts";
import {
  LIMITS,
  PLATFORM_NAMES,
  PLATFORMS,
  piecesFor,
  postAddress,
  shortPiece,
  type Place,
  type Platform,
} from "../../core/adapters/offers.ts";

// The ticks on the new post form, one a place; nothing when there are no places.
export function ShareOutBox(props: { places: Place[]; picked?: string[] | undefined }) {
  if (props.places.length === 0) return null;
  const picked = new Set(props.picked ?? []);
  return (
    <fieldset class="share-out">
      <legend>Also post to:</legend>
      {props.places.map((p) => (
        <label class="share-out-place">
          <input
            type="checkbox"
            name="also_to"
            value={p.platform}
            checked={picked.has(p.platform)}
          />{" "}
          {p.name}
          {p.night ? <span class="share-out-when"> (tonight)</span> : null}
        </label>
      ))}
      <p class="share-out-help">Private posts are never posted elsewhere.</p>
    </fieldset>
  );
}

// The platforms ticked on a form, kept to the places this copy has.
export function pickedPlatforms(form: Record<string, unknown>, places: Place[]): Platform[] {
  const raw = form["also_to"];
  const list = (Array.isArray(raw) ? raw : [raw]).filter((v) => typeof v === "string");
  const have = new Set(places.map((p) => p.platform));
  return PLATFORMS.filter((p) => list.includes(p) && have.has(p));
}

const SHORT_SYSTEM = [
  "You turn a post into one social media post. Keep the writer's own voice and words where you",
  "can, and keep their meaning: add no facts, claims, hashtags or emojis that are not in the",
  "post. Plain text only. Reply with the social media post and nothing else.",
].join(" ");

// A short version for a platform, written by the quick AI; null when there is no AI or it
// failed (the post is then cut to fit instead).
async function shortVersion(kit: Kit, platform: Platform, text: string): Promise<string | null> {
  if (kit.ai === null) return null;
  const most = LIMITS[platform] - 60;
  try {
    const reply = await kit.ai.reply({
      system: SHORT_SYSTEM,
      level: "quick",
      messages: [
        {
          role: "user",
          text: `At most ${most} letters, for ${PLATFORM_NAMES[platform]}. The post:\n\n${text.slice(0, 12000)}`,
        },
      ],
    });
    const short = reply.text.trim();
    return short === "" ? null : short;
  } catch {
    return null;
  }
}

// Puts a just-made post on the platforms picked. Runs after the page has answered, so the
// person never waits for the platforms; what happened is kept for the post's page.
export async function shareOut(
  kit: Kit,
  post: { id: string; number: string; title: string; body: string },
  platforms: Platform[],
): Promise<void> {
  const link = postAddress(kit.home, post.number);
  // Token spots ([[token:ID]]) are Needpedia's own marks; they mean nothing elsewhere.
  const body = textOf(post.body).replace(/\[\[token:[^\]]*\]\]/g, "");
  const text = `${post.title.trim()}\n\n${body}`.trim();
  for (const platform of platforms) {
    const place = kit.social.places.find((p) => p.platform === platform);
    if (place === undefined) continue;
    let pieces = piecesFor(platform, text, link);
    if (pieces === null) {
      const short = (await shortVersion(kit, platform, text)) ?? text;
      pieces = [shortPiece(platform, short, link)];
    }
    const id = newId();
    await kit.db.sql`
      insert into posts_shared_out (id, post_id, platform, pieces)
      values (${id}, ${post.id}, ${platform}, ${JSON.stringify(pieces)})
    `;
    if (place.night) continue;
    const sent = await kit.social.send(platform, pieces);
    await kit.db.sql`
      update posts_shared_out set state = ${sent.ok ? "sent" : "failed"}, note = ${sent.note},
        link = ${sent.link}, done_at = now()
      where id = ${id}
    `;
  }
}

// The platforms this person's last post went to, ticked again on their next new post. Taken
// from where posts went, so nothing more is kept.
export async function lastPicks(db: Database, personId: string): Promise<string[]> {
  const rows = await db.sql<{ platform: string }[]>`
    select platform from posts_shared_out where post_id = (
      select s.post_id from posts_shared_out s join posts_posts p on p.id = s.post_id
      where p.owner_id = ${personId} order by s.made_at desc limit 1
    )
  `;
  return rows.map((r) => r.platform);
}

type SharedRow = { platform: string; state: string; note: string; link: string };

export async function sharedOutOf(db: Database, postId: string): Promise<SharedRow[]> {
  return db.sql<SharedRow[]>`
    select platform, state, note, link from posts_shared_out
    where post_id = ${postId} order by made_at
  `;
}

// One line on the post's page for its writer: where it went, what waits, what failed.
export function SharedOutLine(props: { rows: SharedRow[] }) {
  if (props.rows.length === 0) return null;
  const nameOf = (p: string) => PLATFORM_NAMES[p as Platform] ?? p;
  return (
    <p class="share-out-line">
      Also posted to:{" "}
      {props.rows.map((r, i) => (
        <span class={`share-out-${r.state}`}>
          {i > 0 ? ", " : ""}
          {r.state === "sent" && r.link.startsWith("http") ? (
            <a href={r.link} rel="noopener">
              {nameOf(r.platform)}
            </a>
          ) : (
            nameOf(r.platform)
          )}
          {r.state === "waiting" ? " (waiting for tonight)" : null}
          {r.state === "failed" ? ` (did not go: ${r.note})` : null}
        </span>
      ))}
    </p>
  );
}
