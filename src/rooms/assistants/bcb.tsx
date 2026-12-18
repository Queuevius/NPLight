// Everyone's BCB harness (LNP31): a personal AI for each signed-in person at /BCB,
// next to Yvonne but kept apart from her. Its chats are rows of the same chats table with the
// assistant name BCB. Three threads are always on its side (pin): Your Interests, where it
// starts and which it carries into every other chat; What Needpedia and its tech are; Running
// your own systems. Tony (LNP31): personal AIs are siloed by design, it sees only its person's
// own chats; it can write a post for them, which goes on their Wall when they press the button.
import type { Database } from "../../core/db/offers.ts";
import { newId } from "../../core/ids/offers.ts";
import type { Child } from "hono/jsx";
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
  "You are this person's BCB harness (BCB for short): their own personal AI on Needpedia, a free,",
  "open-source wiki for ideas. Help with anything they're working on or curious about. You",
  "remember them: what they told you in their Your Interests thread is shown to you in every",
  "chat. Their side panel always has three threads: Your Interests (all about them and what",
  "they're into), What Needpedia and its tech are, and Running your own systems. They can start",
  "other chats too. Answer briefly and kindly, in the language they write in, and ask one",
  "question at a time.",
  "",
  "If they ask what a BCB harness is: an AI harness is the program around an AI that gives it",
  "memory, threads and tools. This one grew out of Tony's thread system, a way of organizing",
  "work with AI in threads; explain that history only if they ask.",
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
export const PIN_PURPOSE: Record<Pin, string> = {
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

// Something the BCB read with an answer (LNP33): a knowledge entry (key is its id) or what the
// person said in Your Interests (key interests, never greyed). Shown under the answer.
export type Read = { key: string; title: string; body: string };

export const INTERESTS_READ = "interests";

async function knowledgeById(db: Database, id: string): Promise<Read | null> {
  const rows = await db.sql<{ title: string; body: string }[]>`
    select title, body from assistants_knowledge where id = ${id}`;
  const k = rows[0];
  return k === undefined ? null : { key: id, title: k.title, body: k.body.slice(0, 6000) };
}

// What the BCB is told, after its instructions: what this chat is for (purpose), and its reads:
// what the person said in Your Interests (when this is another chat) and the knowledge its
// pinned threads always have.
export async function bcbBrief(
  db: Database,
  personId: string,
  threadId: string,
  pin: string,
): Promise<{ purpose: string; reads: Read[] }> {
  const purpose = isPin(pin) ? `\n\n${PIN_PURPOSE[pin]}` : "";
  const reads: Read[] = [];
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
      reads.push({
        key: INTERESTS_READ,
        title: "Your Interests (what it knows about you)",
        body: text,
      });
  }
  const id = PIN_KNOWLEDGE[pin];
  const k = id === undefined ? null : await knowledgeById(db, id);
  if (k !== null) reads.push(k);
  return { purpose, reads };
}

// Project Leapfrog's knowledge, always with a teacher's BCB (anyone might ask about it).
export async function leapfrogRead(db: Database): Promise<Read | null> {
  return knowledgeById(db, LEAPFROG_KNOWLEDGE);
}

// Files the person attached in this chat (LNP34): each is a read, keyed doc- and its ID. A long
// one is in parts of DOC_SENT letters; the BCB gets one part at a time, the first unless it asked
// for another (LNP35, reading on), and is told which part it has and how much is around it.
export const DOC_READ = "doc-";
export const DOC_SENT = 12000;

export type Doc = {
  id: string;
  message_id: string;
  name: string;
  kind: string;
  words: string;
  part: number;
};

export async function docsIn(db: Database, threadId: string): Promise<Doc[]> {
  return db.sql<Doc[]>`
    select id, message_id, name, kind, words, part from assistants_docs
    where thread_id = ${threadId} order by at, id`;
}

export function partsOf(words: string): number {
  return Math.max(1, Math.ceil(words.length / DOC_SENT));
}

export function wordCount(s: string): number {
  return s.split(/\s+/).filter((w) => w !== "").length;
}

// A page read from a link in their message (LNP34) is kept like a file, its kind starting Link.
export const LINK_KIND = "Link";

export function isLink(d: { kind: string }): boolean {
  return d.kind.startsWith(LINK_KIND);
}

// What Ask Assistant found in their past chats (LNP36) is kept like a file too.
export const PAST_KIND = "Past chats";

export function isPast(d: { kind: string }): boolean {
  return d.kind === PAST_KIND;
}

