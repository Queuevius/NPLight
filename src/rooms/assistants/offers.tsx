// Room 12: AI assistants. The old site's AI helper, kept here instead of on an outside site:
// the small helper in the butler button's drop-down, the full AI helper page with past chats
// (See All), AI credits for each person and visitor, the instructions each helper is given,
// and the master admin's Conversations pages. A copy can still name an outside helper in its
// settings; then these pages show that one in a frame, as before.
import type { Context } from "hono";
import type { Child } from "hono/jsx";
import type { Kit, Room } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { visitorId, whoIs } from "../../core/auth/offers.ts";
import { isId, newId } from "../../core/ids/offers.ts";
import { textOf } from "../../core/post-text/offers.ts";
import { actorOf, allowed } from "../../core/permissions/offers.ts";
import { BlockedWord, Button, Field, Hidden, STAMP, TextArea } from "../../theme/offers.tsx";
import { helperAddress, helperToken, nameOf, screen } from "../accounts/offers.tsx";
import { openPost } from "../posts/offers.tsx";
import { groupBrief } from "../groups/offers.tsx";
import {
  makeTour,
  tourContext,
  tourFromAnswer,
  tourHow,
  tourStepFor,
} from "../onboarding/offers.tsx";

// How a tour the helper made shows in its answer: a Start button in place of this mark.
const START_MARK = /\[\[start-tour:([0-9a-z]{26})\]\]/;

// Credits each new holder starts with, as the old site gave (its USER and GUEST counts).
export const PERSON_CREDITS = 4000;
export const VISITOR_CREDITS = 2000;

// The old site's helpers: Florence for signed-in people, Lotte greets visitors. Adele answers
// the VC email inbox elsewhere; her instructions are kept here too.
export const HELPERS = ["Florence", "Lotte", "Adele"] as const;
type Helper = (typeof HELPERS)[number];
const FOR_PEOPLE: { helper: Helper; name: string } = {
  helper: "Florence",
  name: "Needpedia Assistant",
};
const FOR_VISITORS: { helper: Helper; name: string } = {
  helper: "Lotte",
  name: "Needpedia Greeter",
};
export const ASSISTANT_NAMES = ["VC Email Assistant", "Needpedia Greeter", "Needpedia Assistant"];

const FALLBACK =
  "You are Needpedia's AI helper. Needpedia is a free, open-source wiki where people map " +
  "problems and the ideas that could solve them, and organize to act. Answer briefly and kindly.";

// How much of a chat the AI is shown, and how much of a post.
const KEEP_MESSAGES = 30;
const POST_WORDS = 6000;
const MAX_ASK = 4000;
const PER_PAGE = 25;
// The long dash the old admin pages showed for an empty cell.
const NONE = String.fromCharCode(8212);

// Who owns a chat: a signed-in person or a visitor.
type Holder = { personId: string | null; visitorId: string | null; key: string };

function holderOf(c: Context): Holder {
  const who = whoIs(c);
  if (who !== null) return { personId: who.personId, visitorId: null, key: `p${who.personId}` };
  const v = visitorId(c);
  return { personId: null, visitorId: v, key: `v${v}` };
}

type ThreadRow = {
  id: string;
  person_id: string | null;
  visitor_id: string | null;
  old_guest: string | null;
  assistant: string;
  title: string;
  last_message: string;
  created_at: Date;
  updated_at: Date;
};

type MessageRow = { id: string; role: string; body: string; ip: string; at: Date };

async function threadsOf(db: Database, h: Holder): Promise<ThreadRow[]> {
  return h.personId !== null
    ? db.sql<ThreadRow[]>`
        select * from assistants_threads where person_id = ${h.personId} order by updated_at desc limit 200`
    : db.sql<ThreadRow[]>`
        select * from assistants_threads where visitor_id = ${h.visitorId} order by updated_at desc limit 200`;
}

async function ownThread(db: Database, h: Holder, id: string): Promise<ThreadRow | null> {
  if (!isId(id)) return null;
  const rows = await db.sql<ThreadRow[]>`select * from assistants_threads where id = ${id}`;
  const t = rows[0];
  if (t === undefined) return null;
  const mine = h.personId !== null ? t.person_id === h.personId : t.visitor_id === h.visitorId;
  return mine ? t : null;
}

async function messagesOf(db: Database, threadId: string): Promise<MessageRow[]> {
  return db.sql<MessageRow[]>`
    select id, role, body, ip, at from assistants_messages where thread_id = ${threadId} order by at, n`;
}

