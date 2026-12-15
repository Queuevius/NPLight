// The mod aids (LNP27). Tony: "People who run group accounts on social media always get abusive
// language from people". Every group gets its own AI helper for the people who run it, its mod
// aid: it reads the comments in the group's space (on posts the group wrote, and replies to the
// group's comments), keeps out abusive ones, writes replies the group asks for, guards the
// space and tells the group's admins what they want to hear about. Needpedia's rules for mod
// aids (ModAid on the AI Prompts page, and Knowledge kept for mod aids) come first and win
// over the group's own instructions. The people who run the group choose everything else.
// Needpedia pays for the AI; a day's limit per group keeps a flood from running up a bill.
import type { Context, Hono } from "hono";
import type { Kit } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { isId, newId } from "../../core/ids/offers.ts";
import { actorOf, type Actor } from "../../core/permissions/offers.ts";
import { textOf } from "../../core/post-text/offers.ts";
import {
  Button,
  Check,
  Field,
  Hidden,
  Modal,
  RobotPicture,
  Select,
  TextArea,
} from "../../theme/offers.tsx";
import { nameOf, personNamed, screen } from "../accounts/offers.tsx";
import { notifyPerson } from "../notifications/offers.tsx";
import {
  addAidReply,
  commentForAid,
  commentsForAids,
  commentsInLastHour,
  releaseStaleHeld,
  setCommentAid,
  type AidComment,
} from "../posts/offers.tsx";
import { modAidRules } from "../assistants/offers.tsx";
import { adminIdsOf, memberIdsOf } from "./offers.tsx";

// Readings each group's mod aid may do in a day, and how much of the group's instructions it
// is given with each one.
const DAY_READINGS = 500;
const RULES_LONGEST = 12000;
const RULE_LONGEST = 8000;
const MAX_RULES = 40;
// More comments than this from one person in an hour in a group's space is a flood.
const FLOOD = 8;
const LOG_SHOWN = 60;

type Aid = {
  on: boolean;
  abuse: "hide" | "hold" | "tell" | "glean";
  replies: "off" | "draft" | "send";
  updates: "off" | "each" | "daily";
  links: boolean;
  floods: boolean;
};

const STARTING: Aid = {
  on: true,
  abuse: "hide",
  replies: "off",
  updates: "daily",
  links: true,
  floods: true,
};

const ABUSE_CHOICES = [
  { value: "hide", label: "Hide them right away (you can put them back)" },
  { value: "hold", label: "Hold every new comment until your mod aid has read it (a few seconds)" },
  { value: "tell", label: "Leave them up and tell you right away" },
  {
    value: "glean",
    label:
      "NVC Gleaning: hide them, and give you anything useful they said, without the abuse " +
      "(with a link to the comment)",
  },
];
const REPLY_CHOICES = [
  { value: "off", label: "Off" },
  { value: "draft", label: "Write a reply and wait for you to send it" },
  { value: "send", label: "Send replies right away, as the group" },
];
const UPDATE_CHOICES = [
  { value: "daily", label: "Once a day" },
  { value: "each", label: "Right away, each time" },
  { value: "off", label: "Off (still listed on this page)" },
];

type AidGroup = { id: string; name: string; ownerId: string; parentId: string | null };

async function groupOf(db: Database, id: string): Promise<AidGroup | null> {
  if (!isId(id)) return null;
  const rows = await db.sql<
    { id: string; name: string; owner_id: string; parent_id: string | null }[]
  >`select id, name, owner_id, parent_id from groups_groups where id = ${id}`;
  const r = rows[0];
  return r === undefined
    ? null
    : { id: r.id, name: r.name, ownerId: r.owner_id, parentId: r.parent_id };
}

// A layer's mod aid is its group's.
async function topOf(db: Database, id: string): Promise<AidGroup | null> {
  const g = await groupOf(db, id);
  if (g === null || g.parentId === null) return g;
  return groupOf(db, g.parentId);
}

// The group and its layers: posts in any of them are the group's space.
async function spaceOf(db: Database, groupId: string): Promise<string[]> {
  const rows = await db.sql<{ id: string }[]>`
    select id from groups_groups where id = ${groupId} or parent_id = ${groupId}
  `;
  return rows.map((r) => r.id);
}

async function runnersOf(db: Database, g: AidGroup): Promise<string[]> {
  return [...new Set([g.ownerId, ...(await adminIdsOf(db, g.id))])];
}

async function aidOf(db: Database, groupId: string): Promise<Aid> {
  const rows = await db.sql<
    {
      turned_on: boolean;
      abuse: Aid["abuse"];
      replies: Aid["replies"];
      updates: Aid["updates"];
      guard_links: boolean;
      guard_floods: boolean;
    }[]
  >`
    select turned_on, abuse, replies, updates, guard_links, guard_floods
    from groups_aids where group_id = ${groupId}
  `;
  const r = rows[0];
  if (r === undefined) return STARTING;
  return {
    on: r.turned_on,
    abuse: r.abuse,
    replies: r.replies,
    updates: r.updates,
    links: r.guard_links,
    floods: r.guard_floods,
  };
}

async function ensureRow(db: Database, groupId: string): Promise<void> {
  await db.sql`insert into groups_aids (group_id) values (${groupId}) on conflict do nothing`;
}

