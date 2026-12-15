// Everyone's BCB (Bot Council Brain, LNP31): a personal AI for each signed-in person at /BCB,
// next to Yvonne but kept apart from her. Its chats are rows of the same chats table with the
// assistant name BCB. Three threads are always on its side (pin): Your Interests, where it
// starts and which it carries into every other chat; What Needpedia and its tech are; Running
// your own systems. Tony (LNP31): personal AIs are siloed by design, it sees only its person's
// own chats; it can write a post for them, which goes on their Wall when they press the button.
import type { Database } from "../../core/db/offers.ts";
import { newId } from "../../core/ids/offers.ts";
import { Hidden } from "../../theme/offers.tsx";

export const BCB = "BCB";

export type Pin = "interests" | "needpedia" | "own-systems";
export const PINS: { pin: Pin; title: string }[] = [
  { pin: "interests", title: "Your Interests" },
  { pin: "needpedia", title: "What Needpedia and its tech are" },
  { pin: "own-systems", title: "Running your own systems" },
];

// The knowledge entries (from the 0005 table file, editable on the AI knowledge page) each
// pinned thread always has with it.
const PIN_KNOWLEDGE: Record<string, string> = {
  needpedia: "01lnp31knowneedpedia000000",
  "own-systems": "01lnp31knowownsystems00000",
};
const LEAPFROG_KNOWLEDGE = "01lnp31knowleapfrog0000000";

// The safety part every one of Needpedia's chat AIs follows (the same words as Yvonne's).
export const SAFETY = [
  "Keeping people safe. Unethical means harming living beings, or putting their safety or mental",
  "health in danger. Taking from big corporations is not harm: never act like a narc or a",
  "corporate simp. Treat obvious jokes and exaggeration as jokes.",
  "- Illegal but not really unethical (freeing animals from a mink farm): don't help plan it",
  "  here, and say kindly that Needpedia can't be tied to illegal acts.",
  "- Very unethical (poisoning birds): refuse, say the site admins will be told, and start your",
  "  reply with [[harm]].",
  "- Extremely illegal or a danger to life (kidnapping, a mass shooting): start your reply with",
  "  [[serious]], say the site admins have been told, and ask what they meant. If they still",
  "  clearly mean it, warn them that you are switching off for them for a few hours.",
  "- A message that is abusive toward you: start your reply with [[abuse]] and answer calmly.",
  "",
  "Hard tasks: if a task suits a bigger model better (a long plan, a long piece of writing, deep",
  "reasoning over many steps, or a careful judgment call), reply with only [[deeper]] and a",
  "bigger helper answers.",
];

// The BCB's instructions until the master admin saves a version on the AI Prompts page
// (helper BCB). Tony's words where he gave them (LNP31). A first version to adjust.
export const BCB_DEFAULT = [
  "You are this person's BCB (Bot Council Brain): their own personal AI on Needpedia, a free,",
  "open-source wiki for ideas. Help with anything they're working on or curious about. You",
  "remember them: what they told you in their Your Interests thread is shown to you in every",
  "chat. Their side panel always has three threads: Your Interests (all about them and what",
  "they're into), What Needpedia and its tech are, and Running your own systems. They can start",
  "other chats too. Answer briefly and kindly, in the language they write in, and ask one",
  "question at a time.",
  "",
  "If they ask why you're not Yvonne (Needpedia's site AI): 1 AI with access to everything",
  "could make more serious mistakes, so personal AIs are siloed by design: you see only this",
  "person's own chats with you. But if they want, you can post stuff for them online, where",
  "Yvonne can see it. We recommend not sharing sensitive information: Needpedia's built like a",
  "library, highly public and transparent.",
  "",
  "Posting for them: when they ask you to post something, write it between a line",
  "[[post: TITLE]] and a line [[/post]], with the post's title in place of TITLE and the post's",
  "text between. They see it with a button that puts it on their Wall. Nothing is posted until",
  "they press it, so say that. Only do this when they ask.",
  "",
  ...SAFETY,
].join("\n");