// Credits left for a holder; a holder seen for the first time gets the starting amount.
export async function creditsOf(db: Database, h: Holder): Promise<number> {
  const start = h.personId !== null ? PERSON_CREDITS : VISITOR_CREDITS;
  await db.sql`
    insert into assistants_credits (holder, credits) values (${h.key}, ${start})
    on conflict (holder) do nothing`;
  const rows = await db.sql<{ credits: number }[]>`
    select credits from assistants_credits where holder = ${h.key}`;
  return rows[0]?.credits ?? 0;
}

// Credits left for a signed-in person, for admin pages; null when they never had any.
export async function personCredits(db: Database, personId: string): Promise<number | null> {
  const rows = await db.sql<{ credits: number }[]>`
    select credits from assistants_credits where holder = ${`p${personId}`}`;
  return rows[0]?.credits ?? null;
}

// The guests (visitors) the old master_admin/guests dashboard listed: each visitor's ID, the
// internet address of their last message, and the AI credits they have left. A guest is a
// visitor seen in a chat, named by the ID kept in their browser or the old site's guest token.
export type Guest = { id: string; ip: string; credits: number | null };

export async function guests(db: Database): Promise<Guest[]> {
  const rows = await db.sql<{ guest: string; ip: string | null; credits: number | null }[]>`
    select coalesce(t.visitor_id, t.old_guest) as guest,
      (select m.ip from assistants_messages m where m.thread_id = t.id
        order by m.at desc, m.n desc limit 1) as ip,
      (select c.credits from assistants_credits c
        where c.holder = 'v' || coalesce(t.visitor_id, t.old_guest)) as credits
    from assistants_threads t
    where t.person_id is null and coalesce(t.visitor_id, t.old_guest) is not null
    group by guest, ip, credits
    order by guest`;
  return rows.map((r) => ({ id: r.guest, ip: r.ip ?? "", credits: r.credits }));
}

// One of the AI helper's documents, as the old site's user_assistant_documents kept: a title,
// a description, a change log, the file (its name and address), the file's type and the person
// who added it. The old master admin show page listed these fields.
export type AssistantDocument = {
  id: string;
  title: string;
  description: string;
  changeLog: string;
  fileName: string;
  fileUrl: string;
  fileType: string;
  personId: string | null;
  createdAt: Date;
  updatedAt: Date;
};

type DocumentRow = {
  id: string;
  title: string;
  description: string;
  change_log: string;
  file_name: string;
  file_url: string;
  file_type: string;
  person_id: string | null;
  created_at: Date;
  updated_at: Date;
};

function documentOf(r: DocumentRow): AssistantDocument {
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    changeLog: r.change_log,
    fileName: r.file_name,
    fileUrl: r.file_url,
    fileType: r.file_type,
    personId: r.person_id,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

// One document by its ID here, or null when there is none.
export async function documentById(db: Database, id: string): Promise<AssistantDocument | null> {
  if (!isId(id)) return null;
  const rows = await db.sql<DocumentRow[]>`select * from assistants_documents where id = ${id}`;
  const r = rows[0];
  return r === undefined ? null : documentOf(r);
}

// Removes one document. True when a row went.
export async function dropDocument(db: Database, id: string): Promise<boolean> {
  if (!isId(id)) return false;
  const rows = await db.sql<{ id: string }[]>`
    delete from assistants_documents where id = ${id} returning id`;
  return rows.length > 0;
}

// The active instructions for a helper, or a short stand-in when there are none yet.
export async function instructionsFor(db: Database, helper: string): Promise<string> {
  const rows = await db.sql<{ body: string }[]>`
    select body from assistants_prompts where helper = ${helper} and active order by version desc limit 1`;
  return rows[0]?.body ?? FALLBACK;
}

function text(form: Record<string, unknown>, key: string): string {
  const v = form[key];
  return typeof v === "string" ? v : "";
}

function short(s: string, n: number): string {
  const one = s.replace(/\s+/g, " ").trim();
  return one.length > n ? `${one.slice(0, n - 3)}...` : one;
}

function when(d: Date): string {
  return d.toLocaleString("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "UTC",
  });
}