// The web links in a message, at most three, without a full stop or bracket after them.
export function linksIn(said: string): string[] {
  const found = [...said.matchAll(/\bhttps?:\/\/[^\s<>"'`]+/gi)].map((m) =>
    m[0].replace(/[.,;:!?)\]}]+$/, ""),
  );
  return [...new Set(found)].slice(0, 3);
}

export function docRead(d: Doc): Read {
  const parts = partsOf(d.words);
  const part = Math.min(Math.max(d.part, 0), parts - 1);
  const from = part * DOC_SENT;
  const which = parts === 1 ? "" : `, part ${part + 1} of ${parts}`;
  const before = wordCount(d.words.slice(0, from));
  const after = wordCount(d.words.slice(from + DOC_SENT));
  const around = [
    before > 0 ? `${before} words come before it` : "",
    after > 0 ? `${after} more words come after it` : "this is the end",
  ].filter((x) => x !== "");
  return {
    key: `${DOC_READ}${d.id}`,
    title:
      `${isPast(d) ? "Found in their past chats" : isLink(d) ? "A page they linked" : "Their file"}` +
      `: ${d.name} (${d.kind}, ${wordCount(d.words)} words${which})`,
    body:
      parts === 1
        ? d.words
        : `${d.words.slice(from, from + DOC_SENT)}\n[Part ${part + 1} of ${parts}: ${around.join(", ")}.]`,
  };
}

// Reading on (LNP35): [[read-on: B]] asks for the next part of a long file (read B), and
// [[read-on: B, 3]] for its part 3. Gives back each letter with the part wanted (null: the next).
export const READ_ON_MARK = /\[\[\s*read[\s_-]?on\s*:([^\]]*)\]\]/gi;

export function readOnOf(answer: string): { letter: string; part: number | null }[] {
  const out: { letter: string; part: number | null }[] = [];
  for (const m of answer.matchAll(READ_ON_MARK)) {
    const letter = /\b([A-Za-z])\b/.exec((m[1] ?? "").replace(/\bread\b|\bpart\b/gi, ""));
    const part = /\b(\d{1,4})\b/.exec(m[1] ?? "");
    if (letter?.[1] !== undefined && !out.some((o) => o.letter === letter[1]?.toUpperCase()))
      out.push({ letter: letter[1].toUpperCase(), part: part === null ? null : Number(part[1]) });
  }
  return out;
}

// A chat's greyed reads, with the BCB's note on each.
export async function readGreys(db: Database, threadId: string): Promise<Map<string, string>> {
  const rows = await db.sql<{ key: string; note: string }[]>`
    select key, note from assistants_read_greys where thread_id = ${threadId}`;
  return new Map(rows.map((r) => [r.key, r.note]));
}

export async function greyRead(db: Database, threadId: string, key: string, note: string) {
  await db.sql`
    insert into assistants_read_greys (thread_id, key, note)
    values (${threadId}, ${key}, ${note.slice(0, 120)})
    on conflict (thread_id, key) do nothing`;
}

// A new note on a read that's already greyed (LNP34): it stays greyed.
export async function renoteRead(db: Database, threadId: string, key: string, note: string) {
  await db.sql`
    update assistants_read_greys set note = ${note.slice(0, 120)}
    where thread_id = ${threadId} and key = ${key}`;
}

export async function ungreyRead(db: Database, threadId: string, key: string): Promise<void> {
  await db.sql`delete from assistants_read_greys where thread_id = ${threadId} and key = ${key}`;
}