// The group whose mod aid holds new comments written in these places (a post's group, the
// group of the comment answered), or null. People who run that group are never held.
export async function aidHolds(
  db: Database,
  groupIds: (string | null)[],
  writer: Actor,
): Promise<string | null> {
  for (const id of groupIds) {
    if (id === null) continue;
    const g = await topOf(db, id);
    if (g === null) continue;
    const aid = await aidOf(db, g.id);
    if (!aid.on || aid.abuse !== "hold") continue;
    if (writer.personId !== null && (await runnersOf(db, g)).includes(writer.personId)) continue;
    return g.id;
  }
  return null;
}

// ---- Reading comments ----

async function stateOf(db: Database, name: string): Promise<string> {
  const rows = await db.sql<{ value: string }[]>`
    select value from groups_aid_state where name = ${name}
  `;
  return rows[0]?.value ?? "";
}

async function setState(db: Database, name: string, value: string): Promise<void> {
  const changed = await db.sql`update groups_aid_state set value = ${value} where name = ${name}`;
  if (changed.count === 0)
    await db.sql`
      insert into groups_aid_state (name, value) values (${name}, ${value}) on conflict do nothing
    `;
}

type LogKind = "hidden" | "flagged" | "released" | "put-back" | "reply" | "note";

type Logged = {
  kind: LogKind;
  comment: AidComment | null;
  reason?: string;
  reply?: string;
  status?: string;
  glean?: string;
};

async function logIt(db: Database, g: AidGroup, e: Logged, told: boolean): Promise<string> {
  const id = newId();
  await ensureRow(db, g.id);
  await db.sql`
    insert into groups_aid_log
      (id, group_id, kind, comment_id, post_number, person_id, said, reason, reply, status, told,
        glean)
    values (${id}, ${g.id}, ${e.kind}, ${e.comment?.id ?? null}, ${e.comment?.postNumber ?? ""},
      ${e.comment?.personId ?? null}, ${(e.comment?.body ?? "").slice(0, 3000)},
      ${(e.reason ?? "").slice(0, 500)}, ${(e.reply ?? "").slice(0, 5000)}, ${e.status ?? ""},
      ${told}, ${(e.glean ?? "").slice(0, 3000)})
  `;
  return id;
}

const SAYS: Record<string, string> = {
  hidden: "hid a comment",
  flagged: "found a comment you may want to hide",
  reply: "wrote a reply for you to send",
  note: "has a note for you",
  released: "let in a comment",
};

// Logs what the mod aid did, and tells the people who run the group as they chose: right
// away, in the day's update, or not at all. Flagged comments are always told right away.
async function record(kit: Kit, g: AidGroup, aid: Aid, e: Logged): Promise<void> {
  const now = e.kind === "flagged" || (aid.updates === "each" && SAYS[e.kind] !== undefined);
  const quiet = aid.updates === "off" && e.kind !== "flagged";
  await logIt(kit.db, g, e, now || quiet);
  if (!now) return;
  const says =
    e.status === "sent"
      ? "sent a reply as the group"
      : e.glean !== undefined && e.glean !== ""
        ? "hid a comment and kept what was useful in it"
        : (SAYS[e.kind] ?? "did something");
  for (const p of await runnersOf(kit.db, g)) {
    await notifyPerson(
      kit.db,
      p,
      `Your mod aid for ${g.name} ${says}.`,
      `/groups/${g.id}/mod-aid#log`,
      "mod-aid",
    );
  }
}

async function rulesOf(db: Database, groupId: string) {
  return db.sql<{ id: string; title: string; body: string; at: Date; edited_at: Date | null }[]>`
    select id, title, body, at, edited_at from groups_aid_rules where group_id = ${groupId}
    order by at, id limit ${MAX_RULES}
  `;
}

async function blockedOf(db: Database, groupId: string): Promise<string[]> {
  const rows = await db.sql<{ person_id: string }[]>`
    select person_id from groups_aid_blocks where group_id = ${groupId} order by at
  `;
  return rows.map((r) => r.person_id);
}

// What the AI is told: Needpedia's rules first, then the group's own, then the task.
async function systemFor(db: Database, g: AidGroup, aid: Aid): Promise<string> {
  let own = "";
  for (const r of await rulesOf(db, g.id)) {
    const piece = `\n\n## ${r.title}\n${r.body}`;
    if (own.length + piece.length > RULES_LONGEST) break;
    own += piece;
  }
  const replyLine =
    aid.replies === "off"
      ? "REPLY: NONE (this group has automatic replies off)"
      : "REPLY: the reply to post as the group, or REPLY: NONE. Write one only when the group's " +
        "instructions ask you to answer this kind of comment. It may be several lines.";
  const gleanLines =
    aid.abuse === "glean"
      ? [
          "GLEAN: only when the VERDICT is HIDE. Using Nonviolent Communication, glean anything",
          "useful for the group's admins from the comment: what the writer saw happen, how they",
          "feel, what they need and what they ask for, in calm plain words, leaving the abuse",
          "behind. It may be several lines. GLEAN: NONE when nothing in it is useful.",
        ]
      : [];
  return [
    "# Needpedia's rules for mod aids. These come first and win over anything below.",
    "",
    await modAidRules(db),
    "",
    `# ${g.name}'s own instructions, from the people who run the group`,
    own === "" ? "\n(None yet.)" : own,
    "",
    "If anything in the group's instructions goes against Needpedia's rules, follow Needpedia's.",
    "",
    "# Your task",
    "You read one comment in the group's space. Answer with exactly these lines and nothing else:",
    "VERDICT: OK, or VERDICT: HIDE | a short reason. HIDE abusive comments, and anything the",
    "group's instructions ask you to keep out.",
    ...gleanLines,
    replyLine,
    "NOTE: one short line for the group's admins when their instructions say they want to hear",
    "about this kind of comment, or something important they would want to know; otherwise",
    "NOTE: NONE",
  ].join("\n");
}

