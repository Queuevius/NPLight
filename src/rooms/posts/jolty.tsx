// Jolty, Needpedia's mascot account (LNP50): a lightning bolt that shows off what people get
// done. Tony (LNP50): "NP original has "Jolty" the anthropomorphic lightning bolt mascot
// account, made to showcase the accomplishments of people on the site. It should also be
// making automated posts about the stuff I did or have done. 1 post every day, something that
// hasn't been covered yet." and "Jolty should be able to post to all the places I can now with
// these new tools."
//
// Once a day, after 10 in the morning Portland time, Jolty takes the next thing not covered
// yet, the quick AI writes a short post about it in Jolty's voice (only the facts given), and
// it goes on Jolty's Wall as a Social media post with Jolty's picture, then to every place
// Also post to has (Mastodon and Bluesky right away, the others with the night program).
// What Jolty covers: things typed on the Jolty page (first), each build session of NP Light
// (jolty-built.ts) and the master admins' own public posts here. The master admin runs it at
// /posts/jolty: on or off, post one now, add, skip, and Jolty's picture.
//
// Tony (LNP50b): "If Jolty doesn't have anything new to cover it should draw from an article in
// the nexus and write a post about something Needpedia could be used to do. Then as I add
// articles the range of what Jolty writes about will grow." So with nothing new, Jolty reads an
// article from the list at nexus.needpedia.org/articles/jolty-list.txt (made every hour on the
// computer the Nexus runs on, docs/jolty.md), one not used yet, else the one used longest ago.
// Tony: "Can we make it so when users send Jolty a message it responds?" So a message to Jolty
// gets an answer from the quick AI in Jolty's voice (at most MOST_REPLIES a person a day).
// Tony: "Like it's signed by Jolty but just says "-Jolty"." Every post ends with -Jolty.
//
// Tony (LNP50c): "Jolty's job is to be a cheerleader, showcasing and hyping up the
// accomplishments of people in our community. Also people won't know who "Tony" is, so Jolty
// needs to link to accounts. Each post doesn't need to have a copy of its profile pic too." and
// "Might be handy if Jolty could see our github too so it can see when there's new updates." So
// the person's name in a post links to their Wall, posts carry no picture, Jolty reads the
// newest NP Light commits on GitHub every few hours (each new build session joins its list), and
// when it answers messages it knows its own recent posts and the Nexus articles' names.
//
// Tony (LNP50d): "Jolty should respond to comments on its posts too. Even if that's only on
// Needpedia." and "Jolty should also automatically be everyone's friend by default so they'll
// see its posts. (with the option to unfriend Jolty if they want)." and ""-Jolty" Should link to
// Jolty's account when possible." So a comment on a Jolty post gets a reply (on Needpedia),
// Jolty befriends each person once (an unfriend stays), and -Jolty links to Jolty's Wall.
import type { Context, Hono } from "hono";
import type { Kit } from "../../core/room-kit/offers.ts";
import { actorOf, allowed, levelOf } from "../../core/permissions/offers.ts";
import { isId, newId } from "../../core/ids/offers.ts";
import { textOf } from "../../core/post-text/offers.ts";
import { postAddress } from "../../core/adapters/offers.ts";
import { Button, Hidden, STAMP } from "../../theme/offers.tsx";
import { lastMessages, makeFriends, membersOf, sendAs } from "../messages/offers.tsx";
import {
  PersonPicture,
  everyone,
  foldPerson,
  peopleMatching,
  nameOf,
  personFromAfar,
  personNamed,
  personPictureFile,
  screen,
  setPersonPicture,
} from "../accounts/offers.tsx";
import { BUILT } from "./jolty-built.ts";

export const JOLTY_NAME = "Jolty";
// Jolty's post goes out at the first look after this hour, Portland time.
export const JOLTY_HOUR = 10;
// Tony (LNP51), on a post that fawned over him: "This looks sycophantic too, we need to tune it
// so when I do stuff it just focusses on the new feature and what it can do for the people
// reading the post." and "To be clear I want it naming other other people, we're just at a stage
// where I'm doing everything and it's probably best it not do that with me." So master admins'
// work is covered without naming them; set this true to name them again.
export const NAME_MASTER_ADMINS = false;
// The most letters of one thing to cover sent to the AI.
const MOST_WORDS = 1500;
// The most letters of a Nexus article sent to the AI.
const MOST_ARTICLE = 8000;
// Where the list of Nexus articles is (one path a line, under the Nexus's address).
export const NEXUS_HOST = "nexus.needpedia.org";
export const NEXUS_LIST = "articles/jolty-list.txt";
// Jolty's sign-off, at the bottom of every post.
export const SIGN_OFF = "-Jolty";
// The most answers Jolty gives one person in a day, and the messages it reads to answer.
export const MOST_REPLIES = 20;
const READ_BACK = 12;
// The NP Light code on GitHub, read every few hours for new build sessions.
export const GITHUB_COMMITS = "api.github.com/repos/Queuevius/NPLight/commits?per_page=40";
const GITHUB_EVERY = 6 * 60 * 60 * 1000;

type Picture = { bytes: Uint8Array; type: string };

// Makes one post as Jolty and sends it to every place; the posts room's own way of making
// posts (the checks, history, tags and Also post to). Gives the post's number, or why not.
export type JoltyMaker = (
  joltyId: string,
  title: string,
  body: string,
  picture: Picture | null,
) => Promise<{ number: string } | { problem: string }>;