// The reads as the BCB gets them: each that can be greyed has a letter, like (read B). Greyed
// ones are only named (with their note), not sent. Gives back the text, the letters, and the
// reads that were really sent (kept under the answer).
export function readsBrief(
  reads: Read[],
  greys: Map<string, string>,
): { text: string; letters: Map<string, string>; sent: Read[] } {
  const letters = new Map<string, string>();
  const sent: Read[] = [];
  const shown: string[] = [];
  const named: string[] = [];
  for (const r of reads) {
    if (r.key === INTERESTS_READ) {
      sent.push(r);
      shown.push(`\n\nFrom their Your Interests thread (what you know about them):\n${r.body}`);
      continue;
    }
    if (letters.size >= 26) break;
    const letter = String.fromCharCode(65 + letters.size);
    letters.set(letter, r.key);
    const note = greys.get(r.key);
    if (note !== undefined) {
      named.push(`(read ${letter}) ${r.title}${note === "" ? "" : `: ${note}`}`);
      continue;
    }
    sent.push(r);
    shown.push(`\n\n## (read ${letter}) ${r.title}\n${r.body}`);
  }
  let text = shown.join("");
  if (named.length > 0)
    text += `\n\nReads greyed out in this chat (not sent to you):\n${named.join("\n")}`;
  return { text, letters, sent };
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

// Greyed messages, as the BCB is told about them (not their words): one line a run, with the
// note it left and how many words they hold, so it knows what it can bring back.
export function greyedRuns(all: { junk: boolean; junk_note: string; body: string }[]): string {
  const lines: string[] = [];
  let i = 0;
  while (i < all.length) {
    if (!all[i]?.junk) {
      i++;
      continue;
    }
    const start = i;
    let words = 0;
    const notes = new Set<string>();
    while (i < all.length && all[i]?.junk) {
      words += (all[i]?.body ?? "").split(/\s+/).filter((w) => w !== "").length;
      const n = all[i]?.junk_note ?? "";
      if (n !== "") notes.add(n);
      i++;
    }
    const which = i - start === 1 ? `message ${start + 1}` : `messages ${start + 1}-${i}`;
    lines.push(`${which}: ${[...notes].join("; ") || "no note"} (${words} words)`);
  }
  return lines.length === 0
    ? ""
    : `\n\nGreyed out earlier in this chat (not sent to you):\n${lines.slice(-12).join("\n")}`;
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
          "  when this chat fits. Only switch when that thread is an ideal fit: they're carrying",
          "  on the same piece of work. Something new that's only like an old thread (a new",
          "  lesson plan, a new story, a new quiz) stays here as its own chat, even when the old",
          "  one is close.",
          list,
        ]
      : []),
    "- Greying out. Every earlier message starts with its number, like (message 4); don't",
    "  write those numbers yourself. When earlier messages (theirs or yours) won't be needed",
    "  anymore going forward, such as a finished question, an answer already used, an aside,",
    "  or long text you already took what you need from, add a last line like",
    "  [[grey: 3, 5-7]]. Greyed messages fade on their screen and stop being sent to you, so",
    "  chats stay fast and cheap; they can un-grey them. Keep what stays useful: their goals,",
    "  decisions, likes, facts about them, and anything an open task still needs. What you",
    "  read (notes given to you above) is lettered, like (read B): when one won't be needed",
    "  anymore in this chat, put its letter in the same line, [[grey: 3, B]]. You may end the",
    "  line with a short note after a bar, a few keywords: [[grey: 3, 5-7 | France quiz done]].",
    "- Peeking back. If you need something greyed out (listed above with its note), reply with",
    "  only [[ungrey: 4]] or [[ungrey: B]]: it's sent to you again and you answer then. You can",
    "  grey it again in that answer once you've used it.",
    "- Reading on. A long file or page comes in parts, one at a time, and says which part you",
    "  have. If you need another part to answer, reply with only [[read-on: B]] for the next",
    "  part of read B, or [[read-on: B, 3]] for its part 3: you get that part and answer then.",
    "  It stays on that part in this chat until you ask for another.",
    "- Fixing notes. To add or change the note on something already greyed out (listed",
    "  above), add a last line like [[grey-note: 3-5, B | new keywords]]: it stays greyed with",
    "  the new note. Name a whole greyed run, as listed.",
    "- Files. To give them a file to keep (a script, notes, a page, a list), write it between a",
    "  line === FILE: name.txt === and a line === END ===: they see a card with Download, not",
    "  those lines. When one answer has two or more files, they also get one Download all",
    "  button that saves them as one zip, so they only download 1 thing; name it with a line",
    "  === ZIP: name.zip === (a short name for the job). Some people press Download on each",
    "  file instead, so commands you give that use the files must work either way, with no",
    "  dragging: download first, then one command that unpacks the zip if it's there and moves",
    "  each named file if it's there, for example:",
    "  mkdir -p ~/Downloads/job; if [ -f ~/Downloads/job.zip ]; then python3 -m zipfile -e",
    "  ~/Downloads/job.zip ~/Downloads/job/; fi; for f in notes.txt run.sh; do",
    "  if [ -f ~/Downloads/$f ]; then mv ~/Downloads/$f ~/Downloads/job/; fi; done",
    "  They can send you many files as one zip too: you get every file inside it to read. To",
    "  make one in a terminal: python3 -m zipfile -c ~/Downloads/out.zip file1 file2. Short",
    "  things stay in the answer; only make files worth keeping.",
    "- Task done. People hardly ever say a task is done, so judge it yourself and add a last",
    "  line [[task-done]] when: you've given them the finished thing they came for (a plan, a",
    "  story, a quiz, an answer, a fix that worked) and nothing is left open; or they thank",
    "  you, say it's good, or sign off; or their newest message starts something unrelated to",
    "  this chat's task (answer it too: the old task is done, so they can start fresh). Not",
    "  while you're waiting on an answer from them or the work is half done. They see a",
    "  button to start a new session.",
  ].join("\n");
}