// A time as the old admin show pages wrote it: December 2, 2026 10:01 AM.
function docTime(d: Date): string {
  const month = d.toLocaleString("en-US", { month: "long", timeZone: "UTC" });
  const h = d.getUTCHours();
  const minutes = String(d.getUTCMinutes()).padStart(2, "0");
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${month} ${d.getUTCDate()}, ${d.getUTCFullYear()} ${hour}:${minutes} ${h < 12 ? "AM" : "PM"}`;
}

// The address a chat page goes back to, keeping where it was opened from.
type Where = { inBar: boolean; post: string; group: string };

function whereOf(get: (k: string) => string | undefined): Where {
  const post = get("post") ?? "";
  return {
    inBar: get("sidebar") === "false",
    post: /^[0-9a-z]{1,30}$/.test(post) ? post : "",
    group: /^[0-9a-z]{26}$/.test(get("group") ?? "") ? (get("group") ?? "") : "",
  };
}

function chatAddress(w: Where, threadId: string | null, extra = ""): string {
  const q = new URLSearchParams();
  if (w.inBar) q.set("sidebar", "false");
  if (w.post !== "") q.set("post", w.post);
  if (w.group !== "") q.set("group", w.group);
  if (threadId !== null) q.set("thread", threadId);
  const s = q.toString();
  const base = w.inBar ? "/assistants/chat" : "/assistants";
  return `${base}${s === "" ? "" : `?${s}`}${extra === "" ? "" : `${s === "" ? "?" : "&"}${extra}`}#end`;
}

// One chat: its messages, then the box to write in.
function Chat(props: {
  thread: ThreadRow | null;
  messages: MessageRow[];
  where: Where;
  helper: string;
  credits: number;
  note: string;
  blocked: string | undefined;
}) {
  const said = (body: string) => {
    const m = START_MARK.exec(body);
    if (m === null) return body;
    return (
      <>
        {body.replace(START_MARK, "").trim()}
        <form method="post" action={`/onboarding/tours/${m[1] ?? ""}/start`} target="_top">
          <button class="button button-main" type="submit">
            Start tour
          </button>
        </form>
      </>
    );
  };
  return (
    <div class="chat">
      <div class="chat-log">
        {props.messages.length === 0 ? (
          <p class="chat-message chat-assistant">
            Hi! I'm {props.helper}, Needpedia's AI helper. Ask me anything about Needpedia, or about
            a problem you'd like to work on.
          </p>
        ) : (
          props.messages.map((m) => (
            <p class={m.role === "user" ? "chat-message chat-user" : "chat-message chat-assistant"}>
              {m.role === "user" ? m.body : said(m.body)}
            </p>
          ))
        )}
        <span id="end"></span>
      </div>
      {props.blocked === undefined ? null : <BlockedWord word={props.blocked} feedback="/survey" />}
      {props.note === "" ? null : <p class="chat-note">{props.note}</p>}
      {props.credits <= 0 ? (
        <p class="chat-note">You have run out of AI credits.</p>
      ) : (
        <form class="chat-form" method="post" action="/assistants/send">
          <Hidden name="thread" value={props.thread?.id ?? ""} />
          <Hidden name="sidebar" value={props.where.inBar ? "false" : ""} />
          <Hidden name="post" value={props.where.post} />
          <Hidden name="group" value={props.where.group} />
          <TextArea label="Message" name="body" quiet />
          <Button label="Send" />
        </form>
      )}
    </div>
  );
}

// The list of a holder's chats beside the full page's chat.
function ThreadList(props: { threads: ThreadRow[]; current: string | null; where: Where }) {
  return (
    <aside class="chat-list">
      <a class="button button-main" href="/assistants?new=yes">
        New Chat
      </a>
      <ul>
        {props.threads.map((t) => (
          <li class={t.id === props.current ? "chat-list-item current" : "chat-list-item"}>
            <a href={chatAddress(props.where, t.id)}>
              {short(t.title || t.last_message || "New chat", 80)}
            </a>
            <div class="meta">{short(t.last_message, 160)}</div>
            <div class="meta">{when(t.updated_at)}</div>
            <form method="post" action={`/assistants/threads/${t.id}/delete`}>
              <button class="text-link small" type="submit">
                Delete
              </button>
            </form>
          </li>
        ))}
      </ul>
    </aside>
  );
}

// A page with the site's look and nothing else, for the drop-down's frame.
function framed(c: Context, title: string, body: Child) {
  return c.html(
    `<!doctype html>${(
      <html lang="en" data-mode="light" data-view="plain">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <title>{title} - Needpedia</title>
          <link rel="stylesheet" href={`/theme/theme.css?v=${STAMP}`} />
          <link rel="stylesheet" href={`/theme/fonts.css?v=${STAMP}`} />
          <link rel="stylesheet" href={`/theme/look-light.css?v=${STAMP}`} />
        </head>
        <body class="chat-frame-page">{body}</body>
      </html>
    )}`,
  );
}

