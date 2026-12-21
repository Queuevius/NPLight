// Posting a Needpedia post on social media too (LNP47). Tony (LNP46): "Ideally when I make a
// post from my own account it goes in a few platforms at once." Tony (LNP47): "Are we sure we
// can't just build our own setup? Using nanobrowser or something? I'm cool with the posts
// happening at night while I'm not using my computer." So Mastodon and Bluesky are posted
// from here right away, with keys made in their own settings; Facebook, Instagram and
// LinkedIn wait for a night program on Tony's computer that posts them in his own browser.
// No X: nothing tied to Musk's businesses.
//
// The keys live only in the server's data folder, the file social-keys, one place a line:
//   mastodon mastodon.social TOKEN       (the server's name, then an access token)
//   bluesky NAME.bsky.social APP-PASSWORD (the handle or the account's email, then an app
//                                          password)
//   night facebook                        (waits for the night program; also instagram,
//   night instagram                        linkedin)
//   nightkey KEY                          (the key the night program sends, 20+ letters)
// Lines starting with # are skipped. The stand-in for tests never uses the network.

export const PLATFORMS = ["mastodon", "bluesky", "facebook", "instagram", "linkedin"] as const;
export type Platform = (typeof PLATFORMS)[number];

export const PLATFORM_NAMES: Record<Platform, string> = {
  mastodon: "Mastodon",
  bluesky: "Bluesky",
  facebook: "Facebook",
  instagram: "Instagram",
  linkedin: "LinkedIn",
};

// The most letters one post may have on each platform (Facebook allows far more; this keeps
// a post short enough that people read it).
export const LIMITS: Record<Platform, number> = {
  mastodon: 500,
  bluesky: 300,
  facebook: 5000,
  instagram: 2200,
  linkedin: 3000,
};

// Platforms where a long post can go out as a short thread of replies.
const THREADS = new Set<Platform>(["mastodon", "bluesky"]);
// The most posts one thread may have; longer posts get a short version instead.
export const MOST_PIECES = 4;

// One place this copy can post to. night: it waits for the night program.
export type Place = { platform: Platform; name: string; night: boolean };

// What happened: ok, a short note (why it failed, or "waiting for tonight"), and the address
// of the new post on the platform when there is one.
export type Sent = { ok: boolean; note: string; link: string };

export interface Social {
  places: Place[];
  // The key the night program on Tony's computer sends; empty when there is none.
  nightKey: string;
  // Posts the pieces (one post, or a thread) on a platform posted from here.
  send(platform: Platform, pieces: string[]): Promise<Sent>;
}

function isPlatform(s: string): s is Platform {
  return (PLATFORMS as readonly string[]).includes(s);
}

// The places in a social-keys file, with the keys for the ones posted from here.
type Keys = {
  places: Place[];
  nightKey: string;
  mastodon?: { host: string; token: string };
  bluesky?: Login;
};
type Login = { handle: string; password: string };

export function readKeys(file: string): Keys {
  const keys: Keys = { places: [], nightKey: "" };
  for (const raw of file.split("\n")) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) continue;
    const [first = "", second = "", third = ""] = line.split(/\s+/);
    const host = second.replace(/^[a-z]+:\/\//i, "").replace(/\/.*$/, "");
    if (first === "mastodon" && host !== "" && third !== "") {
      keys.mastodon = { host, token: third };
      keys.places.push({ platform: "mastodon", name: "Mastodon", night: false });
    } else if (first === "bluesky" && second !== "" && third !== "") {
      keys.bluesky = { handle: second.replace(/^@/, ""), password: third };
      keys.places.push({ platform: "bluesky", name: "Bluesky", night: false });
    } else if (first === "nightkey" && second.length >= 20) {
      keys.nightKey = second;
    } else if (first === "night" && isPlatform(second) && !THREADS.has(second)) {
      keys.places.push({ platform: second, name: PLATFORM_NAMES[second], night: true });
    }
  }
  return keys;
}

// Cuts text at the last space (or line break) that keeps it within most letters.
function cutAt(text: string, most: number): [string, string] {
  if (text.length <= most) return [text, ""];
  const room = text.slice(0, most + 1);
  let at = Math.max(room.lastIndexOf("\n"), room.lastIndexOf(" "));
  if (at < most / 2) at = most;
  return [text.slice(0, at).trimEnd(), text.slice(at).trimStart()];
}

// The posts one Needpedia post becomes on a platform: the whole text with the link to the
// post when it fits; on Mastodon and Bluesky a short thread (the link in the first one, each
// marked 1/3, 2/3); or null when it is too long and needs a short version written.
export function piecesFor(platform: Platform, text: string, link: string): string[] | null {
  const limit = LIMITS[platform];
  const whole = `${text.trim()}\n\n${link}`;
  if (whole.length <= limit) return [whole];
  if (!THREADS.has(platform)) return null;
  const mark = " (9/9)".length;
  const pieces: string[] = [];
  let rest = text.trim();
  let first = true;
  while (rest !== "" && pieces.length <= MOST_PIECES) {
    const room = limit - mark - (first ? link.length + 2 : 0);
    const [piece, after] = cutAt(rest, room);
    pieces.push(first ? `${piece}\n\n${link}` : piece);
    rest = after;
    first = false;
  }
  if (rest !== "" || pieces.length > MOST_PIECES) return null;
  const n = pieces.length;
  return pieces.map((p, i) => {
    const m = ` (${i + 1}/${n})`;
    return i === 0 ? p.replace(/\n\n(\S+)$/, `${m}\n\n$1`) : p + m;
  });
}

// A short version written by an AI, made safe: cut to fit with the link after it.
export function shortPiece(platform: Platform, short: string, link: string): string {
  const room = LIMITS[platform] - link.length - 2;
  return `${cutAt(short.trim(), room)[0]}\n\n${link}`;
}