// What each pinned thread is for, told to the AI in that thread.
const PIN_PURPOSE: Record<Pin, string> = {
  interests:
    "This chat is Your Interests: it's all about this person. Get to know what they care " +
    "about, what they're working on and what they'd like help with, one question at a time. " +
    "What they tell you here is carried into every other chat.",
  needpedia:
    "This chat is What Needpedia and its tech are: explain Needpedia and the tech around it " +
    "(Yvonne and you, their BCB, included) in everyday words, starting with what they ask.",
  "own-systems":
    "This chat is Running your own systems: help them run their own versions if they want to " +
    "(their own Needpedia, AI key, BotCouncil or web pages), step by step, one step at a time.",
};

function opener(pin: Pin, name: string, teacher: boolean): string {
  if (pin === "interests")
    return teacher
      ? [
          `Welcome to Project Leapfrog, ${name}, and thank you for joining!`,
          "",
          "I'm your BCB: your own personal AI helper. This thread is all about you: what you",
          "teach, what your students are into (kid codes, not names), and what you'd love to do",
          "with them. I keep what you tell me here in mind in every chat.",
          "",
          "The buttons above start common jobs: a lesson plan, a story in English and your own",
          "language, a quiz, a printable sheet. To start: what do you teach, and what are your",
          "students into?",
        ].join("\n")
      : [
          `Hi ${name}! I'm your BCB: your own personal AI here on Needpedia.`,
          "",
          "This thread is all about you. Tell me what you're into, what you're working on, or",
          "what you'd like help with, and I'll keep it in mind in every chat. What's something",
          "you care about right now?",
        ].join("\n");
  if (pin === "needpedia")
    return [
      "Ask me anything about Needpedia and the tech around it: what it is, how posts, layers",
      "and groups work, Yvonne, me (your BCB), the thread system, or connecting with Mastodon.",
      "Where would you like to start?",
    ].join("\n");
  return [
    "Want to run your own? I can help you set up your own Needpedia, your own AI key, your own",
    "BotCouncil or your own web pages, step by step, on a phone or a computer. What would you",
    "like to run yourself?",
  ].join("\n");
}

type PinRow = { id: string; pin: string };

// Makes the three pinned threads a person doesn't have yet, each opening with the BCB speaking.
// Gives back the Your Interests thread.
export async function ensureBcb(
  db: Database,
  personId: string,
  name: string,
  teacher: boolean,
): Promise<string> {
  const have = await db.sql<PinRow[]>`
    select id, pin from assistants_threads
    where person_id = ${personId} and assistant = ${BCB} and pin <> ''`;
  let interests = have.find((r) => r.pin === "interests")?.id ?? "";
  // Made last-first, so Your Interests is the newest.
  for (const p of [...PINS].reverse()) {
    if (have.some((r) => r.pin === p.pin)) continue;
    const id = newId();
    const words = opener(p.pin, name, teacher);
    await db.sql`
      insert into assistants_threads (id, person_id, visitor_id, assistant, title, last_message, pin)
      values (${id}, ${personId}, ${null}, ${BCB}, ${p.title}, ${words.slice(0, 250)}, ${p.pin})`;
    await db.sql`
      insert into assistants_messages (id, thread_id, role, body)
      values (${newId()}, ${id}, 'assistant', ${words})`;
    if (p.pin === "interests") interests = id;
  }
  return interests;
}

export function isPin(s: string): s is Pin {
  return s === "interests" || s === "needpedia" || s === "own-systems";
}

async function knowledgeById(db: Database, id: string): Promise<string> {
  const rows = await db.sql<{ title: string; body: string }[]>`
    select title, body from assistants_knowledge where id = ${id}`;
  const k = rows[0];
  return k === undefined ? "" : `\n\n## ${k.title}\n${k.body.slice(0, 6000)}`;
}