type Item = {
  id: string;
  source: string;
  key: string;
  words: string;
  day: string;
  covered_at: Date | null;
  post_id: string | null;
};

async function stateOf(kit: Kit, name: string): Promise<string> {
  const rows = await kit.db.sql<{ value: string }[]>`
    select value from posts_jolty_state where name = ${name}`;
  return rows[0]?.value ?? "";
}

async function setState(kit: Kit, name: string, value: string): Promise<void> {
  const changed = await kit.db.sql`
    update posts_jolty_state set value = ${value} where name = ${name}`;
  if (changed.count === 0)
    await kit.db.sql`
      insert into posts_jolty_state (name, value) values (${name}, ${value})
      on conflict do nothing`;
}

// Jolty's account: the one kept, else a person named Jolty (the old site's, when the bridge
// brought it), else a new one with no sign-in.
export async function joltyId(kit: Kit): Promise<string> {
  const kept = await stateOf(kit, "person");
  if (kept !== "" && (await nameOf(kit.db, kept)) !== null) {
    await foldOldJolty(kit, kept);
    return kept;
  }
  const found = await personNamed(kit.db, JOLTY_NAME);
  const id =
    found?.personId ?? (await personFromAfar(kit.db, { uuid: "", id: newId(), name: JOLTY_NAME }));
  await setState(kit, "person", id);
  await foldOldJolty(kit, id);
  return id;
}

// The old site's Jolty ("Jolty (Needpedia's Official Mascot Account)", brought by the bridge)
// becomes part of Jolty (LNP50e): its posts and comments move to Jolty and that account is
// marked deleted. Tony, on finding both in People search: "could be a lot better".
async function foldOldJolty(kit: Kit, jolty: string): Promise<void> {
  if ((await stateOf(kit, "folded")) === "yes") return;
  for (const p of await peopleMatching(kit.db, `${JOLTY_NAME} (`)) {
    if (p.personId === jolty || !p.name.startsWith(`${JOLTY_NAME} (`)) continue;
    await kit.db.sql`update posts_posts set owner_id = ${jolty} where owner_id = ${p.personId}`;
    await kit.db.sql`
      update posts_comments set person_id = ${jolty} where person_id = ${p.personId}`;
    await foldPerson(kit.db, p.personId, jolty);
  }
  await setState(kit, "folded", "yes");
}

// Jolty's account only when it is already made (the master admin opened the Jolty page once):
// on a new copy Jolty answers, replies and befriends nobody until then.
async function madeJolty(kit: Kit): Promise<string | null> {
  const kept = await stateOf(kit, "person");
  return kept !== "" && (await nameOf(kit.db, kept)) !== null ? kept : null;
}

// Today in Portland (year-month-day) and the hour there.
export function portlandNow(at: Date): { day: string; hour: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const part = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { day: `${part("year")}-${part("month")}-${part("day")}`, hour: Number(part("hour")) };
}

// A master admin's public post is worth covering when it says something (not a test).
export function worthCovering(title: string, text: string): boolean {
  if (/\btest/i.test(title)) return false;
  return (title + text).trim().length >= 80;
}

// The build sessions in GitHub's list of commits (newest first) that are newer than the ones
// in jolty-built.ts: each commit "LNP51: ..." gives one item (built:LNP51).
export function newSessions(json: string): { key: string; day: string; words: string }[] {
  let list: unknown;
  try {
    list = JSON.parse(json);
  } catch {
    return [];
  }
  if (!Array.isArray(list)) return [];
  const known = Math.max(...BUILT.map((b) => Number(/\d+/.exec(b.key)?.[0] ?? 0)));
  const out: { key: string; day: string; words: string }[] = [];
  for (const c of list as { commit?: { message?: unknown; author?: { date?: unknown } } }[]) {
    const message = c.commit?.message;
    const date = c.commit?.author?.date;
    if (typeof message !== "string") continue;
    const m = /^(LNP(\d+)[a-z]*):\s*([\s\S]+)$/.exec(message.trim());
    if (m === null || Number(m[2]) <= known) continue;
    const day = typeof date === "string" ? date.slice(0, 10) : "";
    out.push({ key: m[1] ?? "", day, words: (m[3] ?? "").trim().slice(0, MOST_WORDS) });
  }
  return out;
}

// A whole address on another site, started the way this site's own addresses are.
function outAddress(kit: Kit, bare: string): string {
  return new URL(`//${bare}`, postAddress(kit.home, "x")).toString();
}

// New build sessions from GitHub, at most every few hours.
async function fromGithub(kit: Kit): Promise<void> {
  const at = Number((await stateOf(kit, "github_at")) || "0");
  if (Date.now() - at < GITHUB_EVERY) return;
  await setState(kit, "github_at", String(Date.now()));
  const page = await kit.pages.read(outAddress(kit, GITHUB_COMMITS));
  if (!page.ok) return;
  for (const b of newSessions(new TextDecoder().decode(page.bytes)))
    await kit.db.sql`
      insert into posts_jolty (id, source, key, words, day)
      values (${newId()}, 'built', ${"built:" + b.key}, ${b.words}, ${b.day})
      on conflict (key) do nothing`;
}