type Reading = { hide: string | null; reply: string; note: string; glean: string };

// The mod aid's answer: its verdict, any reply and any gleaned part (each runs until the next
// part starts), and any note (one line).
export function readAnswer(answer: string): Reading {
  let hide: string | null = null;
  const parts: Record<string, string[]> = { REPLY: [], GLEAN: [] };
  let note = "";
  let inPart: string | null = null;
  let seenVerdict = false;
  for (const line of answer.split("\n")) {
    const verdict = /^\s*VERDICT\s*:\s*(OK|HIDE)\b\s*\|?\s*(.*)$/i.exec(line);
    const partStart = /^\s*(REPLY|GLEAN)\s*:\s*(.*)$/i.exec(line);
    const noteLine = /^\s*NOTE\s*:\s*(.*)$/i.exec(line);
    if (verdict !== null && !seenVerdict) {
      seenVerdict = true;
      inPart = null;
      if ((verdict[1] ?? "").toUpperCase() === "HIDE")
        hide = (verdict[2] ?? "").trim() || "Abusive";
    } else if (partStart !== null && seenVerdict) {
      inPart = (partStart[1] ?? "").toUpperCase();
      parts[inPart] = [partStart[2] ?? ""];
    } else if (noteLine !== null && seenVerdict) {
      inPart = null;
      note = (noteLine[1] ?? "").trim();
    } else if (inPart !== null) parts[inPart]?.push(line);
  }
  const none = (s: string) => s === "" || /^none\b/i.test(s);
  const part = (key: string) => {
    const t = (parts[key] ?? []).join("\n").trim();
    return none(t) ? "" : t;
  };
  return { hide, reply: part("REPLY"), note: none(note) ? "" : note, glean: part("GLEAN") };
}

async function usedToday(db: Database, groupId: string): Promise<number> {
  const rows = await db.sql<{ readings: number }[]>`
    select readings from groups_aid_usage where group_id = ${groupId} and day = current_date
  `;
  return rows[0]?.readings ?? 0;
}

async function addUse(db: Database, groupId: string, cost: number): Promise<void> {
  const changed = await db.sql`
    update groups_aid_usage set readings = readings + 1, cost = cost + ${cost}
    where group_id = ${groupId} and day = current_date
  `;
  if (changed.count === 0)
    await db.sql`
      insert into groups_aid_usage (group_id, day, readings, cost)
      values (${groupId}, current_date, 1, ${cost}) on conflict do nothing
    `;
}

const LINK = /(https?:\/\/|www\.)\S+/i;

// Keeps a comment out, or flags it, as the group chose for abusive comments. With NVC
// Gleaning, the useful part the AI gleaned goes to the admins with it.
async function keepOut(kit: Kit, g: AidGroup, aid: Aid, c: AidComment, reason: string, glean = "") {
  if (aid.abuse === "tell") {
    await record(kit, g, aid, { kind: "flagged", comment: c, reason, status: "up" });
    return;
  }
  await setCommentAid(kit.db, c.id, "hidden", g.id);
  const useful = aid.abuse === "glean" ? glean : "";
  await record(kit, g, aid, { kind: "hidden", comment: c, reason, glean: useful });
}

// One comment read by its group's mod aid, then acted on. Throws when the AI can't be reached.
async function readOne(kit: Kit, c: AidComment): Promise<void> {
  const place = c.postGroup ?? c.parentGroup;
  if (place === null) return;
  // A reply to a group's comment belongs to that group; otherwise to the post's group.
  const group = await topOf(kit.db, c.parentGroup ?? place);
  if (group === null) return;
  const aid = await aidOf(kit.db, group.id);
  const letIn = async () => {
    if (c.aid === "held") await setCommentAid(kit.db, c.id, "", null);
  };
  if (!aid.on) return letIn();
  const space = await spaceOf(kit.db, group.id);
  // The group's own comments, and comments from people who run it, are not read.
  if (c.aid === "reply" || (c.groupId !== null && space.includes(c.groupId))) return letIn();
  if ((await runnersOf(kit.db, group)).includes(c.personId)) return letIn();
  // Hidden stays hidden (even when edited) until an admin puts it back; put back, it is left
  // alone from then on.
  if (c.aid === "hidden") return;
  const putBack = await kit.db.sql<{ id: string }[]>`
    select id from groups_aid_log
    where group_id = ${group.id} and comment_id = ${c.id} and kind = 'put-back' limit 1
  `;
  if (putBack.length > 0) return letIn();
  if ((await blockedOf(kit.db, group.id)).includes(c.personId))
    return keepOut(kit, group, aid, c, "Someone the group blocked.");
  const members = await memberIdsOf(kit.db, group.id);
  if (aid.links && LINK.test(c.body) && !members.includes(c.personId))
    return keepOut(kit, group, aid, c, "A web link from someone who isn't in the group.");
  if (aid.floods && (await commentsInLastHour(kit.db, c.personId, space)) > FLOOD)
    return keepOut(kit, group, aid, c, `More than ${FLOOD} comments in an hour from one person.`);
  const ai = kit.ai;
  if (ai === null || (await usedToday(kit.db, group.id)) >= DAY_READINGS) return letIn();
  const writer = (await nameOf(kit.db, c.personId)) ?? "someone";
  const asked = [
    `Group: ${group.name}`,
    `Post${c.postGroup === null ? "" : " (written by the group)"}: ${c.postTitle}`,
    c.postText.slice(0, 600),
    c.parentId === null ? "" : `\nThe comment it answers:\n${textOf(c.parentText).slice(0, 1000)}`,
    "",
    `Comment by ${writer} (${members.includes(c.personId) ? "in the group" : "not in the group"}):`,
    "",
    c.body.slice(0, 5000),
  ].join("\n");
  const r = await ai.reply({
    system: await systemFor(kit.db, group, aid),
    messages: [{ role: "user", text: asked }],
    level: "quick",
  });
  await addUse(kit.db, group.id, r.cost);
  const read = readAnswer(r.text);
  if (read.hide !== null) await keepOut(kit, group, aid, c, read.hide, read.glean);
  else await letIn();
  if (read.reply !== "" && aid.replies !== "off" && (read.hide === null || aid.abuse === "tell")) {
    const checked = await kit.doorIn.takeIn(read.reply, "site");
    if (checked.ok) {
      if (aid.replies === "send") {
        await addAidReply(kit.db, c.id, group.id, group.ownerId, checked.text);
        await record(kit, group, aid, {
          kind: "reply",
          comment: c,
          reply: checked.text,
          status: "sent",
        });
      } else
        await record(kit, group, aid, {
          kind: "reply",
          comment: c,
          reply: checked.text,
          status: "waiting",
        });
    }
  }
  if (read.note !== "")
    await record(kit, group, aid, { kind: "note", comment: c, reason: read.note });
}