// The full address of a post on this copy, from its home (such as needpedia.org).
export function postAddress(home: string, number: string): string {
  const site = /^[a-z]+:\/\//i.test(home) ? home : `https://${home}`;
  return `${site.replace(/\/$/, "")}/posts/${number}`;
}

const failed = (note: string): Sent => ({ ok: false, note: note.slice(0, 200), link: "" });

async function sendMastodon(m: { host: string; token: string }, pieces: string[]): Promise<Sent> {
  let replyTo = "";
  let link = "";
  for (const piece of pieces) {
    const form = new URLSearchParams({ status: piece, visibility: "public" });
    if (replyTo !== "") form.set("in_reply_to_id", replyTo);
    const res = await fetch(`https://${m.host}/api/v1/statuses`, {
      method: "POST",
      headers: { authorization: `Bearer ${m.token}` },
      body: form,
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) return failed(`Mastodon said ${res.status}: ${(await res.text()).slice(0, 120)}`);
    const made = (await res.json()) as { id?: string; url?: string };
    replyTo = made.id ?? "";
    if (link === "") link = made.url ?? "";
    if (replyTo === "") return failed("Mastodon gave no post ID");
  }
  return { ok: true, note: "", link };
}

const BLUESKY = "https://bsky.social/xrpc";

// Bluesky makes links clickable only when told where they are, counted in bytes.
function linkSpots(text: string): object[] {
  const spots: object[] = [];
  for (const m of text.matchAll(/https?:\/\/\S+/g)) {
    const byteStart = Buffer.byteLength(text.slice(0, m.index ?? 0));
    const byteEnd = byteStart + Buffer.byteLength(m[0]);
    spots.push({
      index: { byteStart, byteEnd },
      features: [{ $type: "app.bsky.richtext.facet#link", uri: m[0] }],
    });
  }
  return spots;
}

async function sendBluesky(b: Login, pieces: string[]): Promise<Sent> {
  const call = async (name: string, body: object, token = ""): Promise<Response> =>
    fetch(`${BLUESKY}/${name}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(token === "" ? {} : { authorization: `Bearer ${token}` }),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    });
  const login = await call("com.atproto.server.createSession", {
    identifier: b.handle,
    password: b.password,
  });
  if (!login.ok) return failed(`Bluesky sign-in said ${login.status}`);
  const session = (await login.json()) as { accessJwt?: string; did?: string };
  const token = session.accessJwt ?? "";
  const did = session.did ?? "";
  if (token === "" || did === "") return failed("Bluesky gave no sign-in");
  type Ref = { uri: string; cid: string };
  let root: Ref | null = null;
  let parent: Ref | null = null;
  for (const piece of pieces) {
    const record: Record<string, unknown> = {
      $type: "app.bsky.feed.post",
      text: piece,
      createdAt: new Date().toISOString(),
    };
    const spots = linkSpots(piece);
    if (spots.length > 0) record["facets"] = spots;
    if (root !== null && parent !== null) record["reply"] = { root, parent };
    const res = await call(
      "com.atproto.repo.createRecord",
      { repo: did, collection: "app.bsky.feed.post", record },
      token,
    );
    if (!res.ok) return failed(`Bluesky said ${res.status}: ${(await res.text()).slice(0, 120)}`);
    const made = (await res.json()) as Partial<Ref>;
    const ref = { uri: made.uri ?? "", cid: made.cid ?? "" };
    root = root ?? ref;
    parent = ref;
  }
  const rkey = (root?.uri ?? "").split("/").pop() ?? "";
  return { ok: true, note: "", link: `https://bsky.app/profile/${did}/post/${rkey}` };
}

function realSocial(file: string): Social {
  const keys = readKeys(file);
  return {
    places: keys.places,
    nightKey: keys.nightKey,
    async send(platform: Platform, pieces: string[]): Promise<Sent> {
      try {
        if (platform === "mastodon" && keys.mastodon !== undefined)
          return await sendMastodon(keys.mastodon, pieces);
        if (platform === "bluesky" && keys.bluesky !== undefined)
          return await sendBluesky(keys.bluesky, pieces);
        return failed("This copy has no key for that platform");
      } catch (e) {
        return failed(`Could not reach ${PLATFORM_NAMES[platform]}: ${String(e).slice(0, 100)}`);
      }
    },
  };
}

// The night program's key on the test rig.
export const STAND_IN_NIGHT_KEY = "stand-in-night-key-for-tests";

// The stand-in: Mastodon and Bluesky posted from here, Facebook waiting for the night. A
// piece with the word FAILNOW in it fails, so tests can see a failure.
export function standInSocial(): {
  social: Social;
  sent: { platform: Platform; pieces: string[] }[];
} {
  const sent: { platform: Platform; pieces: string[] }[] = [];
  const social: Social = {
    places: [
      { platform: "mastodon", name: "Mastodon", night: false },
      { platform: "bluesky", name: "Bluesky", night: false },
      { platform: "facebook", name: "Facebook", night: true },
    ],
    nightKey: STAND_IN_NIGHT_KEY,
    send(platform: Platform, pieces: string[]): Promise<Sent> {
      if (pieces.some((p) => p.includes("FAILNOW")))
        return Promise.resolve(failed("Stand-in fail"));
      sent.push({ platform, pieces });
      return Promise.resolve({
        ok: true,
        note: "",
        link: `https://stand-in.example/${platform}/${sent.length}`,
      });
    },
  };
  return { social, sent };
}

export function socialFor(file: string, testRig: boolean): Social {
  if (testRig) return standInSocial().social;
  return realSocial(file);
}