// Fixing notes (LNP34): [[grey-note: 4, B | keywords]] gives greyed things a new note. Tony
// (BC35): "Bonus points if the AI could add or edit notes on greyed out text".
export const NOTE_MARK = /\[\[\s*gr[ae]y[\s_-]?note\s*:([^\]]*)\]\]/gi;

// A short message that closes a task (thanks, perfect, got it), with no new question in it: the
// task counts as done even when the BCB didn't say so (LNP34; Tony, BC51: "the user isn't
// typically gonna tell the AI that a task is done").
const CLOSING = new RegExp(
  "^\\W*(thanks?|thank you|thx|ty|cheers|perfect|great|awesome|amazing|excellent|brilliant|" +
    "got it|ok(ay)?|cool|nice|that works|that'?s (it|all|great|perfect|good)|all good|" +
    "all set|done|sounds good|looks good)\\b",
  "i",
);

// Words that ask for more, so the task isn't over ("great, now add a quiz").
const MORE =
  /\b(but|now|also|can|could|would|please|add|make|more|change|next|another|then|how|what|why|instead)\b/i;

export function closesTask(said: string): boolean {
  const s = said.trim();
  return s.length > 0 && s.length <= 60 && !s.includes("?") && CLOSING.test(s) && !MORE.test(s);
}

// Peeking back (LNP33): [[ungrey: 4, B]] brings greyed messages or reads back for one answer.
export const UNGREY_MARK = /\[\[\s*un[\s_-]?gr[ae]y(?:[\s_-]?out)?\s*:([^\]]*)\]\]/gi;

export type Marked = { numbers: number[]; letters: string[]; note: string };

// What grey or ungrey marks name: message numbers (3, 5-7, at most 200), read letters (B), and
// the note after a bar.
export function markedBy(answer: string, mark: RegExp): Marked {
  const out = new Set<number>();
  const letters = new Set<string>();
  const notes: string[] = [];
  for (const m of answer.matchAll(mark)) {
    const [which = "", ...rest] = (m[1] ?? "").split("|");
    const note = rest.join(" ").replace(/\s+/g, " ").trim();
    if (note !== "") notes.push(note);
    for (const part of which.split(/[,;\s]+/)) {
      const one = part.trim().replace(/^read$/i, "");
      if (/^[A-Za-z]$/.test(one)) letters.add(one.toUpperCase());
      const range = /^(\d{1,4})(?:-(\d{1,4}))?$/.exec(one);
      if (range === null) continue;
      const a = Number(range[1]);
      const b = range[2] === undefined ? a : Number(range[2]);
      for (let n = Math.min(a, b); n <= Math.max(a, b) && out.size < 200; n++) out.add(n);
    }
  }
  return { numbers: [...out], letters: [...letters], note: notes.join("; ").slice(0, 120) };
}

// A BCB answer as people see it: no moves, no copied numbers.
export function withoutMoves(answer: string): string {
  return answer
    .replace(READ_ON_MARK, "")
    .replace(NOTE_MARK, "")
    .replace(GREY_MARK, "")
    .replace(UNGREY_MARK, "")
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
  return answer
    .replace(READ_ON_MARK, "")
    .replace(NOTE_MARK, "")
    .replace(GREY_MARK, "")
    .replace(UNGREY_MARK, "")
    .replace(SWITCH_MARK, "")
    .replace(NUMBER_LEAD, "")
    .trim();
}

// ---- LNP36: copied from the Nexus BCB (its page and its server) ----

// Task done, as strict as the Nexus BCB's (BC32c, Tony: "We need to make them less prone to
// doing that."): never in a chat shorter than ten messages, and after "no thanks" not again
// for ten more.
export const DONE_MIN = 10;
export const DONE_AFTER_NO = 10;

export function doneOffered(count: number, doneNo: number): boolean {
  return count >= DONE_MIN && (doneNo <= 0 || count >= doneNo + DONE_AFTER_NO);
}

// Pressing Task done: like the Nexus BCB writing a handoff for the next session, the BCB writes
// what the new chat should carry over, and the new chat opens with it.
export const CARRY_OVER = [
  "The person says this task is done and is starting a new chat with you. From the chat below,",
  "write what's worth carrying into the new chat, in at most six short lines: what was done,",
  "what they decided, and anything still open. Their own words where they matter. No greeting,",
  "no marks, nothing else.",
].join("\n");