async function chatParts(c: Context, kit: Kit, where: Where) {
  const h = holderOf(c);
  const fresh = c.req.query("new") === "yes";
  const asked = c.req.query("thread") ?? "";
  const threads = await threadsOf(kit.db, h);
  let thread: ThreadRow | null = null;
  if (!fresh)
    thread = (await ownThread(kit.db, h, asked)) ?? (asked === "" ? (threads[0] ?? null) : null);
  const messages = thread === null ? [] : await messagesOf(kit.db, thread.id);
  const helper = h.personId !== null ? FOR_PEOPLE.helper : FOR_VISITORS.helper;
  const chat = (
    <Chat
      thread={thread}
      messages={messages}
      where={where}
      helper={helper}
      credits={await creditsOf(kit.db, h)}
      note={kit.ai === null ? "The AI helper is switched off on this copy." : ""}
      blocked={c.req.query("blocked")}
    />
  );
  return { h, threads, thread, chat };
}

// What the AI is told about the post the person is looking at, if they may see it.
async function postContext(kit: Kit, c: Context, number: string): Promise<string> {
  if (number === "") return "";
  const actor = await actorOf(kit.db, c);
  const post = await openPost(kit.db, actor, number, true);
  if (post === null) return "";
  const words = textOf(post.body).slice(0, POST_WORDS);
  return (
    `\n\nThe person is looking at the Needpedia post titled "${post.title}" ` +
    `(address /posts/${post.number}). Its text:\n${words}`
  );
}