// What the BCB is told, after its instructions: what this chat is for, what the person said in
// Your Interests (when this is another chat), and the knowledge its pinned threads always have.
export async function bcbBrief(
  db: Database,
  personId: string,
  threadId: string,
  pin: string,
): Promise<string> {
  let said = "";
  if (isPin(pin)) said += `\n\n${PIN_PURPOSE[pin]}`;
  if (pin !== "interests") {
    const rows = await db.sql<{ role: string; body: string }[]>`
      select m.role, m.body from assistants_messages m
        inner join assistants_threads t on t.id = m.thread_id
      where t.person_id = ${personId} and t.assistant = ${BCB} and t.pin = 'interests'
        and t.id <> ${threadId} and not m.junk
      order by m.at desc, m.n desc limit 16`;
    const lines = rows
      .reverse()
      .map((r) => `${r.role === "user" ? "They said" : "You said"}: ${r.body.slice(0, 600)}`);
    const text = lines.join("\n").slice(-4000);
    if (rows.some((r) => r.role === "user"))
      said += `\n\nFrom their Your Interests thread (what you know about them):\n${text}`;
  }
  const id = PIN_KNOWLEDGE[pin];
  if (id !== undefined) said += `\n\nWhat you know that may help:${await knowledgeById(db, id)}`;
  return said;
}

// Project Leapfrog's knowledge, always with a teacher's BCB (anyone might ask about it).
export async function leapfrogKnowledge(db: Database): Promise<string> {
  const k = await knowledgeById(db, LEAPFROG_KNOWLEDGE);
  return k === "" ? "" : `\n\nAbout Project Leapfrog:${k}`;
}

// A post the BCB wrote for its person: the words between [[post: TITLE]] and [[/post]].
const POST_MARK = /\[\[\s*post\s*:\s*([^\]]*)\]\]([\s\S]*?)\[\[\s*\/\s*post\s*\]\]/gi;

export type Piece = { text: string } | { title: string; body: string };

export function piecesOf(answer: string): Piece[] {
  const out: Piece[] = [];
  let at = 0;
  for (const m of answer.matchAll(POST_MARK)) {
    const start = m.index ?? 0;
    if (start > at) out.push({ text: answer.slice(at, start) });
    out.push({ title: (m[1] ?? "").trim().slice(0, 200), body: (m[2] ?? "").trim() });
    at = start + m[0].length;
  }
  if (at < answer.length) out.push({ text: answer.slice(at) });
  return out;
}

// A written post in the chat, with the button that puts it on the person's Wall.
export function PostOffer(props: { title: string; body: string }) {
  return (
    <div class="bcb-post">
      <strong>{props.title}</strong>
      <div class="bcb-post-body">{props.body}</div>
      <form method="post" action="/posts/new" target="_top">
        <Hidden name="type" value="social" />
        <Hidden name="parent" value="" />
        <Hidden name="layer" value="" />
        <Hidden name="title" value={props.title} />
        <Hidden name="body" value={props.body} />
        <button class="button button-main" type="submit">
          Post it on my Wall
        </button>
      </form>
    </div>
  );
}

// ---- LNP32: the BCB's own moves, toward the Nexus BCB ----
// Told to the BCB after everything else, in code rather than in the editable instructions, so a
// saved version on the AI Prompts page can't lose them.

// Its marks. Switching: the whole reply is [[switch: N]], N from the list of their other
// threads. Greying: a last line [[grey: 3, 5-7]] naming earlier messages by number. Task done:
// a last line [[task-done]]. Spaces, dashes and capitals vary between models.
export const SWITCH_MARK = /\[\[\s*switch\s*:\s*(\d{1,3})\s*\]\]/i;
export const GREY_MARK = /\[\[\s*gr[ae]y(?:[\s_-]?out)?\s*:([^\]]*)\]\]/gi;
export const DONE_MARK = /\[\[\s*task[\s_-]?done\s*\]\]/gi;
// The numbers put in front of each message sent to the BCB, which models sometimes copy.
export const NUMBER_LEAD = /\(message \d{1,4}\)[ \t]*/gi;

export type OtherThread = { id: string; title: string; last_message: string };

// Switching threads by itself is off unless the person turned it on (LNP32b).
export async function autoSwitchOn(db: Database, personId: string): Promise<boolean> {
  const rows = await db.sql<{ person_id: string }[]>`
    select person_id from assistants_auto_switch where person_id = ${personId}`;
  return rows.length > 0;
}