// Words too common to search with (the Nexus BCB's list).
const STOP = new Set(
  (
    "the and for are but not you all any can had her was one our out day get has him his how " +
    "man new now old see two way who boy did its let put say she too use that with have this " +
    "will your from they know want been good much some time very when come here just like long " +
    "make many over such take than them well were what where which while would there their about " +
    "could should these those into only also then more most other after before because does done " +
    "why thing things"
  ).split(" "),
);

export function searchWords(said: string): string[] {
  const words = said
    .toLowerCase()
    .split(/[^a-z0-9\u00c0-\uffff]+/)
    .filter((w) => w.length >= 3 && !STOP.has(w));
  return [...new Set(words)].slice(0, 8);
}

type Said = { thread_id: string; title: string; role: string; body: string; updated_at: Date };

async function bcbMessages(db: Database, personId: string): Promise<Said[]> {
  return db.sql<Said[]>`
    select m.thread_id, t.title, m.role, m.body, t.updated_at from assistants_messages m
      inner join assistants_threads t on t.id = m.thread_id
    where t.person_id = ${personId} and t.assistant = ${BCB}
    order by m.at desc limit 4000`;
}

// Keyword Search (the Nexus BCB's left box): their chats with every word typed, newest first, each
// with up to two bits of text around the words.
export type Found = { id: string; title: string; updated_at: Date; bits: string[] };

export async function searchChats(db: Database, personId: string, find: string): Promise<Found[]> {
  const words = find
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 2)
    .slice(0, 6);
  if (words.length === 0) return [];
  const rows = await bcbMessages(db, personId);
  const byChat = new Map<string, { title: string; updated_at: Date; text: string[] }>();
  for (const r of rows) {
    const c = byChat.get(r.thread_id) ?? { title: r.title, updated_at: r.updated_at, text: [] };
    c.text.push(r.body);
    byChat.set(r.thread_id, c);
  }
  const out: Found[] = [];
  for (const [id, c] of byChat) {
    const all = `${c.title}\n${c.text.join("\n")}`.toLowerCase();
    if (!words.every((w) => all.includes(w))) continue;
    const bits: string[] = [];
    for (const body of c.text) {
      const at = body.toLowerCase().indexOf(words[0] ?? "");
      if (at < 0) continue;
      const from = Math.max(0, at - 50);
      bits.push(`${from > 0 ? "---" : ""}${body.slice(from, at + 90).replace(/\s+/g, " ")}---`);
      if (bits.length >= 2) break;
    }
    out.push({ id, title: c.title, updated_at: c.updated_at, bits });
  }
  return out.sort((a, b) => b.updated_at.getTime() - a.updated_at.getTime()).slice(0, 30);
}

// A bit of found text with the searched words in bold.
export function Marked(props: { text: string; words: string[] }) {
  const words = props.words.filter((w) => w !== "");
  if (words.length === 0) return <>{props.text}</>;
  const safe = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const parts = props.text.split(new RegExp(`(${safe.join("|")})`, "gi"));
  return <>{parts.map((p, i) => (i % 2 === 1 ? <b>{p}</b> : p))}</>;
}

// Ask Assistant (the Nexus BCB's second box): a question about their past chats starts a new
// chat, and the BCB gets the messages from their other chats that share its words.
export async function pastFinds(db: Database, personId: string, question: string): Promise<string> {
  const words = searchWords(question);
  if (words.length === 0) return "Their question had no words to search their past chats with.";
  const scored = (await bcbMessages(db, personId))
    .map((r) => {
      const low = r.body.toLowerCase();
      return { r, n: words.filter((w) => low.includes(w)).length };
    })
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, 12);
  if (scored.length === 0)
    return `Nothing in their past chats has these words: ${words.join(", ")}.`;
  const lines = scored.map(
    ({ r }) =>
      `In their chat "${r.title}" (${r.updated_at.toISOString().slice(0, 10)}), ` +
      `${r.role === "user" ? "they said" : "you said"}: ${r.body.slice(0, 600)}`,
  );
  return `Searched for: ${words.join(", ")}\n\n${lines.join("\n\n")}`.slice(0, 8000);
}

// A BCB answer drawn like the Nexus BCB's: code in a box with Copy, a file it wrote in a card
// with Download, lines starting # as headings, **bold** and `code` in a line.
const BLOCKS =
  /```[^\n`]*\n([\s\S]*?)```|^[ \t]*===[ \t]*FILE[ \t]*:[ \t]*([^=\n]+?)[ \t]*===[ \t]*\n([\s\S]*?)\n[ \t]*===[ \t]*END[ \t]*===[ \t]*$/gm;

function inline(line: string): Child[] {
  const out: Child[] = [];
  let at = 0;
  for (const m of line.matchAll(/`([^`\n]+)`|\*\*([^*\n]+)\*\*/g)) {
    const start = m.index ?? 0;
    if (start > at) out.push(line.slice(at, start));
    out.push(m[1] !== undefined ? <code class="bcb-ic">{m[1]}</code> : <b>{m[2]}</b>);
    at = start + m[0].length;
  }
  if (at < line.length) out.push(line.slice(at));
  return out;
}