export const room: Room = {
  key: "assistants",
  mount(router, kit) {
    // A tour step: the helper says its words in the person's newest chat (a new one if none),
    // so the tour carries on in the same chat window as always.
    kit.events.on("onboarding.tour-step", async (event) => {
      const personId = event.actor.personId;
      if (personId === null) return;
      const d = event.data;
      const said = `Step ${String(d["n"])} of ${String(d["total"])}: ${String(d["words"] ?? "")}`;
      const h: Holder = { personId, visitorId: null, key: `p${personId}` };
      let thread = (await threadsOf(kit.db, h))[0];
      if (thread === undefined) {
        const id = newId();
        const title = short(String(d["title"] ?? "Tour"), 80);
        await kit.db.sql`
          insert into assistants_threads (id, person_id, visitor_id, assistant, title)
          values (${id}, ${personId}, ${null}, ${FOR_PEOPLE.name}, ${title})`;
        thread = (await threadsOf(kit.db, h))[0];
        if (thread === undefined) return;
      }
      await kit.db.sql`
        insert into assistants_messages (id, thread_id, role, body)
        values (${newId()}, ${thread.id}, 'assistant', ${said})`;
      await kit.db.sql`
        update assistants_threads set last_message = ${short(said, 250)}, updated_at = now()
        where id = ${thread.id}`;
    });

    // Delete account: this room's share of what the person made goes.
    kit.events.on("accounts.deleted", async (event) => {
      const p = event.data["person"];
      if (typeof p !== "string") return;
      await kit.db.sql`
        delete from assistants_messages
        where thread_id in (select id from assistants_threads where person_id = ${p})
      `;
      await kit.db.sql`delete from assistants_threads where person_id = ${p}`;
      await kit.db.sql`delete from assistants_credits where holder = ${`p${p}`}`;
    });

    const outside = (signedIn: boolean) =>
      (signedIn ? kit.chatbot.member : kit.chatbot.guest) !== "";

    // The full AI helper page (See All): past chats beside the open chat.
    router.get("/", async (c) => {
      const who = whoIs(c);
      if (outside(who !== null)) {
        const frame = helperAddress(
          kit,
          helperToken(c, who?.personId ?? null),
          who !== null,
          false,
        );
        const body = (
          <div class="chatbot">
            <iframe class="chatbot-frame" src={frame} title="AI helper"></iframe>
          </div>
        );
        return screen(c, kit, "AI helper", body, { bare: true });
      }
      const where = whereOf((k) => (k === "group" ? c.req.query(k) : undefined));
      const { threads, thread, chat } = await chatParts(c, kit, where);
      const body = (
        <div class="chatbot chat-page">
          <ThreadList threads={threads} current={thread?.id ?? null} where={where} />
          {chat}
        </div>
      );
      return screen(c, kit, "AI helper", body, { bare: true });
    });

    // The small helper inside the butler button's drop-down.
    router.get("/chat", async (c) => {
      const where = whereOf((k) => c.req.query(k));
      const { thread, chat } = await chatParts(c, kit, where);
      const body = (
        <>
          {thread === null ? null : (
            <p class="chat-new">
              <a class="text-main small" href={chatAddress(where, null, "new=yes")}>
                New Chat
              </a>
            </p>
          )}
          {chat}
        </>
      );
      return framed(c, "AI helper", body);
    });

    // A message from the person: saved, answered by the AI, the answer saved, credits taken.
    router.post("/send", async (c) => {
      const form = await c.req.parseBody();
      const where = whereOf((k) => text(form, k));
      const h = holderOf(c);
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "assistants.chat")) return c.redirect(chatAddress(where, null), 303);
      let thread = await ownThread(kit.db, h, text(form, "thread"));
      const back = (extra = "") => c.redirect(chatAddress(where, thread?.id ?? null, extra), 303);
      const checked = await kit.doorIn.takeIn(text(form, "body").slice(0, MAX_ASK), "site");
      if (!checked.ok)
        return back(
          checked.why === "banned-word" ? `blocked=${encodeURIComponent(checked.word ?? "")}` : "",
        );
      if (kit.ai === null || (await creditsOf(kit.db, h)) <= 0) return back();
      const kind = h.personId !== null ? FOR_PEOPLE : FOR_VISITORS;
      if (thread === null) {
        const id = newId();
        await kit.db.sql`
          insert into assistants_threads (id, person_id, visitor_id, assistant, title)
          values (${id}, ${h.personId}, ${h.visitorId}, ${kind.name}, ${short(checked.text, 80)})`;
        thread = await ownThread(kit.db, h, id);
        if (thread === null) return back();
      }
      const ip = c.req.header("cf-connecting-ip") ?? "";
      await kit.db.sql`
        insert into assistants_messages (id, thread_id, role, body, ip)
        values (${newId()}, ${thread.id}, 'user', ${checked.text}, ${ip})`;
      const past = (await messagesOf(kit.db, thread.id)).slice(-KEEP_MESSAGES);
      const onTour = h.personId === null ? null : await tourStepFor(kit.db, h.personId);
      const system =
        (await instructionsFor(kit.db, kind.helper)) +
        (await postContext(kit, c, where.post)) +
        (where.group === "" ? "" : await groupBrief(kit.db, actor, where.group)) +
        (h.personId === null ? "" : tourHow() + tourContext(onTour));
      let answer = "";
      let written = 0;
      try {
        const r = await kit.ai.reply({
          system,
          messages: past.map((m) => ({
            role: m.role === "user" ? "user" : "assistant",
            text: m.body,
          })),
        });
        answer = r.text.trim();
        written = r.written;
      } catch {
        answer = "";
      }
      if (answer === "") {
        await kit.db.sql`update assistants_threads set updated_at = now() where id = ${thread.id}`;
        return back(
          `note=${encodeURIComponent("The AI helper did not answer. Please try again.")}`,
        );
      }
      // A tour in the answer is saved for this person, and shows as a Start tour button.
      const made = h.personId === null ? null : tourFromAnswer(answer);
      if (made !== null && h.personId !== null) {
        const tourId = await makeTour(kit.db, {
          title: made.title,
          steps: made.steps,
          listed: false,
          personId: h.personId,
          madeBy: "ai",
        });
        answer = `${made.rest || `Your tour "${made.title}" is ready.`}\n[[start-tour:${tourId}]]`;
      }
      await kit.db.sql`
        insert into assistants_messages (id, thread_id, role, body)
        values (${newId()}, ${thread.id}, 'assistant', ${answer})`;
      await kit.db.sql`
        update assistants_threads set last_message = ${short(answer, 250)}, updated_at = now()
        where id = ${thread.id}`;
      await kit.db.sql`
        update assistants_credits set credits = credits - ${written}, updated_at = now() where holder = ${h.key}`;
      return back();
    });

    // Deletes one of the person's own chats.
    router.post("/threads/:id/delete", async (c) => {
      const t = await ownThread(kit.db, holderOf(c), c.req.param("id"));
      if (t !== null) await kit.db.sql`delete from assistants_threads where id = ${t.id}`;
      return c.redirect("/assistants", 303);
    });

    // Master admin: every conversation, newest first, 25 at a time, as the old Conversations page.
    router.get("/admin", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "assistants.read-all-chats")) return c.notFound();
      const q = (k: string) => (c.req.query(k) ?? "").trim().slice(0, 200);
      const search = q("search");
      const assistant = q("assistant_name");
      const from = /^\d{4}-\d{2}-\d{2}$/.test(q("date_from")) ? q("date_from") : "";
      const to = /^\d{4}-\d{2}-\d{2}$/.test(q("date_to")) ? q("date_to") : "";
      const page = Math.max(1, Math.min(100000, Number(q("page")) || 1));
      const like = `%${search.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
      const rows = await kit.db.sql<
        (ThreadRow & { count: number; last_ip: string | null; name: string | null })[]
      >`
        select t.*, p.name,
          (select count(*)::int from assistants_messages m where m.thread_id = t.id) as count,
          (select m.ip from assistants_messages m where m.thread_id = t.id order by m.at desc, m.n desc limit 1) as last_ip
        from assistants_threads t left join accounts_people p on p.person_id = t.person_id
        where (${search} = '' or t.title ilike ${like} or t.last_message ilike ${like}
            or p.name ilike ${like} or coalesce(t.old_guest, t.visitor_id, '') ilike ${like})
          and (${assistant} = '' or t.assistant = ${assistant})
          and (${from} = '' or t.created_at >= ${from || "2000-01-01"}::date)
          and (${to} = '' or t.created_at < ${to || "2000-01-01"}::date + 1)
        order by t.created_at desc, t.id limit ${PER_PAGE + 1} offset ${(page - 1) * PER_PAGE}`;
      const more = rows.length > PER_PAGE;
      const link = (n: number) => {
        const p = new URLSearchParams({
          search,
          assistant_name: assistant,
          date_from: from,
          date_to: to,
        });
        p.set("page", String(n));
        return `/assistants/admin?${p.toString()}`;
      };
      const body = (
        <>
          <p>
            <a href="/admin">Admin Area</a>
          </p>
          <h1>Conversations</h1>
          <form class="row" method="get" action="/assistants/admin">
            <input
              name="search"
              value={search}
              placeholder="Search title, messages..."
              aria-label="Search"
            />
            <select name="assistant_name" aria-label="Assistant">
              <option value="">All Assistants</option>
              {ASSISTANT_NAMES.map((n) => (
                <option value={n} selected={n === assistant}>
                  {n}
                </option>
              ))}
            </select>
            <input type="date" name="date_from" value={from} title="From date" />
            <input type="date" name="date_to" value={to} title="To date" />
            <Button label="Filter" kind="plain" />
            <a class="button button-plain" href="/assistants/admin">
              Clear
            </a>
          </form>
          <div class="chat-table">
            <table class="old-table">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>User</th>
                  <th>Guest</th>
                  <th>Assistant</th>
                  <th>Messages</th>
                  <th>IP (last msg)</th>
                  <th>Created</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, PER_PAGE).map((t) => (
                  <tr>
                    <td>{short(t.title, 40)}</td>
                    <td>{t.name ?? NONE}</td>
                    <td>
                      {t.person_id === null ? short(t.old_guest ?? t.visitor_id ?? "", 14) : NONE}
                    </td>
                    <td>{t.assistant || NONE}</td>
                    <td>{t.count}</td>
                    <td>{t.last_ip || NONE}</td>
                    <td>{when(t.created_at)}</td>
                    <td>
                      <a class="button button-plain" href={`/assistants/admin/${t.id}`}>
                        View
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p class="row">
            {page > 1 ? <a href={link(page - 1)}>Previous</a> : null}
            {more ? <a href={link(page + 1)}>Next</a> : null}
          </p>
        </>
      );
      return screen(c, kit, "Conversations", body);
    });

    router.get("/admin/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "assistants.read-all-chats")) return c.notFound();
      const id = c.req.param("id");
      if (!isId(id)) return c.notFound();
      const t = (
        await kit.db.sql<ThreadRow[]>`select * from assistants_threads where id = ${id}`
      )[0];
      if (t === undefined) return c.notFound();
      const messages = await messagesOf(kit.db, t.id);
      const name = t.person_id === null ? null : await nameOf(kit.db, t.person_id);
      const credits = t.person_id === null ? null : await personCredits(kit.db, t.person_id);
      const body = (
        <>
          <p>
            <a href="/assistants/admin">Back to Threads</a>
            {name === null ? null : (
              <>
                {" "}
                <a href={`/posts/by/${encodeURIComponent(name)}`}>View User</a>
              </>
            )}
          </p>
          <h1>Chat Thread: {t.title || t.id}</h1>
          <dl class="chat-meta">
            <dt>Thread ID</dt>
            <dd>{t.id}</dd>
            <dt>User</dt>
            <dd>{name ?? NONE}</dd>
            <dt>Guest</dt>
            <dd>{t.person_id === null ? (t.old_guest ?? t.visitor_id ?? NONE) : NONE}</dd>
            <dt>Created</dt>
            <dd>{when(t.created_at)}</dd>
            <dt>Assistant</dt>
            <dd>{t.assistant || NONE}</dd>
            <dt>Total Messages</dt>
            <dd>{messages.length}</dd>
            {credits === null ? null : (
              <>
                <dt>Remaining Tokens</dt>
                <dd>{credits}</dd>
              </>
            )}
          </dl>
          <h2>Messages</h2>
          {messages.length === 0 ? (
            <p class="meta">No messages in this thread.</p>
          ) : (
            messages.map((m) => (
              <div
                class={m.role === "user" ? "chat-message chat-user" : "chat-message chat-assistant"}
              >
                <div class="meta">
                  {m.role === "user" ? "User" : m.role === "assistant" ? "Assistant" : m.role}{" "}
                  {when(m.at)}
                  {m.ip === "" ? "" : ` | ${m.ip}`}
                </div>
                <p>{m.body}</p>
              </div>
            ))
          )}
        </>
      );
      return screen(c, kit, `Chat Thread ${t.title}`, body);
    });

    // Master admin: each helper's instructions. Saving makes a new version and switches to it;
    // any older version can be switched back on.
    type PromptRow = {
      id: string;
      helper: string;
      version: number;
      body: string;
      active: boolean;
      at: Date;
    };

    router.get("/prompts", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "assistants.instructions")) return c.notFound();
      const rows = await kit.db.sql<PromptRow[]>`
        select * from assistants_prompts order by helper, version desc`;
      const body = (
        <>
          <p>
            <a href="/admin">Admin Area</a>
          </p>
          <h1>AI Prompts</h1>
          <p class="row">
            {HELPERS.map((k) => (
              <a class="button button-plain" href={`/assistants/prompts/new?helper=${k}`}>
                New {k} version
              </a>
            ))}
          </p>
          <table class="old-table">
            <thead>
              <tr>
                <th>AI type</th>
                <th>Version</th>
                <th>Active</th>
                <th>Length</th>
                <th>Created</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr>
                  <td>{p.helper}</td>
                  <td>{p.version}</td>
                  <td>{p.active ? "Yes" : "No"}</td>
                  <td>{p.body.length}</td>
                  <td>{when(p.at)}</td>
                  <td class="row">
                    <a href={`/assistants/prompts/${p.id}`}>Show</a>
                    {p.active ? null : (
                      <form method="post" action={`/assistants/prompts/${p.id}/activate`}>
                        <button class="text-link" type="submit">
                          Activate
                        </button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      );
      return screen(c, kit, "AI Prompts", body);
    });

    router.get("/prompts/new", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "assistants.instructions")) return c.notFound();
      const helper = (HELPERS as readonly string[]).includes(c.req.query("helper") ?? "")
        ? (c.req.query("helper") ?? "")
        : "Florence";
      const now = await instructionsFor(kit.db, helper);
      const body = (
        <>
          <p>
            <a href="/assistants/prompts">AI Prompts</a>
          </p>
          <h1>New {helper} version</h1>
          <form method="post" action="/assistants/prompts">
            <Hidden name="helper" value={helper} />
            <TextArea label="Description" name="body" big value={now === FALLBACK ? "" : now} />
            <Button label="Save" />
          </form>
        </>
      );
      return screen(c, kit, `New ${helper} version`, body);
    });

    router.post("/prompts", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "assistants.instructions")) return c.notFound();
      const form = await c.req.parseBody();
      const helper = text(form, "helper");
      if (!(HELPERS as readonly string[]).includes(helper))
        return c.redirect("/assistants/prompts", 303);
      const checked = await kit.doorIn.takeIn(text(form, "body"), "site");
      if (!checked.ok) return c.redirect(`/assistants/prompts/new?helper=${helper}`, 303);
      await kit.db.sql.begin(async (tx) => {
        const top = await tx<{ v: number | null }[]>`
          select max(version) as v from assistants_prompts where helper = ${helper}`;
        await tx`update assistants_prompts set active = false where helper = ${helper}`;
        await tx`
          insert into assistants_prompts (id, helper, version, body, active)
          values (${newId()}, ${helper}, ${(top[0]?.v ?? 0) + 1}, ${checked.text}, true)`;
      });
      await kit.events.emit(
        "assistants.instructions",
        { personId: actor.personId, throughAssistant: false },
        null,
        {
          helper,
        },
      );
      return c.redirect("/assistants/prompts", 303);
    });

    router.get("/prompts/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "assistants.instructions")) return c.notFound();
      const id = c.req.param("id");
      if (!isId(id)) return c.notFound();
      const p = (
        await kit.db.sql<PromptRow[]>`select * from assistants_prompts where id = ${id}`
      )[0];
      if (p === undefined) return c.notFound();
      const body = (
        <>
          <p>
            <a href="/assistants/prompts">AI Prompts</a>
          </p>
          <h1>
            {p.helper} v{p.version}
            {p.active ? " (active)" : ""}
          </h1>
          <p class="chat-prompt">{p.body}</p>
        </>
      );
      return screen(c, kit, `${p.helper} v${p.version}`, body);
    });

    router.post("/prompts/:id/activate", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "assistants.instructions")) return c.notFound();
      const id = c.req.param("id");
      if (!isId(id)) return c.notFound();
      const p = (
        await kit.db.sql<PromptRow[]>`select * from assistants_prompts where id = ${id}`
      )[0];
      if (p === undefined) return c.notFound();
      await kit.db.sql.begin(async (tx) => {
        await tx`update assistants_prompts set active = false where helper = ${p.helper}`;
        await tx`update assistants_prompts set active = true where id = ${p.id}`;
      });
      return c.redirect("/assistants/prompts", 303);
    });

    // Master admin: one AI helper document, as the old master_admin/user_assistant_documents
    // show page. It lists the document's fields and offers Edit and Destroy.
    router.get("/documents/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "assistants.instructions")) return c.notFound();
      const doc = await documentById(kit.db, c.req.param("id"));
      if (doc === null) return c.notFound();
      const who = doc.personId === null ? null : await nameOf(kit.db, doc.personId);
      const field = (label: string, value: Child) => (
        <>
          <dt class="attribute-label">{label}</dt>
          <dd class="attribute-data">{value}</dd>
        </>
      );
      const body = (
        <>
          <p>
            <a href="/admin">Admin Area</a>
          </p>
          <div class="admin-head">
            <h1>Show UserAssistantDocument #{doc.id}</h1>
            <a class="button button-main" href={`/assistants/documents/${doc.id}/edit`}>
              Edit UserAssistantDocument #{doc.id}
            </a>
            <form
              class="inline"
              method="post"
              action={`/assistants/documents/${doc.id}/destroy`}
              onsubmit="return confirm('Are you sure?')"
            >
              <button class="button button-danger" type="submit">
                Destroy
              </button>
            </form>
          </div>
          <dl class="admin-fields">
            {field("Id", doc.id)}
            {field("Change log", doc.changeLog)}
            {field("Description", doc.description)}
            {field(
              "File",
              doc.fileUrl === "" ? (
                doc.fileName
              ) : (
                <a href={doc.fileUrl}>{doc.fileName || doc.fileUrl}</a>
              ),
            )}
            {field("Title", doc.title)}
            {field("User", who ?? doc.personId ?? "")}
            {field("Created at", docTime(doc.createdAt))}
            {field("Updated at", docTime(doc.updatedAt))}
          </dl>
        </>
      );
      return screen(c, kit, `Show UserAssistantDocument #${doc.id}`, body);
    });

    // Master admin: the Edit form for one document, as the old administrate form: Title,
    // Description, File, File type, Change log.
    router.get("/documents/:id/edit", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "assistants.instructions")) return c.notFound();
      const doc = await documentById(kit.db, c.req.param("id"));
      if (doc === null) return c.notFound();
      const body = (
        <>
          <p>
            <a href={`/assistants/documents/${doc.id}`}>Show UserAssistantDocument #{doc.id}</a>
          </p>
          <h1>Edit UserAssistantDocument #{doc.id}</h1>
          <form class="admin-form" method="post" action={`/assistants/documents/${doc.id}`}>
            <Field label="Title" name="title" value={doc.title} />
            <TextArea label="Description" name="description" value={doc.description} />
            <Field label="File" name="file" value={doc.fileUrl} />
            <Field label="File type" name="file_type" value={doc.fileType} />
            <TextArea label="Change log" name="change_log" value={doc.changeLog} />
            <Button label="Update UserAssistantDocument" />
          </form>
        </>
      );
      return screen(c, kit, `Edit UserAssistantDocument #${doc.id}`, body);
    });

    router.post("/documents/:id", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "assistants.instructions")) return c.notFound();
      const id = c.req.param("id");
      if (!isId(id)) return c.notFound();
      const f = await c.req.parseBody();
      const val = (k: string) => (typeof f[k] === "string" ? f[k] : "");
      await kit.db.sql`
        update assistants_documents set
          title = ${val("title")},
          description = ${val("description")},
          file_url = ${val("file")},
          file_type = ${val("file_type")},
          change_log = ${val("change_log")},
          updated_at = now()
        where id = ${id}`;
      return c.redirect(`/assistants/documents/${id}`, 303);
    });

    router.post("/documents/:id/destroy", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "assistants.instructions")) return c.notFound();
      await dropDocument(kit.db, c.req.param("id"));
      return c.redirect("/admin", 303);
    });
  },
};