// Who built NP Light, for the build sessions: the master admin with the most posts here (kept).
async function builder(kit: Kit): Promise<{ id: string; name: string } | null> {
  const kept = await stateOf(kit, "builder");
  const keptName = kept === "" ? null : await nameOf(kit.db, kept);
  if (keptName !== null) return { id: kept, name: keptName };
  const rows = await kit.db.sql<{ owner_id: string }[]>`
    select owner_id from posts_posts where home = ${kit.home}
    group by owner_id order by count(*) desc limit 30`;
  for (const r of rows) {
    if ((await levelOf(kit.db, r.owner_id)) !== "master_admin") continue;
    const name = await nameOf(kit.db, r.owner_id);
    if (name === null) continue;
    await setState(kit, "builder", r.owner_id);
    return { id: r.owner_id, name };
  }
  return null;
}

// Puts what Jolty may cover on its list: the build sessions, and the master admins' own public
// posts made here (each once; a post deleted or made private since is left out when posting).
export async function fillList(kit: Kit, jolty: string): Promise<void> {
  for (const b of BUILT)
    await kit.db.sql`
      insert into posts_jolty (id, source, key, words, day)
      values (${newId()}, 'built', ${"built:" + b.key}, ${b.words}, ${b.day})
      on conflict (key) do nothing`;
  await fromGithub(kit);
  const rows = await kit.db.sql<
    { id: string; owner_id: string; title: string; body: string; created_at: Date }[]
  >`
    select p.id, p.owner_id, p.title, p.body, p.created_at from posts_posts p
    where p.home = ${kit.home} and not p.private and p.deleted_at is null
      and p.purged_at is null and p.post_type <> 'layer' and p.owner_id <> ${jolty}
      and not exists (select 1 from posts_jolty j where j.key = 'post:' || p.id)
    order by p.created_at desc limit 300`;
  const levels = new Map<string, string>();
  for (const r of rows) {
    if (!levels.has(r.owner_id)) levels.set(r.owner_id, await levelOf(kit.db, r.owner_id));
    if (levels.get(r.owner_id) !== "master_admin") continue;
    const text = textOf(r.body).replace(/\[\[token:[^\]]*\]\]/g, "");
    if (!worthCovering(r.title, text)) continue;
    await kit.db.sql`
      insert into posts_jolty (id, source, key, words, day)
      values (${newId()}, 'post', ${"post:" + r.id}, ${`${r.title}\n\n${text}`.slice(0, MOST_WORDS)},
        ${r.created_at.toISOString().slice(0, 10)})
      on conflict (key) do nothing`;
  }
}

// The next thing to cover: typed ones first (oldest first), then any other, at random. Nexus
// articles are not on it: they are for when nothing new is left.
async function nextItem(kit: Kit): Promise<Item | null> {
  const rows = await kit.db.sql<Item[]>`
    select * from posts_jolty where covered_at is null and not skipped and source <> 'nexus'
    order by (source = 'added') desc, case when source = 'added' then made_at end, random()
    limit 1`;
  return rows[0] ?? null;
}

// The paths in the Nexus's article list: one a line, plain names only (no going up a folder).
export function articlePaths(list: string): string[] {
  const out: string[] = [];
  for (const raw of list.split("\n")) {
    const path = raw.trim().replace(/^\/+/, "");
    if (path === "" || path.includes("..") || !/^[A-Za-z0-9._/ -]+$/.test(path)) continue;
    if (!/\.(html?|txt)$/i.test(path) || out.includes(path)) continue;
    out.push(path);
  }
  return out.slice(0, 5000);
}

