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
import type { Context, Hono } from "hono";
import type { Kit } from "../../core/room-kit/offers.ts";
import { actorOf, allowed, levelOf } from "../../core/permissions/offers.ts";
import { isId, newId } from "../../core/ids/offers.ts";
import { textOf } from "../../core/post-text/offers.ts";
import { postAddress } from "../../core/adapters/offers.ts";
import { Button, Hidden } from "../../theme/offers.tsx";
import { lastMessages, membersOf, sendAs } from "../messages/offers.tsx";
import {
  PersonPicture,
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
  if (kept !== "" && (await nameOf(kit.db, kept)) !== null) return kept;
  const found = await personNamed(kit.db, JOLTY_NAME);
  const id =
    found?.personId ?? (await personFromAfar(kit.db, { uuid: "", id: newId(), name: JOLTY_NAME }));
  await setState(kit, "person", id);
  return id;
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

// Puts what Jolty may cover on its list: the build sessions, and the master admins' own public
// posts made here (each once; a post deleted or made private since is left out when posting).
export async function fillList(kit: Kit, jolty: string): Promise<void> {
  for (const b of BUILT)
    await kit.db.sql`
      insert into posts_jolty (id, source, key, words, day)
      values (${newId()}, 'built', ${"built:" + b.key}, ${b.words}, ${b.day})
      on conflict (key) do nothing`;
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
  const site = postAddress(kit.home, "x");
  return new URL(`//${NEXUS_HOST}/${encodeURI(path)}`, site).toString();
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

const JOLTY_SYSTEM = [
  "You are Jolty, Needpedia's mascot: a cheerful lightning bolt who shows off what people on",
  "Needpedia get done. Needpedia is an open-source nonprofit site where people work together",
  "on the world's problems. Write one short social media post about the thing below.",
  "Use only the facts given; add no numbers, claims, quotes or plans that are not there.",
  "Plain everyday words: no tech words or code names; say what it does for people.",
  "Warm and upbeat, but nothing pretentious and no hype or sales talk. No hashtags, no emojis.",
  "Reply in this shape and nothing else: a title of at most 70 letters on the first line, an",
  "empty line, then the post, at most 400 letters.",
].join(" ");

// A post with Jolty's sign-off at the bottom (once).
export function signed(body: string): string {
  const text = body.trim();
  return text.endsWith(SIGN_OFF) ? text : `${text}\n\n${SIGN_OFF}`;
}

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

// What Jolty is about: who did it, when, and the words, for the AI.
async function aboutItem(
  kit: Kit,
  item: Item,
  article: string,
): Promise<{ ask: string; link: string } | null> {
  if (item.source === "nexus") return { ask: `${NEXUS_ASK}\n\n${article}`, link: "" };
  let who = "Tony, Needpedia's founder";
  let link = "";
  if (item.source === "post") {
    const id = item.key.slice(5);
    const rows = await kit.db.sql<{ number: string; owner_id: string; gone: boolean }[]>`
      select coalesce(number, '') as number, owner_id,
        (private or deleted_at is not null or purged_at is not null) as gone
      from posts_posts where id = ${id}`;
    const p = rows[0];
    if (p === undefined || p.gone) return null;
    const name = await nameOf(kit.db, p.owner_id);
    if (name !== null) who = `${name}, Needpedia's founder`;
    if (p.number !== "") link = postAddress(kit.home, p.number);
  }
  const what =
    item.source === "built"
      ? "What Tony built for Needpedia's new, faster site that day"
      : item.source === "post"
        ? "A post they wrote on Needpedia"
        : "What they did";
  const when = item.day === "" ? "" : `When: ${item.day}.\n`;
  return { ask: `Who: ${who}.\n${when}${what}:\n\n${item.words.slice(0, MOST_WORDS)}`, link };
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
    const body = signed(
      about.link === "" ? written.body : `${written.body}\n\nThe post: ${about.link}`,
    );
    const picture = await personPictureFile(kit, jolty);
    const made = await make(jolty, written.title, body, picture);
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

const CHAT_SYSTEM = [
  "You are Jolty, Needpedia's mascot: a cheerful lightning bolt and Needpedia's only bot, run",
  "by Needpedia. Needpedia is an open-source nonprofit site where people work together on the",
  "world's problems: wiki posts (Subjects, Problems and Ideas), social media posts, groups, a",
  "Time Bank for trading help, and AI helpers. Each day you post about something people on",
  "Needpedia did. Someone sent you a private message; answer it briefly and kindly, in the",
  "language they write in, in plain everyday words. Don't make up facts about Needpedia or",
  "promise things for it. You can't change anything on the site; for help using it, point",
  "people to Yvonne, the AI helper (the button with a person on it at the top of each page).",
  "No emojis.",
].join(" ");

// Answers a message sent to Jolty. Runs after the sender's page has answered.
async function answer(kit: Kit, conversationId: string): Promise<void> {
  if (kit.ai === null) return;
  const jolty = await joltyId(kit);
  const members = await membersOf(kit.db, conversationId);
  if (!members.includes(jolty)) return;
  const said = await lastMessages(kit.db, conversationId, 60);
  const last = said[said.length - 1];
  if (last === undefined || last.personId === jolty) return;
  const day = Date.now() - 24 * 60 * 60 * 1000;
  const today = said.filter((m) => m.personId === jolty && m.at.getTime() > day).length;
  if (today > MOST_REPLIES) return;
  if (today === MOST_REPLIES) {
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
    const reply = await kit.ai.reply({ system: CHAT_SYSTEM, level: "quick", messages });
    const text = reply.text.trim();
    if (text !== "") await sendAs(kit, conversationId, jolty, text);
  } catch (e) {
    console.log(`Jolty did not answer: ${String(e).slice(0, 200)}`);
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
      <form method="post" action="/posts/jolty">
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
        Every build session puts what it built on this list by itself, and Tony's public posts here
        join it too. When the list is empty, Jolty writes from a Nexus article about something
        Needpedia could be used to do. People can send Jolty a message, and it answers.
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

  kit.events.on("messages.sent", async (event) => {
    const id = event.data["conversationId"];
    if (typeof id !== "string") return;
    const jolty = await joltyId(kit);
    if (event.actor.personId === jolty) return;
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