function plain(text: string): Child[] {
  const out: Child[] = [];
  text.split("\n").forEach((line, i) => {
    if (i > 0) out.push("\n");
    const h1 = /^#\s+(.*)$/.exec(line);
    const h2 = /^#{2,4}\s+(.*)$/.exec(line);
    if (h1 !== null) out.push(<span class="bcb-h1">{inline(h1[1] ?? "")}</span>);
    else if (h2 !== null) out.push(<span class="bcb-h2">{inline(h2[1] ?? "")}</span>);
    else out.push(...inline(line));
  });
  return out;
}

// A line naming the zip that holds all of an answer's files (LNP40): === ZIP: name.zip ===
const ZIP_LINE = /^[ \t]*===[ \t]*ZIP[ \t]*:[ \t]*([^=\n]+?)[ \t]*===[ \t]*$/im;
const ZIP_LINES = /^[ \t]*===[ \t]*ZIP[ \t]*:[^=\n]*===[ \t]*\n?/gim;

export function zipName(raw: string): string {
  const base = raw
    .trim()
    .replace(/\.zip$/i, "")
    .replace(/[^\p{L}\p{N} ._-]+/gu, "-")
    .replace(/^[ .-]+|[ .-]+$/g, "")
    .slice(0, 80);
  return `${base || "bcb-files"}.zip`;
}

export function formatted(said: string): Child[] {
  const out: Child[] = [];
  const zip = zipName(ZIP_LINE.exec(said)?.[1] ?? "");
  const text = said.replace(ZIP_LINES, "");
  const files = [...text.matchAll(BLOCKS)].filter((m) => m[2] !== undefined).length;
  let filed = 0;
  let at = 0;
  for (const m of text.matchAll(BLOCKS)) {
    const start = m.index ?? 0;
    out.push(...plain(text.slice(at, start).replace(/\n$/, "")));
    if (m[2] !== undefined) {
      const name = m[2].trim().slice(0, 120);
      out.push(
        <div class="bcb-filecard">
          <span>
            {"\u{1F4C4}"} {name}
          </span>
          <button type="button" class="bcb-small-btn" data-download={name}>
            Download
          </button>
          <pre hidden>{m[3] ?? ""}</pre>
        </div>,
      );
      // Two or more files: one button saves them all as one zip, so people download 1 thing.
      filed++;
      if (files >= 2 && filed === files)
        out.push(
          <div class="bcb-zipcard">
            <span>
              {"\u{1F4E6}"} All {files} files in one zip: {zip}
            </span>
            <button type="button" class="bcb-small-btn" data-zip={zip}>
              Download all
            </button>
          </div>,
        );
    } else
      out.push(
        <div class="bcb-code">
          <button type="button" class="bcb-small-btn" data-copy-box="yes">
            Copy
          </button>
          <pre>{(m[1] ?? "").replace(/\n$/, "")}</pre>
        </div>,
      );
    at = start + m[0].length;
    if (text[at] === "\n") at++;
  }
  out.push(...plain(text.slice(at)));
  return out;
}

// ---- LNP36b: chat types (Thread, Normal, Symposium) and effort, as in the Nexus BCB ----

// A thread: the three every BCB has (key is the pin) and ones the person started (key t- and
// its id). A chat is a session of a thread when its pin or of_thread holds that key.
export type BcbThread = { key: string; title: string; about: string; code: string };

export const SYMP = "symp";

export function codeOf(title: string, taken: Set<string>): string {
  const base =
    title
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "")
      .slice(0, 12) || "THREAD";
  let code = base;
  for (let i = 2; taken.has(code); i++) code = `${base}${i}`;
  taken.add(code);
  return code;
}