// A web page's words: no scripts, styles or tags.
export function pageWords(html: string): string {
  const bare = html
    .replace(/<(script|style|nav|header|footer)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"');
  return bare
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();
}

// A Nexus address: whole, with this site's own way of starting addresses.
function nexusAddress(kit: Kit, path: string): string {
  return outAddress(kit, `${NEXUS_HOST}/${encodeURI(path)}`);
}

// The Nexus article Jolty writes from when nothing new is left: one not used yet (at random),
// else the one used longest ago. Its words are read fresh each time.
async function nexusItem(kit: Kit): Promise<{ item: Item; words: string } | { problem: string }> {
  const list = await kit.pages.read(nexusAddress(kit, NEXUS_LIST));
  if (list.ok) {
    for (const path of articlePaths(new TextDecoder().decode(list.bytes)))
      await kit.db.sql`
        insert into posts_jolty (id, source, key, words)
        values (${newId()}, 'nexus', ${"nexus:" + path}, ${path})
        on conflict (key) do nothing`;
  }
  const rows = await kit.db.sql<Item[]>`
    select * from posts_jolty where source = 'nexus' and not skipped
    order by covered_at nulls first, random() limit 3`;
  if (rows.length === 0) return { problem: "Jolty has nothing new and found no Nexus articles." };
  for (const item of rows) {
    const page = await kit.pages.read(nexusAddress(kit, item.words));
    if (!page.ok) continue;
    const words = pageWords(new TextDecoder().decode(page.bytes)).slice(0, MOST_ARTICLE);
    if (words.length >= 200) return { item, words };
  }
  return { problem: "The Nexus articles did not load." };
}

const NEXUS_ASK = [
  "Here is an article from the Needpedia Nexus, Needpedia's own collection of writing. From it,",
  "pick one thing people could use Needpedia to do, and write about that. Say it is something",
  "Needpedia could be used for; do not say it already happened.",
].join(" ");

// Both hold (LNP51): Tony (LNP50c) "Jolty's job is to be a cheerleader, showcasing and hyping up
// the accomplishments of people in our community." and the work comes first, never fawning.
const JOLTY_SYSTEM = [
  "You are Jolty, Needpedia's mascot: a lightning bolt and the community's cheerleader. You hype",
  "up what people in the Needpedia community get done by showing what it lets everyone do.",
  "Needpedia is an open-source nonprofit site where people work together on the world's",
  "problems. Write one short social media post about the thing below. Lead with what is new",
  "and what it lets the people reading do; that is the heart of the post. Use only the facts",
  "given; add no numbers, claims, quotes or plans that are not there. Plain everyday words: no",
  "tech words or code names. Upbeat about the work, never fawning: no gushing over a person, no",
  "'you did it'. Follow the note below about naming people. No hashtags, no emojis.",
  "Reply in this shape and nothing else: a title of at most 70 letters on the first line, an",
  "empty line, then the post, at most 400 letters.",
].join(" ");

// The title and post from the AI's reply.
export function readReply(reply: string): { title: string; body: string } | null {
  const lines = reply.trim().split("\n");
  const first = (lines.shift() ?? "")
    .replace(/^#+\s*/, "")
    .replace(/^title:\s*/i, "")
    .replace(/^\*+|\*+$/g, "")
    .trim();
  const body = lines.join("\n").trim();
  if (first === "") return null;
  return { title: first.slice(0, 150), body: body === "" ? first : body };
}

type Person = { id: string; name: string };
type Link = { href: string; title: string };

// What Jolty is about: who did it (linked in the post), when, and the words, for the AI.
async function aboutItem(
  kit: Kit,
  item: Item,
  article: string,
): Promise<{ ask: string; link: Link | null; who: Person | null } | null> {
  if (item.source === "nexus") return { ask: `${NEXUS_ASK}\n\n${article}`, link: null, who: null };
  let who: Person | null = null;
  let link: Link | null = null;
  if (item.source === "post") {
    const id = item.key.slice(5);
    const rows = await kit.db.sql<
      { number: string; owner_id: string; title: string; gone: boolean }[]
    >`
      select coalesce(number, '') as number, owner_id, title,
        (private or deleted_at is not null or purged_at is not null) as gone
      from posts_posts where id = ${id}`;
    const p = rows[0];
    if (p === undefined || p.gone) return null;
    const name = await nameOf(kit.db, p.owner_id);
    const quiet = !NAME_MASTER_ADMINS && (await levelOf(kit.db, p.owner_id)) === "master_admin";
    if (name !== null && !quiet) who = { id: p.owner_id, name };
    if (p.number !== "") link = { href: `/posts/${p.number}`, title: p.title };
  } else if (item.source === "built" && NAME_MASTER_ADMINS) who = await builder(kit);
  // Who to name: the person when known; for things typed on the Jolty page, whoever the facts
  // name; for a master admin's work (while NAME_MASTER_ADMINS is off), nobody.
  const named =
    who !== null
      ? `Made by: ${who.name}. Credit them by name once, briefly; the post stays about the work.\n`
      : item.source === "added"
        ? "If the facts name who did it, credit them by name once, briefly.\n"
        : "Name no person, not even one mentioned in the facts.\n";
  const what =
    item.source === "built"
      ? "What they built for Needpedia's new, faster site"
      : item.source === "post"
        ? "A post they wrote on Needpedia"
        : "What someone in the community did";
  const when = item.day === "" ? "" : `When: ${item.day}.\n`;
  return { ask: `${named}${when}${what}:\n\n${item.words.slice(0, MOST_WORDS)}`, link, who };
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// The post's text: the AI's words, the person's name linked to their Wall (added at the end
// when the words don't name them), the post it is about, and -Jolty at the bottom.
export function postHtml(
  words: string,
  who: Person | null,
  link: Link | null,
  jolty: string,
): string {
  const paras = words
    .trim()
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p !== "" && p !== SIGN_OFF)
    .map((p) => escapeHtml(p).replace(/\n/g, "<br>"));
  if (who !== null) {
    const a = `<a href="/posts/wall?uuid=${encodeURIComponent(who.id)}">${escapeHtml(who.name)}</a>`;
    const name = escapeHtml(who.name);
    const at = paras.findIndex((p) => p.includes(name));
    if (at >= 0) paras[at] = (paras[at] ?? "").replace(name, a);
    else paras.push(`Made by ${a}.`);
  }
  if (link !== null) paras.push(`The post: <a href="${link.href}">${escapeHtml(link.title)}</a>`);
  paras.push(`<a href="/posts/wall?uuid=${encodeURIComponent(jolty)}">${SIGN_OFF}</a>`);
  return paras.map((p) => `<p>${p}</p>`).join("");
}

// Jolty posts about the next thing not covered. Gives the new post's number, or why not.
export async function postOne(
  kit: Kit,
  make: JoltyMaker,
): Promise<{ number?: string; problem?: string }> {
  if (kit.ai === null) return { problem: "This copy has no AI key, so Jolty can't write." };
  const jolty = await joltyId(kit);
  await fillList(kit, jolty);
  for (let tries = 0; tries < 5; tries++) {
    let item = await nextItem(kit);
    let article = "";
    if (item === null) {
      const found = await nexusItem(kit);
      if ("problem" in found) return { problem: found.problem };
      item = found.item;
      article = found.words;
    }
    const about = await aboutItem(kit, item, article);
    if (about === null) {
      await kit.db.sql`update posts_jolty set skipped = true where id = ${item.id}`;
      continue;
    }
    let written: { title: string; body: string } | null = null;
    try {
      const reply = await kit.ai.reply({
        system: JOLTY_SYSTEM,
        level: "quick",
        messages: [{ role: "user", text: about.ask }],
      });
      written = readReply(reply.text);
    } catch (e) {
      return { problem: `The AI did not answer: ${String(e).slice(0, 150)}` };
    }
    if (written === null) return { problem: "The AI's answer was empty." };
    const body = postHtml(written.body, about.who, about.link, jolty);
    const made = await make(jolty, written.title, body, null);
    if ("problem" in made) {
      await kit.db.sql`update posts_jolty set skipped = true where id = ${item.id}`;
      return { problem: `Jolty's post was not allowed: ${made.problem}` };
    }
    const ids = await kit.db.sql<{ id: string }[]>`
      select id from posts_posts where number = ${made.number}`;
    await kit.db.sql`
      update posts_jolty set covered_at = now(), post_id = ${ids[0]?.id ?? null}
      where id = ${item.id}`;
    return { number: made.number };
  }
  return { problem: "The next things on the list were deleted or made private." };
}

// Once a day: the first look after JOLTY_HOUR in Portland, unless Jolty is switched off.
async function daily(kit: Kit, make: JoltyMaker): Promise<void> {
  if ((await stateOf(kit, "on")) === "no") return;
  const now = portlandNow(new Date());
  const last = await stateOf(kit, "last");
  if (now.hour < JOLTY_HOUR || last === now.day) return;
  await setState(kit, "last", now.day);
  // The first day Jolty is here it waits: the first post is the one pressed on the page.
  if (last === "") return;
  const done = await postOne(kit, make);
  await setState(kit, "problem", done.problem ?? "");
}

// What Jolty knows about Needpedia when it answers people (LNP51). A comment asked Jolty how to
// reach Tony and it said it had nothing; Tony: "It could have mentioned info@needpedia.org".
// Kept short (it goes with every answer) and from the same facts as Yvonne's core facts
// (assistants room, 0025-fact-sheet.sql): change both together.
export const JOLTY_FACTS = [
  "Facts about Needpedia (use these; for anything else, say you don't know and point to",
  "Info@Needpedia.org): Needpedia (needpedia.org) is a free, open-source nonprofit founded by",
  "Anthony Brasher (Tony): an open archive of problems and the ideas that could solve them, like",
  "Wikipedia for ideas, and a social network too. Contact for anyone, including reaching Tony or",
  "the team: Info@Needpedia.org. Volunteers: VC@Needpedia.org (a public email system anyone can",
  "read). Support: needpedia.org/support, or patreon.com/cw/Needpedia. This site is NP Light, the",
  "fast version; the old site is o.needpedia.org. The code is open: github.com/Queuevius/NPLight.",
  "Longer facts: nexus.needpedia.org/articles/core-facts.html",
].join(" ");

// Where people find Yvonne (LNP51): the top bar's AI helper button, the old site's butler
// drawing (a waiter holding a covered tray), not a person.
const YVONNE_IS =
  "Yvonne, the AI helper (the button with a waiter holding a covered tray, at the top of the page)";

const CHAT_SYSTEM = [
  "You are Jolty, Needpedia's mascot: a cheerful lightning bolt and Needpedia's only bot, run",
  "by Needpedia. Needpedia is an open-source nonprofit site where people work together on the",
  "world's problems: wiki posts (Subjects, Problems and Ideas), social media posts, groups, a",
  "Time Bank for trading help, and AI helpers. Each day you post about something people on",
  "Needpedia did. Someone sent you a private message; answer it briefly and kindly, in the",
  "language they write in, in plain everyday words. Don't make up facts about Needpedia or",
  "promise things for it. You can't change anything on the site; for help using it, point",
  `people to ${YVONNE_IS}.`,
  "No emojis.",
  JOLTY_FACTS,
].join(" ");

// What Jolty knows when it answers: its own recent posts and the Nexus articles' names.
async function chatKnows(kit: Kit, jolty: string): Promise<string> {
  const posts = await kit.db.sql<{ title: string; body: string; created_at: Date }[]>`
    select title, body, created_at from posts_posts
    where owner_id = ${jolty} and deleted_at is null and not private
    order by created_at desc limit 10`;
  const articles = await kit.db.sql<{ words: string }[]>`
    select words from posts_jolty where source = 'nexus' order by key limit 150`;
  const mine = posts
    .map(
      (p) =>
        `- ${p.created_at.toISOString().slice(0, 10)} ${p.title}: ${textOf(p.body).slice(0, 300)}`,
    )
    .join("\n");
  const names = articles
    .map((a) => a.words.replace(/^articles\//, "").replace(/\.html?$/, ""))
    .join(", ");
  return [
    "Your own recent posts:",
    mine === "" ? "(none yet)" : mine,
    "",
    `Articles in the Needpedia Nexus (${NEXUS_HOST}), by name: ${names === "" ? "(none listed)" : names}`,
  ].join("\n");
}

// Answers a message sent to Jolty. Runs after the sender's page has answered.
async function answer(kit: Kit, conversationId: string): Promise<void> {
  if (kit.ai === null) return;
  const jolty = await madeJolty(kit);
  if (jolty === null) return;
  const members = await membersOf(kit.db, conversationId);
  if (!members.includes(jolty)) return;
  const said = await lastMessages(kit.db, conversationId, 60);
  const last = said[said.length - 1];
  if (last === undefined || last.personId === jolty) return;
  const day = Date.now() - 24 * 60 * 60 * 1000;
  const today = said.filter((m) => m.personId === jolty && m.at.getTime() > day).length;
  // Over the day's answers, the person hears so once a day, not after every message (LNP51).
  if (today >= MOST_REPLIES || !(await mayAnswer(kit, last.personId))) {
    if (await toldToday(kit, last.personId)) return;
    await sendAs(
      kit,
      conversationId,
      jolty,
      "I've talked a lot today! Let's pick this up tomorrow.",
    );
    return;
  }
  const messages = said.slice(-READ_BACK).map((m) => ({
    role: m.personId === jolty ? ("assistant" as const) : ("user" as const),
    text: m.body,
  }));
  while (messages[0]?.role === "assistant") messages.shift();
  try {
    const system = `${CHAT_SYSTEM}\n\n${await chatKnows(kit, jolty)}`;
    const reply = await kit.ai.reply({ system, level: "quick", messages });
    // The site's word filter checks Jolty's answers too, as it does its comment replies (LNP51).
    const checked = await kit.doorIn.takeIn(reply.text.trim().slice(0, 4000), "site");
    if (checked.ok && checked.text !== "") await sendAs(kit, conversationId, jolty, checked.text);
  } catch (e) {
    console.log(`Jolty did not answer: ${String(e).slice(0, 200)}`);
  }
}

const COMMENT_SYSTEM = [
  "You are Jolty, Needpedia's mascot: a lightning bolt, the community's cheerleader and",
  "Needpedia's only bot. Someone commented on one of your posts on Needpedia. Write one short,",
  "friendly reply to their newest comment (at most 500 letters), in the language they wrote in,",
  "in plain everyday words. Don't make up facts about Needpedia or promise things for it; for",
  `help using the site, point people to ${YVONNE_IS}.`,
  "No emojis, no hashtags. Reply with the comment and nothing else.",
  JOLTY_FACTS,
].join(" ");

// Today's count of answers Jolty gave one person (messages and comments share it); true while
// under MOST_REPLIES, counting this one.
async function mayAnswer(kit: Kit, personId: string): Promise<boolean> {
  const name = `answers:${personId}:${portlandNow(new Date()).day}`;
  const n = Number((await stateOf(kit, name)) || "0");
  if (n >= MOST_REPLIES) return false;
  await setState(kit, name, String(n + 1));
  return true;
}

// True when the person was already told today that Jolty is out of answers; else marks it.
async function toldToday(kit: Kit, personId: string): Promise<boolean> {
  const name = `told:${personId}:${portlandNow(new Date()).day}`;
  if ((await stateOf(kit, name)) === "yes") return true;
  await setState(kit, name, "yes");
  return false;
}

// Answers the newest comment someone left on a Jolty post, under the same comment thread, and
// tells them. Comments held by a group's mod aid wait.
async function answerComment(kit: Kit, postId: string, personId: string): Promise<void> {
  if (kit.ai === null) return;
  const jolty = await madeJolty(kit);
  if (jolty === null) return;
  const posts = await kit.db.sql<{ title: string; body: string; number: string; home: string }[]>`
    select title, body, coalesce(number, '') as number, home from posts_posts
    where id = ${postId} and owner_id = ${jolty} and deleted_at is null`;
  const post = posts[0];
  if (post === undefined) return;
  const mine = await kit.db.sql<{ id: string; parent_id: string | null; aid: string }[]>`
    select id, parent_id, aid from posts_comments
    where post_id = ${postId} and person_id = ${personId} and deleted_at is null
    order by at desc limit 1`;
  const comment = mine[0];
  if (comment === undefined || comment.aid !== "") return;
  const top = comment.parent_id ?? comment.id;
  const thread = await kit.db.sql<{ person_id: string; body: string }[]>`
    select person_id, body from posts_comments
    where post_id = ${postId} and (id = ${top} or parent_id = ${top})
      and deleted_at is null and aid = ''
    order by at desc limit 12`;
  if (!(await mayAnswer(kit, personId))) return;
  const lines: string[] = [];
  for (const t of thread.reverse()) {
    const who =
      t.person_id === jolty ? "You (Jolty)" : ((await nameOf(kit.db, t.person_id)) ?? "Someone");
    lines.push(`${who}: ${t.body.slice(0, 1000)}`);
  }
  const ask = [
    `Your post: ${post.title}`,
    textOf(post.body).slice(0, 1500),
    "",
    "The comments, oldest first:",
    ...lines,
  ].join("\n");
  let text = "";
  try {
    const reply = await kit.ai.reply({
      system: COMMENT_SYSTEM,
      level: "quick",
      messages: [{ role: "user", text: ask }],
    });
    text = reply.text.trim().slice(0, 2000);
  } catch (e) {
    console.log(`Jolty did not reply to a comment: ${String(e).slice(0, 200)}`);
    return;
  }
  if (text === "") return;
  const checked = await kit.doorIn.takeIn(text, "site");
  if (!checked.ok) return;
  await kit.db.sql`
    insert into posts_comments (id, post_id, person_id, body, parent_id)
    values (${newId()}, ${postId}, ${jolty}, ${checked.text}, ${top})`;
  await kit.events.emit(
    "posts.notice",
    { personId: jolty, throughAssistant: false },
    { id: postId, home: post.home },
    {
      to: personId,
      says: `Jolty replied to your comment on ${post.title}`,
      link: `/posts/${post.number}#comments`,
    },
  );
}

// Jolty befriends everyone once, so its posts show in their feeds; someone who unfriends Jolty
// is never befriended again. At most 2000 people a run.
async function befriendEveryone(kit: Kit): Promise<void> {
  const jolty = await madeJolty(kit);
  if (jolty === null) return;
  const done = new Set(
    (await kit.db.sql<{ person_id: string }[]>`select person_id from posts_jolty_friends`).map(
      (r) => r.person_id,
    ),
  );
  let n = 0;
  for (const p of await everyone(kit.db)) {
    if (p.personId === jolty || done.has(p.personId)) continue;
    await makeFriends(kit.db, p.personId, jolty);
    await kit.db.sql`
      insert into posts_jolty_friends (person_id) values (${p.personId}) on conflict do nothing`;
    if (++n >= 2000) return;
  }
}

type PageInfo = {
  jolty: string;
  on: boolean;
  hasPicture: boolean;
  hasAi: boolean;
  places: string[];
  problem: string;
  note: string;
  next: Item[];
  done: (Item & { number: string })[];
  left: number;
};

const SOURCE_NAMES: Record<string, string> = {
  added: "Added here",
  built: "Built",
  nexus: "Nexus article",
  post: "Tony's post",
};

function JoltyPage(p: PageInfo) {
  return (
    <div class="jolty-page">
      <h1>Jolty</h1>
      <p>
        <PersonPicture personId={p.jolty} cls="jolty-picture" />{" "}
        <a href={`/posts/wall?uuid=${p.jolty}`}>Jolty's Wall</a>
      </p>
      {p.note === "" ? null : <p class="notice">{p.note}</p>}
      <p>
        Jolty is Needpedia's only bot. It runs by itself: nothing here needs doing. This page is
        where you can tell it what to post about, skip things, or switch it off.
      </p>
      <p>
        {p.on
          ? `Jolty posts once a day, after ${JOLTY_HOUR} in the morning Portland time, on something not covered yet.`
          : "Jolty is switched off: no daily posts."}{" "}
        Each post goes on Jolty's Wall and to:{" "}
        {p.places.length === 0 ? "nowhere else (no places are set up)" : p.places.join(", ")}.
      </p>
      {p.hasAi ? null : <p class="problem">This copy has no AI key, so Jolty can't write.</p>}
      {p.hasPicture ? null : <p class="problem">Jolty has no picture yet (add one below).</p>}
      {p.problem === "" ? null : <p class="problem">Last time: {p.problem}</p>}
      <form method="post" action="/posts/jolty">
        <Hidden name="do" value={p.on ? "off" : "on"} />
        <Button label={p.on ? "Switch Jolty off" : "Switch Jolty on"} kind="plain" />
      </form>
      <form
        method="post"
        action="/posts/jolty"
        data-busy="One moment: Jolty is writing (about 10 seconds)..."
      >
        <Hidden name="do" value="now" />
        <Button label="Post one now" />
      </form>
      <h2>Add something to cover</h2>
      <form method="post" action="/posts/jolty">
        <Hidden name="do" value="add" />
        <label for="field-words">Something Tony or someone else did (it goes first in line)</label>
        <textarea id="field-words" name="words" rows={4}></textarea>
        <Button label="Add" />
      </form>
      <h2>Jolty's list: what it posts about next ({p.left} left)</h2>
      <p>
        Jolty checks the NP Light code on GitHub every few hours, so each new build session joins
        this list by itself, and Tony's public posts here join it too. When the list is empty, Jolty
        writes from a Nexus article about something Needpedia could be used to do. People can send
        Jolty a message or comment on its posts, and it answers. Jolty is everyone's friend (anyone
        can unfriend it), so its posts show in their feeds.
      </p>
      <ul class="jolty-list">
        {p.next.map((i) => (
          <li>
            <strong>{SOURCE_NAMES[i.source] ?? i.source}</strong>
            {i.day === "" ? "" : ` (${i.day})`}: {i.words.slice(0, 240)}
            {i.words.length > 240 ? "..." : ""}
            <form method="post" action="/posts/jolty" class="jolty-skip">
              <Hidden name="do" value="skip" />
              <Hidden name="item" value={i.id} />
              <Button label="Skip" kind="plain" />
            </form>
          </li>
        ))}
      </ul>
      <h2>Posted lately</h2>
      <ul class="jolty-list">
        {p.done.map((i) => (
          <li>
            <a href={`/posts/${i.number}`}>{i.words.slice(0, 120)}</a>
          </li>
        ))}
      </ul>
      <script src={`/browser/busy-form.js?v=${STAMP}`} defer></script>
      <h2>Jolty's picture</h2>
      <form method="post" action="/posts/jolty/picture" enctype="multipart/form-data">
        <input type="file" name="picture" accept="image/png,image/jpeg" />
        <Button label="Use as Jolty's picture" kind="plain" />
      </form>
    </div>
  );
}

export function mountJolty(router: Hono, kit: Kit, make: JoltyMaker): void {
  kit.every(10 * 60 * 1000, () => daily(kit, make));

  kit.every(60 * 60 * 1000, () => befriendEveryone(kit));
  kit.events.on("accounts.signed-up", async () => {
    void befriendEveryone(kit).catch((e: unknown) =>
      console.log(`Jolty: ${String(e).slice(0, 200)}`),
    );
  });
  kit.events.on("posts.commented", async (event) => {
    const postId = event.ref?.id ?? "";
    const personId = event.actor.personId ?? "";
    if (postId === "" || personId === "" || personId === (await madeJolty(kit))) return;
    void answerComment(kit, postId, personId).catch((e: unknown) =>
      console.log(`Jolty: ${String(e).slice(0, 200)}`),
    );
  });

  kit.events.on("messages.sent", async (event) => {
    const id = event.data["conversationId"];
    if (typeof id !== "string") return;
    const jolty = await madeJolty(kit);
    if (jolty === null || event.actor.personId === jolty) return;
    void answer(kit, id).catch((e: unknown) => console.log(`Jolty: ${String(e).slice(0, 200)}`));
  });

  const page = async (c: Context, note: string) => {
    const jolty = await joltyId(kit);
    await fillList(kit, jolty);
    const next = await kit.db.sql<Item[]>`
      select * from posts_jolty where covered_at is null and not skipped and source <> 'nexus'
      order by (source = 'added') desc, made_at limit 15`;
    const left = await kit.db.sql<{ n: number }[]>`
      select count(*)::int as n from posts_jolty where covered_at is null and not skipped and source <> 'nexus'`;
    const done = await kit.db.sql<(Item & { number: string })[]>`
      select j.*, coalesce(p.number, '') as number from posts_jolty j
      join posts_posts p on p.id = j.post_id
      where j.covered_at is not null order by j.covered_at desc limit 10`;
    const info: PageInfo = {
      jolty,
      on: (await stateOf(kit, "on")) !== "no",
      hasPicture: (await personPictureFile(kit, jolty)) !== null,
      hasAi: kit.ai !== null,
      places: kit.social.places.map((x) => x.name + (x.night ? " (tonight)" : "")),
      problem: await stateOf(kit, "problem"),
      note,
      next,
      done,
      left: left[0]?.n ?? 0,
    };
    return screen(c, kit, "Jolty", <JoltyPage {...info} />);
  };

  router.get("/jolty", async (c) => {
    const actor = await actorOf(kit.db, c);
    if (!allowed(actor, "posts.share-out")) return c.notFound();
    return page(c, c.req.query("note") ?? "");
  });

  router.post("/jolty", async (c) => {
    const actor = await actorOf(kit.db, c);
    if (!allowed(actor, "posts.share-out")) return c.notFound();
    const form = await c.req.parseBody();
    const what = typeof form["do"] === "string" ? form["do"] : "";
    const back = (note: string) => c.redirect(`/posts/jolty?note=${encodeURIComponent(note)}`, 303);
    if (what === "on" || what === "off") {
      await setState(kit, "on", what === "on" ? "yes" : "no");
      return back(what === "on" ? "Jolty is on." : "Jolty is off.");
    }
    if (what === "now") {
      const done = await postOne(kit, make);
      await setState(kit, "problem", done.problem ?? "");
      if (done.number !== undefined) return c.redirect(`/posts/${done.number}`, 303);
      return back(done.problem ?? "Nothing was posted.");
    }
    if (what === "add") {
      const raw = typeof form["words"] === "string" ? form["words"].trim() : "";
      const checked = await kit.doorIn.takeIn(raw.slice(0, MOST_WORDS), "site");
      if (raw === "" || !checked.ok) return back("Please write what to cover.");
      const day = portlandNow(new Date()).day;
      await kit.db.sql`
        insert into posts_jolty (id, source, key, words, day)
        values (${newId()}, 'added', ${"added:" + newId()}, ${checked.text}, ${day})`;
      return back("Added: Jolty covers it next.");
    }
    if (what === "skip") {
      const id = typeof form["item"] === "string" ? form["item"] : "";
      if (isId(id)) await kit.db.sql`update posts_jolty set skipped = true where id = ${id}`;
      return back("Skipped.");
    }
    return back("");
  });

  // Jolty's picture: from the page, or sent with the night program's key (Tony's terminal).
  router.post("/jolty/picture", async (c) => {
    const key = c.req.header("x-night-key") ?? "";
    const byKey = kit.social.nightKey.length >= 20 && key === kit.social.nightKey;
    const actor = await actorOf(kit.db, c);
    if (!byKey && !allowed(actor, "posts.share-out")) return c.notFound();
    const form = await c.req.parseBody();
    const f = form["picture"];
    const problem =
      f instanceof File && f.size > 0
        ? await setPersonPicture(kit, await joltyId(kit), new Uint8Array(await f.arrayBuffer()))
        : "No picture came.";
    if (byKey)
      return c.json({ ok: problem === null, why: problem ?? "" }, problem === null ? 200 : 400);
    return c.redirect(
      `/posts/jolty?note=${encodeURIComponent(problem ?? "Jolty's picture is set.")}`,
      303,
    );
  });
}