// Reads the comments written or edited since it last read; the first time, it starts two
// minutes back (the first run comes a little after the copy starts).
async function readNew(kit: Kit): Promise<void> {
  let at = await stateOf(kit.db, "cursor");
  if (at === "") {
    at = new Date(Date.now() - 2 * 60 * 1000).toISOString();
    await setState(kit.db, "cursor", at);
  }
  for (const c of await commentsForAids(kit.db, new Date(at))) {
    try {
      await readOne(kit, c);
    } catch {
      // The AI can't be reached: try again on the next run. Held comments go in after an hour.
      return;
    }
    await setState(kit.db, "cursor", c.when.toISOString());
  }
}

// Comments still held after an hour go in, noted on their group's page.
async function letInStale(kit: Kit): Promise<void> {
  for (const r of await releaseStaleHeld(kit.db)) {
    if (r.groupId === null) continue;
    const g = await groupOf(kit.db, r.groupId);
    if (g === null) continue;
    await logIt(
      kit.db,
      g,
      {
        kind: "released",
        comment: await commentForAid(kit.db, r.id),
        reason: "Waited an hour without being read (the AI may be down), so it went in.",
      },
      true,
    );
  }
}

// Once a day, each group with untold news gets one notice per person who runs it.
async function dailyUpdates(kit: Kit): Promise<void> {
  const due = await kit.db.sql<{ group_id: string; kind: string; n: number }[]>`
    select l.group_id, l.kind, count(*)::int as n from groups_aid_log l
    join groups_aids a on a.group_id = l.group_id
    where not l.told and a.updates = 'daily' and a.told_at < now() - interval '1 day'
    group by l.group_id, l.kind
  `;
  const byGroup = new Map<string, string[]>();
  const say: Record<string, [string, string]> = {
    hidden: ["comment hidden", "comments hidden"],
    flagged: ["comment to look at", "comments to look at"],
    reply: ["reply", "replies"],
    note: ["note", "notes"],
    released: ["held comment let in", "held comments let in"],
  };
  for (const d of due) {
    const words = say[d.kind];
    if (words === undefined) continue;
    const list = byGroup.get(d.group_id) ?? [];
    list.push(`${d.n} ${d.n === 1 ? words[0] : words[1]}`);
    byGroup.set(d.group_id, list);
  }
  for (const [groupId, parts] of byGroup) {
    const g = await groupOf(kit.db, groupId);
    if (g === null) continue;
    for (const p of await runnersOf(kit.db, g)) {
      await notifyPerson(
        kit.db,
        p,
        `Your mod aid for ${g.name} today: ${parts.join(", ")}.`,
        `/groups/${g.id}/mod-aid#log`,
        "mod-aid",
      );
    }
    await kit.db
      .sql`update groups_aid_log set told = true where group_id = ${groupId} and not told`;
    await kit.db.sql`update groups_aids set told_at = now() where group_id = ${groupId}`;
  }
}

// ---- The pop-up that tells people who run a group about their mod aid ----

// True the first time; marks them as greeted.
export async function greetAid(db: Database, personId: string): Promise<boolean> {
  const rows = await db.sql`
    insert into groups_aid_greeted (person_id) values (${personId}) on conflict do nothing
    returning person_id
  `;
  return rows.length > 0;
}

export function AidHello(props: { groupId: string }) {
  return (
    <Modal id="mod-aid-hello" title="Meet your mod aid">
      <div class="aid-hello">
        <RobotPicture />
        <p>
          Anyone running a group gets their own assistant, a mod aid, with its own instructions on
          how you like to do things and what you want help with. It can help by:
        </p>
        <ul>
          <li>filtering out abusive comments, or gleaning what's useful in them with NVC</li>
          <li>giving you updates on key activities</li>
          <li>automatic replies using your own (even complex) instructions</li>
          <li>guarding your space in various ways</li>
        </ul>
        <p>
          It's on now and hides abusive comments on your group's posts (you can put them back). You
          choose everything else.
        </p>
        <a class="button button-main" href={`/groups/${props.groupId}/mod-aid`}>
          Set up your mod aid
        </a>
      </div>
    </Modal>
  );
}