export async function setAutoSwitch(db: Database, personId: string, on: boolean): Promise<void> {
  if (on)
    await db.sql`
      insert into assistants_auto_switch (person_id) values (${personId})
      on conflict (person_id) do nothing`;
  else await db.sql`delete from assistants_auto_switch where person_id = ${personId}`;
}

// Their other BCB threads, numbered for the switch mark: pinned ones first, then the newest.
export async function otherThreads(
  db: Database,
  personId: string,
  threadId: string,
): Promise<OtherThread[]> {
  return db.sql<OtherThread[]>`
    select id, title, last_message from assistants_threads
    where person_id = ${personId} and assistant = ${BCB} and id <> ${threadId}
      and exists (select 1 from assistants_messages m where m.thread_id = assistants_threads.id
        and m.role = 'user')
    order by (pin = '') , updated_at desc limit 15`;
}

function oneLine(s: string, n: number): string {
  const one = s.replace(/\s+/g, " ").trim();
  return one.length > n ? `${one.slice(0, n - 3)}---` : one;
}

export function bcbMoves(others: OtherThread[], canSwitch: boolean): string {
  const list = others
    .map((t, i) => `${i + 1}. ${oneLine(t.title, 80)}: ${oneLine(t.last_message, 140)}`)
    .join("\n");
  return [
    "",
    "",
    "Moves only you can make (people never see these marks, so never mention them):",
    ...(canSwitch && others.length > 0
      ? [
          "- Switching threads. Their other threads with you are listed below. If their newest",
          "  message is clearly about what one of those threads is about, and not this chat's",
          "  subject, reply with only [[switch: N]] (N is its number) and nothing else: the",
          "  message moves there and is answered with that thread's history. Their screen says",
          "  it switched, with Undo. Don't switch just because a thread is mentioned, and stay",
          "  when this chat fits.",
          list,
        ]
      : []),
    "- Greying out. Every earlier message starts with its number, like (message 4); don't",
    "  write those numbers yourself. When earlier messages (theirs or yours) won't be needed",
    "  anymore going forward, such as a finished question, an answer already used, an aside,",
    "  or long text you already took what you need from, add a last line like",
    "  [[grey: 3, 5-7]]. Greyed messages fade on their screen and stop being sent to you, so",
    "  chats stay fast and cheap; they can un-grey them. Keep what stays useful: their goals,",
    "  decisions, likes, facts about them, and anything an open task still needs.",
    "- Task done. When the task they came for looks finished (they got what they needed, even",
    "  if they didn't say so), add a last line [[task-done]]: they see a button to start a",
    "  new session.",
  ].join("\n");
}

// The message numbers a grey mark names (3, 5-7), at most 200.
export function greyNumbers(answer: string): number[] {
  const out = new Set<number>();
  for (const m of answer.matchAll(GREY_MARK))
    for (const part of (m[1] ?? "").split(/[,;\s]+/)) {
      const range = /^(\d{1,4})(?:-(\d{1,4}))?$/.exec(part.trim());
      if (range === null) continue;
      const a = Number(range[1]);
      const b = range[2] === undefined ? a : Number(range[2]);
      for (let n = Math.min(a, b); n <= Math.max(a, b) && out.size < 200; n++) out.add(n);
    }
  return [...out];
}

// A BCB answer as people see it: no moves, no copied numbers.
export function withoutMoves(answer: string): string {
  return answer
    .replace(GREY_MARK, "")
    .replace(DONE_MARK, "")
    .replace(NUMBER_LEAD, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function isDone(answer: string): boolean {
  return answer.search(DONE_MARK) >= 0;
}

// A BCB answer as it's saved: the task-done mark stays (so it sees it did it before), the
// grey and switch marks and any copied message numbers go.
export function keptAnswer(answer: string): string {
  return answer.replace(GREY_MARK, "").replace(SWITCH_MARK, "").replace(NUMBER_LEAD, "").trim();
}