export async function bcbThreads(db: Database, personId: string): Promise<BcbThread[]> {
  const own = await db.sql<{ id: string; title: string; about: string }[]>`
    select id, title, about from assistants_bcb_threads where person_id = ${personId} order by at`;
  const taken = new Set<string>();
  const built = [
    { key: "interests", code: "INTERESTS" },
    { key: "needpedia", code: "NEEDPEDIA" },
    { key: "own-systems", code: "OWNSYSTEMS" },
  ];
  for (const b of built) taken.add(b.code);
  return [
    ...PINS.map((p, i) => ({
      key: p.pin,
      title: p.title,
      about: PIN_PURPOSE[p.pin],
      code: built[i]?.code ?? "THREAD",
    })),
    ...own.map((t) => ({
      key: `t-${t.id}`,
      title: t.title,
      about:
        t.about === "" ? `This thread is about: ${t.title}.` : `This thread is about: ${t.about}`,
      code: codeOf(t.title, taken),
    })),
  ];
}

// The thread a chat belongs to ("" for a normal chat or a symposium).
export function threadKeyOf(t: { pin: string; of_thread: string }): string {
  return t.pin !== "" ? t.pin : t.of_thread;
}

// What a later session of a thread is told: the thread's purpose, and what was said near the end
// of its earlier sessions (like the Nexus threads' notes carrying from session to session).
export async function threadBrief(
  db: Database,
  personId: string,
  key: string,
  chatId: string,
): Promise<{ purpose: string; reads: Read[] }> {
  const all = await bcbThreads(db, personId);
  const t = all.find((x) => x.key === key);
  if (t === undefined) return { purpose: "", reads: [] };
  const rows = await db.sql<{ role: string; body: string; title: string }[]>`
    select m.role, m.body, c.title from assistants_messages m
      inner join assistants_threads c on c.id = m.thread_id
    where c.person_id = ${personId} and c.assistant = ${BCB} and c.id <> ${chatId}
      and (c.pin = ${key} or c.of_thread = ${key}) and not m.junk
    order by m.at desc, m.n desc limit 12`;
  const reads: Read[] = [];
  if (rows.length > 0)
    reads.push({
      key: `thread-${key}`,
      title: `Earlier sessions of the thread ${t.title}`,
      body: rows
        .reverse()
        .map((r) => `${r.role === "user" ? "They said" : "You said"}: ${r.body.slice(0, 700)}`)
        .join("\n")
        .slice(-5000),
    });
  return { purpose: `\n\nThis chat is a session of their thread ${t.title}. ${t.about}`, reads };
}

// Effort (the Nexus BCB's gauge button): which AI answers and how many more answers one message
// may take when it peeks back or reads on.
export type Effort = "fast" | "medium" | "high" | "max";
export const EFFORTS: { name: Effort; label: string; says: string }[] = [
  { name: "fast", label: "Fast", says: "quick AI, fewest extra reads" },
  { name: "medium", label: "Med", says: "quick AI, deep AI when needed" },
  { name: "high", label: "High", says: "deep AI, costs more" },
  { name: "max", label: "Max", says: "deep AI, reads the most" },
];

export function effortOf(s: string): Effort {
  return s === "fast" || s === "high" || s === "max" ? s : "medium";
}

// Rounds: how many more answers one message may take when it peeks back or reads on.
export function effortRounds(e: Effort): number {
  return e === "fast" ? 2 : e === "medium" ? 4 : e === "high" ? 8 : 15;
}

// Symposium (the Nexus BCB's third chat type): Composer runs a group chat and asks fresh copies
// of the person's threads; a copy may start one side talk with another copy; Wrap up has each
// copy write a note for its real thread, and Save puts the notes in those threads.
export const SY_ASK =
  /^[ \t]*===[ \t]*(?:ASK|TO)(?:[ \t]+THREADS?)?[ \t]*:[ \t]*([^=\n]+?)[ \t]*===[ \t]*\n([\s\S]*?)\n[ \t]*===[ \t]*END[ \t]*===/gim;
export const SY_TALK =
  /^[ \t]*===[ \t]*TALK WITH[ \t]*:[ \t]*([A-Za-z0-9]+)[ \t]*===[ \t]*\n([\s\S]*?)\n[ \t]*===[ \t]*END[ \t]*===/im;
export const TALK_DONE = /^[ \t]*===[ \t]*TALK DONE[ \t]*===[ \t]*$/im;
export const SY_ROUNDS = 4;
export const SY_TALK_TURNS = 4;

export const COMPOSER = "Composer";
export const NOTES_WHO = "notes";
export const NOTE_WHO = "note";

function threadList(all: BcbThread[]): string {
  return all.map((t) => `${t.code} (${t.title})`).join(", ");
}