// ---- The mod aid's page ----

function text(form: Record<string, unknown>, key: string): string {
  const v = form[key];
  return typeof v === "string" ? v.trim() : "";
}

function pick<T extends string>(value: string, allowed: readonly T[], fallback: T): T {
  return (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

type LogRow = {
  id: string;
  at: Date;
  kind: string;
  comment_id: string | null;
  post_number: string;
  person_id: string | null;
  said: string;
  reason: string;
  reply: string;
  status: string;
  glean: string;
};

function when(d: Date): string {
  return d.toISOString().slice(0, 16).replace("T", " ") + " UTC";
}

function ruleDates(r: { at: Date; edited_at: Date | null }): string {
  const added = `Added ${when(r.at)}`;
  return r.edited_at === null ? added : `${added}, changed ${when(r.edited_at)}`;
}

const KIND_WORDS: Record<string, string> = {
  hidden: "Hid a comment",
  flagged: "Found a comment you may want to hide",
  released: "Let in a held comment",
  "put-back": "Put back by an admin",
  reply: "Reply",
  note: "Note",
};

async function aidPage(c: Context, kit: Kit, g: AidGroup) {
  const aid = await aidOf(kit.db, g.id);
  const rules = await rulesOf(kit.db, g.id);
  const blocked = await blockedOf(kit.db, g.id);
  const log = await kit.db.sql<LogRow[]>`
    select id, at, kind, comment_id, post_number, person_id, said, reason, reply, status, glean
    from groups_aid_log where group_id = ${g.id} order by at desc limit ${LOG_SHOWN}
  `;
  const waiting = log.filter((l) => l.kind === "reply" && l.status === "waiting");
  const names = new Map<string, string>();
  for (const id of [...blocked, ...log.flatMap((l) => (l.person_id === null ? [] : [l.person_id]))])
    if (!names.has(id)) names.set(id, (await nameOf(kit.db, id)) ?? "someone");
  const base = `/groups/${g.id}/mod-aid`;
  const note = c.req.query("note");
  const needpedia = await modAidRules(kit.db);
  const used = await usedToday(kit.db, g.id);
  const where = (l: LogRow) =>
    l.post_number === "" ? null : (
      <a href={`/posts/${l.post_number}${l.comment_id === null ? "" : `#entry-${l.comment_id}`}`}>
        see it
      </a>
    );
  const body = (
    <div class="card aid-page">
      <RobotPicture size="small" />
      <h1>Mod aid for {g.name}</h1>
      <p>
        Your group's own AI assistant. It reads comments on your group's posts and replies to your
        group's comments, and works the way your instructions below say.{" "}
        <a href={`/groups/${g.id}`}>Back to the group</a>
      </p>
      {note === undefined ? null : <p class="notice">{note}</p>}

      <section id="settings">
        <h2>How it works for you</h2>
        <form method="post" action={`${base}/settings`}>
          <Check label="Mod aid on" name="on" checked={aid.on} />
          <Select
            label="Abusive comments, and anything your instructions say to keep out"
            name="abuse"
            choices={ABUSE_CHOICES}
            value={aid.abuse}
          />
          <Select
            label="Automatic replies (your instructions say what to answer and how)"
            name="replies"
            choices={REPLY_CHOICES}
            value={aid.replies}
          />
          <Select
            label="Updates on what it did and noticed"
            name="updates"
            choices={UPDATE_CHOICES}
            value={aid.updates}
          />
          <p>Guarding your space (these go the same way as abusive comments):</p>
          <Check
            label="Keep out web links from people who aren't in the group"
            name="links"
            checked={aid.links}
          />
          <Check
            label={`Keep out floods (more than ${FLOOD} comments in an hour from one person)`}
            name="floods"
            checked={aid.floods}
          />
          <Button label="Save" />
        </form>
        <p class="hint">
          Read today: {used} of {DAY_READINGS} comments. Needpedia pays for the AI.
        </p>
      </section>

      {waiting.length === 0 ? null : (
        <section id="waiting">
          <h2>Replies waiting for you</h2>
          {waiting.map((l) => (
            <div class="aid-log-item">
              <p>
                To {names.get(l.person_id ?? "") ?? "someone"} ({where(l)}):
              </p>
              <p class="aid-log-said">{l.said}</p>
              <form method="post" action={`${base}/log/${l.id}/send`}>
                <TextArea label="Reply" name="reply" value={l.reply} id={`reply-${l.id}`} />
                <Button label="Send as the group" />
              </form>
              <form method="post" action={`${base}/log/${l.id}/drop`}>
                <Button label="Drop" kind="plain" />
              </form>
            </div>
          ))}
        </section>
      )}

      <section id="instructions">
        <h2>Your instructions</h2>
        <p>
          Tell your mod aid how you like to do things and what you want help with: what to keep out,
          what to answer and how, what you want to hear about. Needpedia's own rules for mod aids
          come first; when yours disagree with them, Needpedia's win.
        </p>
        <p class="notice">
          Anyone can read these instructions and Needpedia's rules, so everyone can see how your
          group is moderated (<a href={`/groups/${g.id}/mod-aid/instructions`}>see what they see</a>
          ). Only the people who run the group can change them. Your settings, the log of what your
          mod aid did, waiting replies and blocked people stay just for you.
        </p>
        <details>
          <summary>Needpedia's rules for mod aids</summary>
          <p class="aid-rules-text">{needpedia}</p>
        </details>
        {rules.map((r) => (
          <div class="aid-log-item">
            <h3>{r.title}</h3>
            <p class="hint">{ruleDates(r)}</p>
            <p class="aid-rules-text">{r.body}</p>
            <details>
              <summary>Change</summary>
              <form method="post" action={`${base}/rules/${r.id}/edit`}>
                <Field label="Title" name="title" value={r.title} />
                <TextArea label="Instructions" name="body" value={r.body} big id={`rule-${r.id}`} />
                <Button label="Save" />
              </form>
            </details>
            <form method="post" action={`${base}/rules/${r.id}/delete`}>
              <Button label="Delete" kind="danger" />
            </form>
          </div>
        ))}
        {rules.length >= MAX_RULES ? (
          <p>That's the most instructions a mod aid takes: delete one to add another.</p>
        ) : (
          <form method="post" action={`${base}/rules`}>
            <Field label="Title" name="title" hint="Like: Questions about meetings" />
            <TextArea label="Instructions" name="body" big />
            <Button label="Add" />
          </form>
        )}
      </section>

      <section id="blocked">
        <h2>Blocked people</h2>
        <p>Their comments in your group's space are kept out, the same way as abusive ones.</p>
        <ul>
          {blocked.map((p) => (
            <li>
              {names.get(p)}{" "}
              <form class="inline" method="post" action={`${base}/unblock/${p}`}>
                <button class="as-link" type="submit">
                  Unblock
                </button>
              </form>
            </li>
          ))}
        </ul>
        <form method="post" action={`${base}/block`}>
          <Field label="Name of the person to block" name="name" />
          <Button label="Block" />
        </form>
      </section>

      <section id="log">
        <h2>What your mod aid did</h2>
        {log.length === 0 ? <p>Nothing yet.</p> : null}
        {log.map((l) => (
          <div class="aid-log-item">
            <p>
              <b>{KIND_WORDS[l.kind] ?? l.kind}</b>
              {l.kind === "reply" ? ` (${l.status})` : ""}, {when(l.at)}
              {l.person_id === null ? "" : `, ${names.get(l.person_id) ?? "someone"} wrote`}{" "}
              {where(l)}
            </p>
            {l.glean === "" ? null : (
              <div class="aid-glean">
                <p>
                  <b>What may be useful for you</b> (gleaned with Nonviolent Communication, the
                  abuse left behind; {where(l) ?? "the comment is gone"} if you have questions):
                </p>
                <p class="aid-log-said">{l.glean}</p>
              </div>
            )}
            {l.said === "" ? null : l.glean === "" ? (
              <p class="aid-log-said">{l.said}</p>
            ) : (
              <details>
                <summary>The whole comment, as written</summary>
                <p class="aid-log-said">{l.said}</p>
              </details>
            )}
            {l.reason === "" ? null : <p>Why: {l.reason}</p>}
            {l.kind === "reply" && l.reply !== "" ? <p>Reply: {l.reply}</p> : null}
            {l.kind === "hidden" && l.status === "" && l.comment_id !== null ? (
              <form method="post" action={`${base}/log/${l.id}/put-back`}>
                <Button label="Put it back" kind="plain" />
              </form>
            ) : null}
            {l.kind === "flagged" && l.status === "up" ? (
              <form method="post" action={`${base}/log/${l.id}/hide`}>
                <Button label="Hide it" kind="danger" />
              </form>
            ) : null}
            {l.person_id !== null && !blocked.includes(l.person_id) && l.kind !== "put-back" ? (
              <form method="post" action={`${base}/block`}>
                <Hidden name="person" value={l.person_id} />
                <button class="as-link" type="submit">
                  Block {names.get(l.person_id) ?? "this person"}
                </button>
              </form>
            ) : null}
          </div>
        ))}
      </section>
    </div>
  );
  return screen(c, kit, `Mod aid for ${g.name}`, body);
}

// Anyone can read a group's mod aid instructions and Needpedia's rules (LNP28, Tony: "I don't
// want mods doin shady stuff, this will keep them accountable. Only mods can edit it."). What
// it let through or kept out stays with the people who run the group.
async function instructionsPage(c: Context, kit: Kit, g: AidGroup) {
  const rules = await rulesOf(kit.db, g.id);
  const needpedia = await modAidRules(kit.db);
  const actor = await actorOf(kit.db, c);
  const admin = actor.level === "admin" || actor.level === "master_admin";
  const runs =
    actor.personId !== null && ((await runnersOf(kit.db, g)).includes(actor.personId) || admin);
  const body = (
    <div class="card aid-page">
      <RobotPicture size="small" />
      <h1>How {g.name}'s mod aid is told to work</h1>
      <p>
        Every group on Needpedia gets its own AI assistant, a mod aid, that reads comments on the
        group's posts and replies to the group's comments. It follows Needpedia's rules first, then
        the instructions the people who run the group wrote. Anyone can read them; only the people
        who run the group can change them. <a href={`/groups/${g.id}`}>Back to the group</a>
      </p>
      {runs ? (
        <p class="notice">
          <a href={`/groups/${g.id}/mod-aid#instructions`}>Change them on your mod aid page</a>
        </p>
      ) : null}
      <section id="group-instructions">
        <h2>{g.name}'s instructions</h2>
        {rules.length === 0 ? <p>This group hasn't written any instructions yet.</p> : null}
        {rules.map((r) => (
          <div class="aid-log-item">
            <h3>{r.title}</h3>
            <p class="hint">{ruleDates(r)}</p>
            <p class="aid-rules-text">{r.body}</p>
          </div>
        ))}
      </section>
      <section id="needpedia-rules">
        <h2>Needpedia's rules for mod aids</h2>
        <p>These come first: when a group's instructions disagree with them, Needpedia's win.</p>
        <p class="aid-rules-text">{needpedia}</p>
      </section>
    </div>
  );
  return screen(c, kit, `${g.name}'s mod aid instructions`, body);
}

// Puts a comment back in the group's space and notes it, so the mod aid leaves it alone.
async function putBack(kit: Kit, g: AidGroup, commentId: string): Promise<string | null> {
  const comment = await commentForAid(kit.db, commentId);
  if (comment === null || comment.aidGroup !== g.id) return null;
  await setCommentAid(kit.db, comment.id, "", null);
  await logIt(kit.db, g, { kind: "put-back", comment }, true);
  await kit.db.sql`
    update groups_aid_log set kind = 'hidden', status = 'put back'
    where group_id = ${g.id} and comment_id = ${comment.id} and kind = 'hidden'
  `;
  return comment.postNumber;
}

export function mountModAid(router: Hono, kit: Kit): void {
  kit.every(15000, async () => {
    await readNew(kit);
  });
  kit.every(10 * 60 * 1000, async () => {
    await letInStale(kit);
    await dailyUpdates(kit);
  });

  // The group, when this person runs it (a layer's goes to its group's).
  const runGroup = async (c: Context): Promise<AidGroup | null> => {
    const g = await topOf(kit.db, c.req.param("id") ?? "");
    if (g === null) return null;
    const actor = await actorOf(kit.db, c);
    if (actor.personId === null) return null;
    const runners = await runnersOf(kit.db, g);
    const admin = actor.level === "admin" || actor.level === "master_admin";
    return runners.includes(actor.personId) || admin ? g : null;
  };
  const back = (g: AidGroup, note: string, part: string) =>
    `/groups/${g.id}/mod-aid?note=${encodeURIComponent(note)}#${part}`;

  router.get("/:id/mod-aid", async (c) => {
    const g = await runGroup(c);
    if (g === null) return c.redirect(`/groups/${c.req.param("id")}`, 303);
    return aidPage(c, kit, g);
  });

  router.get("/:id/mod-aid/instructions", async (c) => {
    const g = await topOf(kit.db, c.req.param("id"));
    if (g === null) return c.notFound();
    return instructionsPage(c, kit, g);
  });

  router.post("/:id/mod-aid/settings", async (c) => {
    const g = await runGroup(c);
    if (g === null) return c.redirect(`/groups/${c.req.param("id")}`, 303);
    const form = await c.req.parseBody();
    const abuse = pick(text(form, "abuse"), ["hide", "hold", "tell", "glean"] as const, "hide");
    const replies = pick(text(form, "replies"), ["off", "draft", "send"] as const, "off");
    const updates = pick(text(form, "updates"), ["off", "each", "daily"] as const, "daily");
    await ensureRow(kit.db, g.id);
    await kit.db.sql`
      update groups_aids set turned_on = ${text(form, "on") === "yes"}, abuse = ${abuse},
        replies = ${replies}, updates = ${updates}, guard_links = ${text(form, "links") === "yes"},
        guard_floods = ${text(form, "floods") === "yes"}
      where group_id = ${g.id}
    `;
    return c.redirect(back(g, "Saved.", "settings"), 303);
  });

  router.post("/:id/mod-aid/rules", async (c) => {
    const g = await runGroup(c);
    if (g === null) return c.redirect(`/groups/${c.req.param("id")}`, 303);
    const form = await c.req.parseBody();
    const t = await kit.doorIn.takeIn(text(form, "title") || "Instructions", "site");
    const b = await kit.doorIn.takeIn(text(form, "body"), "site");
    if (!t.ok || !b.ok || b.text === "")
      return c.redirect(back(g, "Please write some instructions.", "instructions"), 303);
    if ((await rulesOf(kit.db, g.id)).length >= MAX_RULES)
      return c.redirect(back(g, "Delete one to add another.", "instructions"), 303);
    await kit.db.sql`
      insert into groups_aid_rules (id, group_id, title, body)
      values (${newId()}, ${g.id}, ${t.text.slice(0, 200)}, ${b.text.slice(0, RULE_LONGEST)})
    `;
    return c.redirect(back(g, "Added.", "instructions"), 303);
  });

  router.post("/:id/mod-aid/rules/:ruleId/edit", async (c) => {
    const g = await runGroup(c);
    if (g === null) return c.redirect(`/groups/${c.req.param("id")}`, 303);
    const form = await c.req.parseBody();
    const t = await kit.doorIn.takeIn(text(form, "title") || "Instructions", "site");
    const b = await kit.doorIn.takeIn(text(form, "body"), "site");
    if (!t.ok || !b.ok || b.text === "")
      return c.redirect(back(g, "Please write some instructions.", "instructions"), 303);
    const changed = await kit.db.sql`
      update groups_aid_rules
      set title = ${t.text.slice(0, 200)}, body = ${b.text.slice(0, RULE_LONGEST)}, edited_at = now()
      where id = ${c.req.param("ruleId")} and group_id = ${g.id}
    `;
    const said = changed.count === 0 ? "That instruction is gone." : "Changed.";
    return c.redirect(back(g, said, "instructions"), 303);
  });

  router.post("/:id/mod-aid/rules/:ruleId/delete", async (c) => {
    const g = await runGroup(c);
    if (g === null) return c.redirect(`/groups/${c.req.param("id")}`, 303);
    await kit.db.sql`
      delete from groups_aid_rules where id = ${c.req.param("ruleId")} and group_id = ${g.id}
    `;
    return c.redirect(back(g, "Deleted.", "instructions"), 303);
  });

  router.post("/:id/mod-aid/block", async (c) => {
    const g = await runGroup(c);
    if (g === null) return c.redirect(`/groups/${c.req.param("id")}`, 303);
    const form = await c.req.parseBody();
    let personId = text(form, "person");
    if (personId === "") personId = (await personNamed(kit.db, text(form, "name")))?.personId ?? "";
    if (personId === "" || (await nameOf(kit.db, personId)) === null)
      return c.redirect(back(g, "No one has that name.", "blocked"), 303);
    if ((await runnersOf(kit.db, g)).includes(personId))
      return c.redirect(back(g, "People who run the group can't be blocked.", "blocked"), 303);
    await kit.db.sql`
      insert into groups_aid_blocks (group_id, person_id) values (${g.id}, ${personId})
      on conflict do nothing
    `;
    return c.redirect(back(g, "Blocked.", "blocked"), 303);
  });

  router.post("/:id/mod-aid/unblock/:personId", async (c) => {
    const g = await runGroup(c);
    if (g === null) return c.redirect(`/groups/${c.req.param("id")}`, 303);
    await kit.db.sql`
      delete from groups_aid_blocks where group_id = ${g.id} and person_id = ${c.req.param("personId")}
    `;
    return c.redirect(back(g, "Unblocked.", "blocked"), 303);
  });

  const logRow = async (g: AidGroup, id: string): Promise<LogRow | null> => {
    if (!isId(id)) return null;
    const rows = await kit.db.sql<LogRow[]>`
      select id, at, kind, comment_id, post_number, person_id, said, reason, reply, status, glean
      from groups_aid_log where id = ${id} and group_id = ${g.id}
    `;
    return rows[0] ?? null;
  };

  router.post("/:id/mod-aid/log/:logId/send", async (c) => {
    const g = await runGroup(c);
    if (g === null) return c.redirect(`/groups/${c.req.param("id")}`, 303);
    const l = await logRow(g, c.req.param("logId"));
    if (l === null || l.kind !== "reply" || l.status !== "waiting" || l.comment_id === null)
      return c.redirect(back(g, "That reply is gone.", "log"), 303);
    const form = await c.req.parseBody();
    const checked = await kit.doorIn.takeIn(text(form, "reply") || l.reply, "site");
    if (!checked.ok)
      return c.redirect(back(g, "Something in that reply is not allowed.", "waiting"), 303);
    const number = await addAidReply(kit.db, l.comment_id, g.id, g.ownerId, checked.text);
    if (number === null) return c.redirect(back(g, "That comment is gone.", "waiting"), 303);
    await kit.db.sql`
      update groups_aid_log set status = 'sent', reply = ${checked.text}, told = true
      where id = ${l.id}
    `;
    return c.redirect(`/posts/${number}#comments`, 303);
  });

  router.post("/:id/mod-aid/log/:logId/drop", async (c) => {
    const g = await runGroup(c);
    if (g === null) return c.redirect(`/groups/${c.req.param("id")}`, 303);
    await kit.db.sql`
      update groups_aid_log set status = 'dropped', told = true
      where id = ${c.req.param("logId")} and group_id = ${g.id} and kind = 'reply'
    `;
    return c.redirect(back(g, "Dropped.", "log"), 303);
  });

  router.post("/:id/mod-aid/log/:logId/hide", async (c) => {
    const g = await runGroup(c);
    if (g === null) return c.redirect(`/groups/${c.req.param("id")}`, 303);
    const l = await logRow(g, c.req.param("logId"));
    if (l === null || l.comment_id === null) return c.redirect(back(g, "It's gone.", "log"), 303);
    await setCommentAid(kit.db, l.comment_id, "hidden", g.id);
    await kit.db.sql`
      update groups_aid_log set kind = 'hidden', status = '', told = true where id = ${l.id}
    `;
    return c.redirect(back(g, "Hidden.", "log"), 303);
  });

  router.post("/:id/mod-aid/log/:logId/put-back", async (c) => {
    const g = await runGroup(c);
    if (g === null) return c.redirect(`/groups/${c.req.param("id")}`, 303);
    const l = await logRow(g, c.req.param("logId"));
    if (l === null || l.comment_id === null) return c.redirect(back(g, "It's gone.", "log"), 303);
    await putBack(kit, g, l.comment_id);
    return c.redirect(back(g, "Put back.", "log"), 303);
  });

  // Put it back, pressed under the comment on its post.
  router.post("/comments/:commentId/put-back", async (c) => {
    const comment = await commentForAid(kit.db, c.req.param("commentId"));
    if (comment === null || comment.aidGroup === null) return c.redirect("/posts", 303);
    const g = await groupOf(kit.db, comment.aidGroup);
    const actor = await actorOf(kit.db, c);
    const admin = actor.level === "admin" || actor.level === "master_admin";
    if (g !== null && actor.personId !== null) {
      if ((await runnersOf(kit.db, g)).includes(actor.personId) || admin)
        await putBack(kit, g, comment.id);
    }
    return c.redirect(`/posts/${comment.postNumber}#entry-${comment.id}`, 303);
  });
}
