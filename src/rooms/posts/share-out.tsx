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
  MOST_PICTURES,
  PLATFORM_NAMES,
  PLATFORMS,
  piecesFor,
  postAddress,
  shortPiece,
  type Picture,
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

// The post's own pictures (not the ones in its text), the first four, to send with it (LNP49).
async function picturesToSend(kit: Kit, postId: string): Promise<Picture[]> {
  const rows = await kit.db.sql<{ file_key: string }[]>`
    select file_key from posts_pictures where post_id = ${postId} and not in_text
    order by at limit ${MOST_PICTURES}
  `;
  const out: Picture[] = [];
  for (const r of rows) {
    const file = await kit.files.get(r.file_key);
    if (file !== null) out.push({ bytes: new Uint8Array(file.bytes), type: file.type });
  }
  return out;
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
  const fromHere = platforms.some((p) =>
    kit.social.places.some((x) => x.platform === p && !x.night),
  );
  const pictures = fromHere ? await picturesToSend(kit, post.id) : [];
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
    const sent = await kit.social.send(platform, pieces, pictures);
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
          {r.state === "sent" && r.note !== "" ? ` (${r.note})` : null}
        </span>
      ))}
    </p>
  );
}

// The night program (LNP48): a program on Tony's computer that, when he is not using it,
// posts the waiting Facebook, Instagram and LinkedIn copies in his own browser. Tony (LNP47):
// "Technically it's not bot activity like they're mostly monitoring for so if we just make the
// autobots post it at a human pace we should look identical to the rest of my site usage."
// It asks for what waits, then says what happened to each, with the key in the server's
// social-keys file. A post made private or deleted since is not handed out.
export type NightItem = {
  id: string;
  platform: string;
  pieces: string[];
  post: string;
  title: string;
  made: string;
  // Where the night program gets the post's pictures (with its key), up to four (LNP49).
  pictures: string[];
};

export async function waitingForNight(db: Database): Promise<NightItem[]> {
  const rows = await db.sql<
    {
      id: string;
      platform: string;
      pieces: string;
      post_id: string;
      number: string;
      title: string;
      made_at: Date;
      gone: boolean;
    }[]
  >`
    select s.id, s.platform, s.pieces, s.post_id, coalesce(p.number, '') as number, p.title, s.made_at,
      (p.deleted_at is not null or p.purged_at is not null or p.private) as gone
    from posts_shared_out s join posts_posts p on p.id = s.post_id
    where s.state = 'waiting' order by s.made_at limit 30
  `;
  const out: NightItem[] = [];
  for (const r of rows) {
    if (r.gone) {
      await markNight(db, r.id, false, "The post was made private or deleted", "");
      continue;
    }
    let pieces: string[] = [];
    try {
      const list: unknown = JSON.parse(r.pieces);
      if (Array.isArray(list)) pieces = list.filter((x) => typeof x === "string");
    } catch {
      pieces = [];
    }
    const pictures = await db.sql<{ id: string }[]>`
      select id from posts_pictures where post_id = ${r.post_id} and not in_text
      order by at limit ${MOST_PICTURES}
    `;
    out.push({
      id: r.id,
      platform: r.platform,
      pieces,
      post: r.number,
      title: r.title,
      made: r.made_at.toISOString(),
      pictures: pictures.map((x) => `/posts/night/picture/${x.id}`),
    });
  }
  return out;
}

// The file of one picture for the night program: only a post's own picture, and only while
// the post is not private or deleted.
export async function nightPictureKey(db: Database, pictureId: string): Promise<string | null> {
  const rows = await db.sql<{ file_key: string }[]>`
    select x.file_key from posts_pictures x join posts_posts p on p.id = x.post_id
    where x.id = ${pictureId} and not x.in_text and p.deleted_at is null
      and p.purged_at is null and not p.private
  `;
  return rows[0]?.file_key ?? null;
}

// Says what happened to one waiting copy; false when it was not waiting (already done).
export async function markNight(
  db: Database,
  id: string,
  ok: boolean,
  note: string,
  link: string,
): Promise<boolean> {
  const safeLink = /^https?:\/\/\S+$/.test(link) ? link.slice(0, 500) : "";
  const done = await db.sql<{ id: string }[]>`
    update posts_shared_out set state = ${ok ? "sent" : "failed"}, note = ${note.slice(0, 200)},
      link = ${safeLink}, done_at = now()
    where id = ${id} and state = 'waiting'
    returning id
  `;
  return done.length > 0;
}