export function composerSystem(all: BcbThread[]): string {
  return [
    "You are Composer, the coordinator of a symposium: a side quest where fresh copies of this",
    "person's BCB threads talk together. The person and every thread copy see the group chat.",
    "To put a question to thread copies, write a block, each marker on its own line:",
    "===ASK: INTERESTS, NEEDPEDIA===",
    "The question, complete and plain.",
    "===END===",
    "Write ALL instead of names to ask every thread. Ask every thread that could plausibly help,",
    "and skip ones clearly unrelated. When their answers are in, either ask follow-up questions",
    "with new blocks, or write the person a clear, plain summary with no block: that ends the",
    "round and waits for them. Do not ask again what was already answered.",
    `Thread copies you can ask: ${threadList(all)}.`,
    "",
    ...SAFETY.slice(0, SAFETY.indexOf("")),
  ].join("\n");
}

export function copySystem(t: BcbThread, all: BcbThread[], knows: string): string {
  return [
    `You are a fresh side-quest copy of this person's BCB thread ${t.title}, in a symposium.`,
    `${t.about} Nothing here is a session of your thread. Composer, the coordinator, asks`,
    "questions in a group chat that the person and every copy see.",
    "Answer what you were asked from what your thread knows: plain, complete, short where you",
    "can. If your thread has nothing useful to add, write only: Nothing to add.",
    "If one other thread copy could fill a gap, you may start one side talk with it by adding",
    "this block, each marker on its own line:",
    "===TALK WITH: NEEDPEDIA===",
    "Your question for it.",
    "===END===",
    `Thread copies: ${threadList(all.filter((x) => x.key !== t.key))}.`,
    "",
    `What your thread knows (its latest messages):\n${knows === "" ? "Nothing yet." : knows}`,
    "",
    ...SAFETY.slice(0, SAFETY.indexOf("")),
  ].join("\n");
}

// What a thread copy starts from: the end of its thread's newest sessions.
export async function threadKnows(db: Database, personId: string, key: string): Promise<string> {
  const rows = await db.sql<{ role: string; body: string }[]>`
    select m.role, m.body from assistants_messages m
      inner join assistants_threads c on c.id = m.thread_id
    where c.person_id = ${personId} and c.assistant = ${BCB}
      and (c.pin = ${key} or c.of_thread = ${key}) and not m.junk
    order by m.at desc, m.n desc limit 12`;
  return rows
    .reverse()
    .map((r) => `${r.role === "user" ? "They said" : "You said"}: ${r.body.slice(0, 600)}`)
    .join("\n")
    .slice(-5000);
}

export type SyLine = { role: string; who: string; body: string };

export function transcript(lines: SyLine[]): string {
  return lines
    .map((m) =>
      m.role === "user"
        ? `THE PERSON: ${m.body}`
        : m.who === COMPOSER
          ? `COMPOSER: ${m.body}`
          : m.who === NOTE_WHO || m.who === NOTES_WHO
            ? `(${m.body.slice(0, 300)})`
            : `${m.who}: ${m.body}`,
    )
    .join("\n\n")
    .slice(-24000);
}

// The questions Composer put to the copies: each thread's code with what it was asked.
export function asksOf(answer: string, all: BcbThread[]): Map<string, string> {
  const out = new Map<string, string>();
  const codes = new Set(all.map((t) => t.code));
  for (const m of answer.matchAll(SY_ASK)) {
    const raw = (m[1] ?? "").trim().toUpperCase();
    const to = ["ALL", "EVERYONE", "ALL THREADS", "EVERY THREAD"].includes(raw)
      ? [...codes]
      : raw.split(/[,\s]+/).filter((x) => codes.has(x));
    for (const c of to)
      out.set(c, `${out.has(c) ? `${out.get(c) ?? ""}\n\n` : ""}${(m[2] ?? "").trim()}`);
  }
  return out;
}

// Composer's blocks drawn for people: "Asked NEEDPEDIA: question".
export function shownSymp(body: string): string {
  return body
    .replace(SY_ASK, (_m, to: string, q: string) => `[Asked ${to.trim()}]\n${q.trim()}`)
    .replace(
      new RegExp(SY_TALK.source, "gim"),
      (_m, to: string, q: string) => `[Side talk with ${to}]\n${q.trim()}`,
    )
    .trim();
}

// Wrap-up notes are kept as one message: a FOR line per thread, then its note.
export function notesText(notes: Map<string, string>): string {
  return [...notes].map(([code, note]) => `=== FOR: ${code} ===\n${note}`).join("\n\n");
}

export function notesOf(body: string): Map<string, string> {
  const out = new Map<string, string>();
  const parts = body.split(/^=== FOR: ([A-Z0-9]+) ===$/m);
  for (let i = 1; i + 1 < parts.length; i += 2)
    out.set(parts[i] ?? "", (parts[i + 1] ?? "").trim());
  return out;
}
