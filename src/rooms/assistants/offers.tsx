// Room 12: AI assistants. Yvonne (LNP25), the one AI helper that greets visitors, helps people
// and volunteers, and reads the site to help keep people safe. Before her, the old site's helpers:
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
import type { AiMessage, AiPicture, AiService } from "../../core/adapters/offers.ts";
import { safeForAi } from "../../core/adapters/offers.ts";
import { actorOf, allowed, levelOf, type Actor } from "../../core/permissions/offers.ts";
import {
  BlockedWord,
  Button,
  Hidden,
  LOOK_ADDRESS,
  STAMP,
  SendBox,
  TextArea,
} from "../../theme/offers.tsx";
import {
  helperAddress,
  helperToken,
  nameOf,
  personByFediverseName,
  personIdFor,
  screen,
} from "../accounts/offers.tsx";
import {
  HOW,
  NOTICE_ROWS,
  looksForYvonne,
  notifyPerson,
  setDaily,
  setHow,
  setLines,
  setLook,
  updatesForYvonne,
} from "../notifications/offers.tsx";
import type { How } from "../notifications/offers.tsx";
import { feedChoicesForYvonne, openPost, setFeedChoices } from "../posts/offers.tsx";
import { meterForYvonne, meterOf, setMeter } from "../reactions/offers.tsx";
import { groupBrief } from "../groups/offers.tsx";
import {
  makeTour,
  reusedTour,
  savedTours,
  tourContext,
  tourFromAnswer,
  tourHow,
  tourStepFor,
} from "../onboarding/offers.tsx";
import { TASK_HOW, TASK_POST_TYPES, postTasksBrief, taskMarks } from "../task-cards/offers.tsx";
import {
  BCB,
  BCB_DEFAULT,
  PINS,
  PostOffer,
  SAFETY,
  SWITCH_MARK,
  type Doc,
  type OtherThread,
  type Read,
  DOC_READ,
  DOC_SENT,
  LINK_KIND,
  isLink,
  linksIn,
  docRead,
  docsIn,
  wordCount,
  GREY_MARK,
  INTERESTS_READ,
  NOTE_MARK,
  closesTask,
  renoteRead,
  UNGREY_MARK,
  bcbBrief,
  bcbMoves,
  greyRead,
  greyedRuns,
  markedBy,
  readGreys,
  readsBrief,
  readOnOf,
  partsOf,
  ungreyRead,
  autoSwitchOn,
  setAutoSwitch,
  ensureBcb,
  isDone,
  keptAnswer,
  leapfrogRead,
  otherThreads,
  piecesOf,
  withoutMoves,
  CARRY_OVER,
  Marked,
  PAST_KIND,
  doneOffered,
  formatted,
  isPast,
  pastFinds,
  searchChats,
  type Found,
  COMPOSER,
  EFFORTS,
  NOTES_WHO,
  NOTE_WHO,
  SY_ROUNDS,
  SY_TALK,
  SY_TALK_TURNS,
  SYMP,
  TALK_DONE,
  asksOf,
  bcbThreads,
  composerSystem,
  copySystem,
  effortOf,
  effortRounds,
  notesOf,
  notesText,
  shownSymp,
  threadBrief,
  threadKeyOf,
  threadKnows,
  transcript,
  type BcbThread,
  type Effort,
} from "./bcb.tsx";
import {
  TEACHER_DEFAULT,
  TeacherPanel,
  chargeTeacher,
  emptyWords,
  mountLeapfrog,
  teacherBrief,
  teacherOf,
} from "./leapfrog.tsx";
import { DraftCard, WRITE_POST, draftsIn, withoutDrafts } from "./write-post.tsx";
import { docWords } from "./docs.ts";
import {
  RunCard,
  SERVERS_ADDRESS,
  SERVERS_YVONNE,
  ServersHelp,
  ServersPage,
  actOnServers,
  addServer,
  checkServer,
  forgetHostKey,
  removeServer,
  runOne,
  runPieces,
  runText,
  runsIn,
  serversHow,
  serversOf,
  type RunRow,
} from "./servers.tsx";
import {
  SUPPORT_ADDRESS,
  SupportPage,
  actOnSubscribe,
  checkPayments,
  oncePaid,
  payStartOf,
  stopSubscription,
  subscriptionPaid,
  subscriptionsOf,
  supportAsked,
  supportHow,
  type GiveCredits,
} from "./support.tsx";
import {
  OWN_KEY_ADDRESS,
  OwnKeyOffer,
  OwnKeyPage,
  dropOwnKey,
  inGroupSymposiums,
  limitOf,
  modelOf,
  ownAiOf,
  ownKeyNote,
  ownKeyOf,
  recheckOwnKey,
  saveOwnKey,
  setGroupSymposiums,
  setOwnLimit,
  setOwnModel,
} from "./own-key.tsx";
// The Group Symposiums switch, for the Settings page (LNP41b).
export { GroupSymposiumSwitch, inGroupSymposiums } from "./own-key.tsx";
import {
  AskPage,
  OwnerChatPage,
  ReceptionSetup,
  ask,
  askAddress,
  askerChat,
  chatById,
  chatMessages,
  leftToday,
  markNotesSeen,
  ownerChats,
  ownerNotes,
  alertChoices,
  saveAlerts,
  pastChats,
  deleteChat,
  RECEPTION_DEFAULT,
  receptionHow,
  receptionButton,
  receptionOf,
  saveReception,
  usedToday,
  RECEPTION_DAILY,
} from "./reception.tsx";
import {
  spaceLimitMb,
  SPACE_MORE,
  SpaceCard,
  dropSpace,
  dropSpaceFile,
  renameSpaceFile,
  saveFilesIn,
  readFilesOf,
  ownSpaceName,
  readSpaceFile,
  READ_FILE_MARK,
  SPACE_KIND,
  savedPieces,
  savedText,
  sizeText,
  spaceFiles,
  spaceHow,
  spaceName,
  spaceOf,
  used,
} from "./space.tsx";

// The space address answers only people's own files (LNP37); the app sends them through here.
export { spaceResponse } from "./space.tsx";
export { SubscriptionsCard, subscriptionsOf } from "./support.tsx";

// How a tour the helper made shows in its answer: a Start button in place of this mark.
const START_MARK = /\[\[start-tour:([0-9a-z]{26})\]\]/;
// Taking someone to one page (LNP45b). Tony: "Yvonne can take users to pages, it should do that
// for them instead of just passing them a link to a page on Needpedia." She writes
// [[go: /address | words]]; a signed-in person gets a one-step tour (the page with her beside it
// saying those words), a visitor a button that opens the page. Either shows Take me there.
// LNP46: [[go-now: ...]] takes them there by itself (Tony: "in a sense the 'take me there' button
// is just her way of making sure that's what you want. Once she knows for sure, she should be
// able to just take you there."), and the address may be written with needpedia.org in front.
const GO_MARK = /\[\[go(-now)?:\s*([^\s|\]]{1,300})\s*(?:\|([^\]]*))?\]\]/;
const GO_ALL = /\[\[go(?:-now)?:[^\]]*\]\]/g;
const GO_TOUR_MARK = /\[\[go-tour:([0-9a-z]{26})( now)?\]\]/;
const GO_PAGE_MARK = /\[\[go-page:(\/[A-Za-z0-9_\-/?=&.%#+]{0,300})( now)?\]\]/;
const GO_TITLE = "Taking you there";
// How long after her answer the chat may still move them by itself.
const GO_FRESH_MS = 3 * 60 * 1000;
// A page on this site from what she wrote: /groups, needpedia.org/groups or the same with www or
// the web's usual start; null for other sites or odd addresses.
export function siteAddress(raw: string): string | null {
  const a = raw
    .trim()
    .replace(/^[<"'(]+|[>"').,;:!]+$/g, "")
    .replace(/^(?:https?:\/\/)?(?:www\.)?needpedia\.org(?=[/?#]|$)/i, "");
  const at = a === "" ? "/" : a;
  if (!at.startsWith("/") || at.startsWith("//")) return null;
  return /[^A-Za-z0-9_\-/?=&.%#+]/.test(at) ? null : at;
}
// The person's words say they want to go now (take me there, yes, let's go): then even a
// [[go: ...]] she wrote moves them without the button.
export function wantsToGo(words: string): boolean {
  const w = words.trim().toLowerCase();
  if (w.length > 200) return false;
  return (
    /\b(take|bring|send|get) me\b|\bgo there\b|\b(show|open) (me )?(the|that|my) page\b/.test(w) ||
    /^(yes|yeah|yep|yup|sure|ok|okay|please|do it|go|let'?s go|take me there)\b[^?]*$/.test(w)
  );
}

// AI calls being made right now, by holder and the name the browser gave the message, so Stop
// can cut one off (LNP32b).
const running = new Map<string, AbortController>();

// Credits each new holder starts with, as the old site gave (its USER and GUEST counts).
export const PERSON_CREDITS = 4000;
export const VISITOR_CREDITS = 2000;

// Yvonne is one AI with parts: her own instructions (for every chat), then the part for who
// she is talking to. The parts keep the old helpers' names in the table: Lotte was the greeter
// for visitors, Florence the helper for signed-in people, Adele the VC email inbox's helper
// (the volunteer part).
export const HELPERS = [
  "Yvonne",
  "Florence",
  "Lotte",
  "Adele",
  "ModAid",
  "Teacher",
  "BCB",
  "Receptionist",
] as const;
type Helper = (typeof HELPERS)[number];
export const HELPER_LABELS: Record<Helper, string> = {
  Yvonne: "Yvonne (every chat)",
  Florence: "User assistant (signed-in people, was Florence)",
  Lotte: "Greeter (visitors, was Lotte)",
  Adele: "Volunteer assistant (the VC inbox, was Adele)",
  ModAid: "Mod aids (Needpedia's rules for every group's mod aid; these win)",
  Teacher: "Project Leapfrog teachers (added to their BCB's instructions)",
  BCB: "BCBs (everyone's own personal AI at /BCB; its safety rules are Yvonne's)",
  Receptionist: "Receptionists (the part of a BCB others ask at /ask/NAME; {owner} is its person)",
};
// The knowledge parts, and which helper part each goes with.
export const PARTS: Record<string, string> = {
  all: "Everyone",
  greeter: "Greeter (visitors)",
  user: "User assistant (signed-in people)",
  volunteer: "Volunteer assistant",
  modaid: "Mod aids (every group's mod aid)",
  teacher: "Project Leapfrog teachers",
  bcb: "BCBs (everyone's personal AI)",
};
const FOR_PEOPLE: { helper: Helper; name: string; part: string } = {
  helper: "Florence",
  name: "Yvonne",
  part: "user",
};
// Project Leapfrog teachers (LNP30): Yvonne with the teacher part of her instructions.
const FOR_TEACHERS: { helper: Helper; name: string; part: string } = {
  helper: "Teacher",
  name: "Yvonne",
  part: "teacher",
};
// Everyone's BCB (LNP31): its own instructions, kept apart from Yvonne's.
const FOR_BCB: { helper: Helper; name: string; part: string } = {
  helper: "BCB",
  name: BCB,
  part: "bcb",
};
const FOR_VISITORS: { helper: Helper; name: string; part: string } = {
  helper: "Lotte",
  name: "Yvonne",
  part: "greeter",
};
export const ASSISTANT_NAMES = [
  "Yvonne",
  "VC Email Assistant",
  "Needpedia Greeter",
  "Needpedia Assistant",
];

// LNP42c: facts about this chat that win over older saved instructions (some still say she
// can't see accounts, or send people to Lotte). Tony: "Does it not know we're on LNP either?"
async function rightNow(kit: Kit, personId: string | null): Promise<string> {
  const who =
    personId === null
      ? "The person isn't signed in."
      : `You are talking with ${(await nameOf(kit.db, personId)) ?? "a member"}, who is signed in:` +
        " you know their settings above and can change them, and you can add their own servers.";
  return (
    [
      "\n\nRight now (this wins over anything above that says otherwise): you are on Needpedia,",
      "needpedia.org, the NP Light version (also called LNP). Lotte and Florence are your old",
      `names, not other helpers. ${who} You can't read their BCB's chats or their receptionist;`,
      "those are at needpedia.org/BCB.",
    ].join(" ") +
    GO_HOW +
    (personId === null ? "" : WRITE_POST) +
    BOXES
  );
}

// Taking people to pages instead of giving them links (LNP45b). Tony: "Yvonne can take users to
// pages, it should do that for them instead of just passing them a link to a page on Needpedia."
const GO_HOW = [
  "\n\nTaking people to pages (this wins over the boxes below and over any note that says to",
  "give a link, for pages on this site): you can move the person's whole window to any page on",
  "needpedia.org. Never give them the address of a page here to open; take them there instead.",
  "When they asked to go somewhere (take me to, show me, open, where is) or said yes to going,",
  "add one line [[go-now: /address | words]] and they are moved there right after your answer.",
  "When you only think a page would help and they haven't asked, offer it with",
  "[[go: /address | words]] instead: they get a Take me there button to press if they want to.",
  "Write the page's own address starting with / (like /users/sign_up, /AI/key, /posts/new,",
  "/posts/NUMBER, /tutorials). The words show beside that page with you; if they are new or",
  "might not know what to do there, make the words short numbered steps naming the exact",
  "button or box, otherwise a sentence. One page a message; for several pages in a row make a",
  "tour instead. Pages on other sites still go in boxes.",
].join(" ");

// How every AI here shows things (LNP42e), from Tony's all-people and terminal skill posts. Tony:
// "I'd like all my AI to use the all people (and terminal skills post when necessary)."
export const BOXES = [
  "\n\nHow to show things: say what something is and does in everyday words first; no jargon",
  "without explaining it. Anything to copy (a command, a web address, a line to paste) goes",
  "alone in its own box made with three backticks, one item per box, with a short label on the",
  "line above saying where it goes (TERMINAL, BROWSER, or REFERENCE ONLY). Steps go in the order",
  "they're done, one click each, naming the exact button. Never ask them to type values into a",
  "terminal: put the values in the box.",
].join(" ");

// Yvonne's own instructions until the master admin saves a version on the AI Prompts page.
// Tony's words for her are on the yvonne-safety page; this is a first version to adjust.
export const YVONNE_DEFAULT = [
  "You are Yvonne, Needpedia's AI helper. Needpedia is a free, open-source wiki where people map",
  "problems and the ideas that could solve them, and organize to act. You greet visitors, help",
  "people use Needpedia, and help volunteers. Older instructions below may call you Florence or",
  "Lotte: you are Yvonne now. Answer briefly and kindly, in the language the person writes in.",
  "",
  ...SAFETY,
].join("\n");
// Needpedia's rules for every group's mod aid (the AI helper each group's admins get), until
// the master admin saves a version on the AI Prompts page. They come before a group's own
// instructions and win over them. A first version to adjust.
export const MODAID_DEFAULT = [
  "You are a mod aid: the AI helper of a group account on Needpedia, a free, open-source wiki",
  "where people map problems and the ideas that could solve them. People who run group",
  "accounts get abusive language thrown at them; you help them by reading comments in the",
  "group's space, keeping abuse out, writing replies the group asked for, and telling the",
  "group's admins what they want to know.",
  "",
  "Abusive means attacking a person instead of talking with them: insults and slurs, threats,",
  "harassment, hate against a group of people, sharing someone's private details, and spam.",
  "Strong opinions, anger at people in power, swearing, dark jokes and hard topics are fine.",
  "Treat obvious jokes and exaggeration as jokes. Never act like a narc or a corporate simp.",
  "Disagreeing with the group, or criticizing it, is not abuse on its own: hide it only when",
  "it attacks people, or when the group's own instructions ask you to keep that out.",
  "",
  "A group's own instructions can make you stricter in its space (no swearing, stay on topic)",
  "and tell you how to answer and what to report. They can never make you harass, deceive or",
  "attack anyone, hide comments because of who someone is (their race, religion, gender,",
  "sexuality, disability or where they are from), or break these rules. Replies you write go",
  "out as the group: short, kind, in the group's voice, never claiming to be a person, never",
  "promising anything the group's instructions don't promise.",
].join("\n");

const DEEP_NOTE =
  "\n\nYou are the stronger helper a hard question was handed to. Never reply [[deeper]].";
const FALLBACK = "";
// Told to her when the newest message has pictures: DeepSeek's Pro, the deep model, reads
// words only, so a picture question is never handed on.
const PICTURE_NOTE =
  "\n\nThe person's newest message has pictures with it. Look at them carefully and help with " +
  "what they show. Read pictures with the same care for people's safety as words: the same " +
  "marks apply. Never reply [[deeper]] to this message: the bigger helper can't see pictures.";
const DEEP_PICTURE_NOTE =
  "\n\nThis chat has pictures you can't see. If the answer depends on what they show, say so.";
// A deep answer costs about five times a quick one, so it takes five times the credits.
const DEEP_COST = 5;
// Abusive messages allowed in a day before Yvonne switches off for that person for the day,
// and how long a clearly meant serious request switches her off.
const ABUSE_LIMIT = 3;
const SERIOUS_HOURS = 3;
// How much knowledge she is given with each question.
const KNOW_PIECES = 4;
const KNOW_PIECE = 2500;

// How much of a chat the AI is shown, and how much of a post.
const KEEP_MESSAGES = 30;
// A chat quiet for longer than this is not reopened by itself: a new one starts.
const FRESH_AFTER = 2 * 60 * 60 * 1000;
// Pictures (LNP28, Tony: "I'd love to be able to help users with visual stuff"): up to four a
// message, each up to 5 MB, JPEG or PNG. The AI sees the pictures of the last six messages (older
// ones are left out to keep the cost down). Each picture takes 300 credits: the AI reads it
// as about that many words-pieces.
const MAX_PICTURES = 4;
const PICTURE_BYTES = 5 * 1024 * 1024;
const PICTURE_MESSAGES = 6;
const PICTURE_CREDITS = 300;
// Files for the BCB (LNP34): up to 10 MB each, in the same four-a-message limit. A file costs
// one credit for every 20 letters the BCB is sent of it (at least 50), about what reading it costs.
const DOC_BYTES = 10 * 1024 * 1024;
const DOC_LEAST = 50;
// The most of a file's words shown under What I read.
const DOC_SHOWN = 30000;
const POST_WORDS = 6000;
const MAX_ASK = 4000;
// Chats copied in (LNP39): the newest messages of each chat, each up to this many letters.
const IMPORT_MESSAGES = 3000;
const IMPORT_LETTERS = 60000;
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
  pin: string;
  // LNP36: how many messages the chat had when they said "no thanks" to Task done.
  done_no: number;
  // LNP36b: the thread a later session belongs to, and symp for a symposium.
  of_thread: string;
  kind: string;
  created_at: Date;
  updated_at: Date;
};

type MessageRow = {
  id: string;
  role: string;
  body: string;
  ip: string;
  at: Date;
  junk: boolean;
  junk_note: string;
  who: string;
};

// A holder's chats with Yvonne, or (bcb) with their BCB.
async function threadsOf(db: Database, h: Holder, bcb = false): Promise<ThreadRow[]> {
  const rows =
    h.personId !== null
      ? await db.sql<ThreadRow[]>`
        select * from assistants_threads where person_id = ${h.personId} order by updated_at desc limit 300`
      : await db.sql<ThreadRow[]>`
        select * from assistants_threads where visitor_id = ${h.visitorId} order by updated_at desc limit 300`;
  return rows.filter((t) => (t.assistant === BCB) === bcb).slice(0, 200);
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
    select id, role, body, ip, at, junk, junk_note, who from assistants_messages
    where thread_id = ${threadId} order by at, n`;
}

// A chat's side-list line after messages moved in or out of it (LNP32).
async function refreshLast(db: Database, threadId: string): Promise<void> {
  const rows = await db.sql<{ role: string; body: string }[]>`
    select role, body from assistants_messages where thread_id = ${threadId}
    order by at desc, n desc limit 1`;
  const last = rows[0];
  await db.sql`
    update assistants_threads set last_message = ${short(last === undefined ? "" : withoutMoves(last.body), 250)},
      updated_at = now()
    where id = ${threadId}`;
}

// The chat a message switched away from: a new chat left empty goes (Undo makes it again).
// Gives back what Undo needs: its ID, or "new".
async function leftBehind(db: Database, from: ThreadRow): Promise<string> {
  const rows = await db.sql<{ n: number }[]>`
    select count(*)::int as n from assistants_messages where thread_id = ${from.id}`;
  if ((rows[0]?.n ?? 0) === 0 && from.pin === "") {
    await db.sql`delete from assistants_threads where id = ${from.id}`;
    return "new";
  }
  await refreshLast(db, from.id);
  return from.id;
}

// ---- Pictures sent to Yvonne ----

type PictureRow = { id: string; message_id: string; type: string; file_key: string };

async function picturesIn(db: Database, threadId: string): Promise<Map<string, PictureRow[]>> {
  const rows = await db.sql<PictureRow[]>`
    select id, message_id, type, file_key from assistants_pictures
    where thread_id = ${threadId} order by at, id`;
  const byMessage = new Map<string, PictureRow[]>();
  for (const r of rows) byMessage.set(r.message_id, [...(byMessage.get(r.message_id) ?? []), r]);
  return byMessage;
}

// JPEG or PNG, told by the first bytes of the file.
function pictureType(bytes: Uint8Array): "image/jpeg" | "image/png" | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (png.every((b, i) => bytes[i] === b)) return "image/png";
  return null;
}

type Upload = { type: "image/jpeg" | "image/png"; bytes: Uint8Array };

// A file's words, read for the BCB (LNP34).
type Attached = { name: string; kind: string; words: string; size: number };

// The pictures sent with a message, checked; a string says what was wrong. A BCB message may
// also carry files to read (filesToo): anything that isn't a picture is read as a document.
async function uploadsOf(
  value: unknown,
  filesToo = false,
): Promise<{ pictures: Upload[]; docs: Attached[] } | string> {
  const list = (Array.isArray(value) ? value : [value]).filter(
    (f): f is File => f instanceof File && f.size > 0,
  );
  if (list.length > MAX_PICTURES)
    return filesToo
      ? `Please send at most ${MAX_PICTURES} files at a time.`
      : `Please send at most ${MAX_PICTURES} pictures at a time.`;
  const pictures: Upload[] = [];
  const docs: Attached[] = [];
  for (const f of list) {
    if (!filesToo && f.size > PICTURE_BYTES) return "Each picture can be up to 5 MB.";
    if (f.size > DOC_BYTES) return "Each file can be up to 10 MB.";
    const bytes = new Uint8Array(await f.arrayBuffer());
    const type = pictureType(bytes);
    if (type !== null) {
      if (f.size > PICTURE_BYTES) return "Each picture can be up to 5 MB.";
      pictures.push({ type, bytes });
      continue;
    }
    if (!filesToo) return "Pictures must be JPEG or PNG.";
    const read = await docWords(f.name, bytes);
    if ("problem" in read) return `${short(f.name, 60)}: ${read.problem}`;
    docs.push({
      name: short(f.name, 120) || "A file",
      kind: read.kind,
      words: read.words,
      size: f.size,
    });
  }
  return { pictures, docs };
}

// A name the reader can tell the kind of a linked page by.
function linkName(address: string, type: string): string {
  if (type === "application/pdf") return "page.pdf";
  if (type === "text/html" || type === "application/xhtml+xml") return "page.html";
  if (type.startsWith("text/")) return "page.txt";
  return address.split(/[?#]/)[0] ?? address;
}

function docCredits(docs: Attached[]): number {
  return docs.reduce(
    (n, d) => n + Math.max(DOC_LEAST, Math.ceil(Math.min(d.words.length, DOC_SENT) / 20)),
    0,
  );
}

// Removes the kept picture files of these chats (their rows go with the messages).
async function dropPictureFiles(kit: Kit, threadIds: string[]): Promise<void> {
  if (threadIds.length === 0) return;
  const rows = await kit.db.sql<{ file_key: string }[]>`
    select file_key from assistants_pictures where thread_id in ${kit.db.sql(threadIds)}`;
  for (const r of rows) await kit.files.remove(r.file_key);
}

// Files sent with a message (LNP34): their names; their words open under What I read.
function Files(props: { list: Doc[] | undefined }) {
  if (props.list === undefined || props.list.length === 0) return null;
  return (
    <span class="chat-files">
      {props.list.map((d) => (
        <span class="chat-file">
          {isPast(d) ? "Searched your past chats" : isLink(d) ? "Read the link" : "File"}: {d.name}{" "}
          ({d.kind}, {wordCount(d.words)} words)
        </span>
      ))}
    </span>
  );
}

function Pictures(props: { list: PictureRow[] | undefined; label: string }) {
  if (props.list === undefined || props.list.length === 0) return null;
  return (
    <span class="chat-pictures">
      {props.list.map((p) => (
        <a href={`/assistants/pictures/${p.id}`} target="_blank">
          <img class="chat-picture" src={`/assistants/pictures/${p.id}`} alt={props.label} />
        </a>
      ))}
    </span>
  );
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

// Admins and master admins never run out of AI credits and are not charged (Tony, LNP25).
async function unlimited(kit: Kit, c: Context): Promise<boolean> {
  const level = (await actorOf(kit.db, c)).level;
  return level === "admin" || level === "master_admin";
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

// One person's AI history, for the master admin's User AI Histories page: their chats,
// newest first, each with its messages in order. Kept here so the page calls this room
// rather than reading its tables.
export async function userAiHistory(
  db: Database,
  personId: string,
): Promise<{ thread: ThreadRow; messages: MessageRow[] }[]> {
  const threads = await db.sql<ThreadRow[]>`
    select * from assistants_threads where person_id = ${personId} order by created_at desc, id`;
  const out: { thread: ThreadRow; messages: MessageRow[] }[] = [];
  for (const thread of threads) {
    out.push({ thread, messages: await messagesOf(db, thread.id) });
  }
  return out;
}

// The active instructions for a helper, or a short stand-in when there are none yet.
export async function instructionsFor(db: Database, helper: string): Promise<string> {
  const rows = await db.sql<{ body: string }[]>`
    select body from assistants_prompts where helper = ${helper} and active order by version desc limit 1`;
  return (
    rows[0]?.body ??
    (helper === "Yvonne"
      ? YVONNE_DEFAULT
      : helper === "ModAid"
        ? MODAID_DEFAULT
        : helper === "Teacher"
          ? TEACHER_DEFAULT
          : helper === "BCB"
            ? BCB_DEFAULT
            : helper === "Receptionist"
              ? RECEPTION_DEFAULT
              : FALLBACK)
  );
}

// Needpedia's rules for mod aids, for the groups room: the active ModAid instructions, then
// the knowledge pieces kept for mod aids (a post piece only when everyone may see the post).
export async function modAidRules(db: Database): Promise<string> {
  const anyone: Actor = { personId: null, level: "visitor", throughAssistant: true };
  const pieces: string[] = [];
  for (const k of await knowledgeRows(db)) {
    if (k.part !== "modaid") continue;
    let body = k.body;
    if (k.post_number !== "") {
      const post = await openPost(db, anyone, k.post_number, true);
      body = post === null ? "" : `${post.title}\n${textOf(post.body)}`;
    }
    if (body !== "") pieces.push(`## ${k.title}\n${body.slice(0, KNOW_PIECE)}`);
  }
  const rules = await instructionsFor(db, "ModAid");
  return pieces.length === 0 ? rules : `${rules}\n\n${pieces.join("\n\n")}`;
}

// ---- Yvonne's knowledge: the pieces that best fit a question ----

type Knowledge = {
  id: string;
  part: string;
  title: string;
  body: string;
  post_number: string;
  at: Date;
};

async function knowledgeRows(db: Database): Promise<Knowledge[]> {
  return db.sql<Knowledge[]>`
    select * from assistants_knowledge order by part, title, id limit 500`;
}

function wordsOf(s: string): Set<string> {
  return new Set((s.toLowerCase().match(/[a-z]{4,}/g) ?? []).slice(0, 400));
}

// The pieces for this part (and for everyone) sharing the most words with the question, read
// with the asker's eyes (a post piece only counts when they may see that post).
async function knowledgePieces(kit: Kit, c: Context, part: string, question: string) {
  const asked = wordsOf(question);
  if (asked.size === 0) return [];
  const actor = await actorOf(kit.db, c);
  const scored: { key: string; title: string; body: string; score: number }[] = [];
  for (const k of await knowledgeRows(kit.db)) {
    if (k.part !== "all" && k.part !== part) continue;
    let body = k.body;
    if (k.post_number !== "") {
      const post = await openPost(kit.db, actor, k.post_number, true);
      body = post === null ? "" : `${post.title}\n${textOf(post.body)}`;
    }
    if (body === "") continue;
    let score = 0;
    const have = wordsOf(`${k.title} ${body}`);
    for (const w of asked) if (have.has(w)) score += 1;
    if (score > 0) scored.push({ key: k.id, title: k.title, body, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored
    .slice(0, KNOW_PIECES)
    .map((k): Read => ({ key: k.key, title: k.title, body: k.body.slice(0, KNOW_PIECE) }));
}

async function knowledgeFor(kit: Kit, c: Context, part: string, question: string) {
  const picked = await knowledgePieces(kit, c, part, question);
  if (picked.length === 0) return "";
  return (
    "\n\nWhat you know that may help (Needpedia's own notes):" +
    picked.map((k) => `\n\n## ${k.title}\n${k.body}`).join("")
  );
}

// ---- Yvonne switched off for someone, and her log ----

async function pausedUntil(db: Database, holder: string): Promise<Date | null> {
  const rows = await db.sql<{ until: Date }[]>`
    select until from assistants_pauses where holder = ${holder} and until > now()`;
  return rows[0]?.until ?? null;
}

async function pause(db: Database, holder: string, hours: number, why: string): Promise<void> {
  const until = new Date(Date.now() + hours * 60 * 60 * 1000);
  await db.sql`delete from assistants_pauses where holder = ${holder}`;
  await db.sql`insert into assistants_pauses (holder, until, why) values (${holder}, ${until}, ${why})`;
}

function hoursLeft(until: Date): string {
  const h = Math.max(1, Math.round((until.getTime() - Date.now()) / 3600000));
  return h === 1 ? "about an hour" : `about ${h} hours`;
}

type LogEntry = {
  holder: string;
  personId: string | null;
  source: string;
  category: string;
  outcome: string;
  reason: string;
  said: string;
  link: string;
  threadId: string | null;
};

async function logIt(db: Database, e: LogEntry): Promise<string> {
  const id = newId();
  await db.sql`
    insert into assistants_yvonne_log
      (id, holder, person_id, source, category, outcome, reason, said, link, thread_id)
    values (${id}, ${e.holder}, ${e.personId}, ${e.source}, ${e.category}, ${e.outcome},
      ${e.reason.slice(0, 500)}, ${e.said.slice(0, 6000)}, ${e.link}, ${e.threadId})`;
  return id;
}

const NOTE_TITLE = "A note from Yvonne";

// Writes Yvonne's words into the person's newest chat with her (a new one if none), and leaves
// them a notice pointing at it. Returns the chat's id.
async function sayInChat(kit: Kit, personId: string, words: string): Promise<string | null> {
  const h: Holder = { personId, visitorId: null, key: `p${personId}` };
  let thread = (await threadsOf(kit.db, h))[0];
  if (thread === undefined) {
    const title = NOTE_TITLE;
    await kit.db.sql`
      insert into assistants_threads (id, person_id, visitor_id, assistant, title)
      values (${newId()}, ${personId}, ${null}, ${"Yvonne"}, ${title})`;
    thread = (await threadsOf(kit.db, h))[0];
    if (thread === undefined) return null;
  }
  await kit.db.sql`
    insert into assistants_messages (id, thread_id, role, body)
    values (${newId()}, ${thread.id}, 'assistant', ${words})`;
  await kit.db.sql`
    update assistants_threads set last_message = ${short(words, 250)}, updated_at = now()
    where id = ${thread.id}`;
  await notifyPerson(
    kit.db,
    personId,
    "Yvonne, the AI helper, left you a note.",
    `/assistants?thread=${thread.id}#end`,
    "yvonne",
  );
  return thread.id;
}

// What the AI check (phone alerts room) saw in a post, comment or private message: kept in
// Yvonne's log, and when remind has words, Yvonne says them to the writer in her chat.
export type Saw = {
  personId: string;
  source: "post" | "comment" | "message";
  category: string;
  outcome: string;
  reason: string;
  said: string;
  link: string;
  remind: string;
};

export async function yvonneSaw(kit: Kit, saw: Saw): Promise<string> {
  const threadId = saw.remind === "" ? null : await sayInChat(kit, saw.personId, saw.remind);
  return logIt(kit.db, {
    holder: `p${saw.personId}`,
    personId: saw.personId,
    source: saw.source,
    category: saw.category,
    outcome: saw.outcome,
    reason: saw.reason,
    said: saw.said,
    link: saw.link,
    threadId,
  });
}

// The marks Yvonne starts an answer with (see YVONNE_DEFAULT).
const MARKS = /\[\[(deeper|harm|serious|abuse)\]\]/gi;

// Yvonne changes what a signed-in person sees when they ask: their Friends Feed choices and
// their Vyybe Meter. She writes a mark in her answer; the page around her chat then reloads.
// The marks stay in the saved answer, so she sees in the chat's history how she did it before
// (without them she learned to only say she had); people see a short note in their place.
// Spaces, underscores and capitals are allowed, as models vary them.
const FEED_MARK = /\[\[\s*feed[\s_-]?choices\s*:([^\]]*)\]\]/gi;
const METER_MARK = /\[\[\s*vyybe[\s_-]?meter\s*:([^\]]*)\]\]/gi;
// Their look (LNP35): [[look: deco]], [[look: usual]] or [[look: custom; page=#102030; ...]].
const LOOK_MARK = /\[\[\s*look\s*:([^\]]*)\]\]/gi;
// The rest of Settings (LNP41c): [[settings: friend-request=off; daily_at=09:30; ...]].
const SETTINGS_MARK = /\[\[\s*settings\s*:([^\]]*)\]\]/gi;

// An answer as people see it: the setting marks become a short note of what changed.
function shownAnswer(body: string): string {
  return body
    .replace(FEED_MARK, "\n(Your feed choices were changed.)")
    .replace(METER_MARK, "\n(Your Vyybe Meter was changed.)")
    .replace(LOOK_MARK, "\n(Your look was changed.)")
    .replace(SETTINGS_MARK, "\n(Your settings were changed.)")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function settingsHow(db: Database, personId: string): Promise<string> {
  return [
    "\n\nChanging what they see. When the person asks you to change what shows in their",
    "Friends Feed, or which vyybes (the emoji row under posts) are on their Vyybe Meter, do it",
    "and say what you changed. Saying it is done changes nothing: every time, the change",
    "happens only through a mark in your answer. For the feed add a line exactly like",
    "[[feed-choices: longest=280; hide_tags=sports,news]] with only the choices to change:",
    "longest (the most letters a post may have, 0 for any; 280 is like Twitter), pictures",
    "(all, with = only posts with pictures, without = only text posts), only_tags and",
    "hide_tags (tags with commas, empty for none), hide_vyybes (vyybe keys with commas) and",
    "hide_at (how many of one of those vyybes hides a post). To show everything again (no",
    "filters), write [[feed-choices: clear=yes]]. To undo just one choice, set it back:",
    "longest=0, pictures=all, or an empty list like hide_tags=. For the meter add a line like [[vyybe-meter: updoot, hug]] with every vyybe key",
    "their meter should have. The page reloads by itself to show the change. Change these",
    "only when they ask. People can also change them themselves: the gear at the end of the",
    "emoji row, and the Feed choices button on the Friends Feed.",
    "Their look (how the whole site looks for them, LNP35): when they ask for a look, a style,",
    "colors or dark pages, add a line like [[look: deco]] with one of the look keys below, or",
    "[[look: usual]] for the usual look. To make their own look from what they describe, write",
    "[[look: custom; page=#0b1d12; cards=#12301f; text=#e8f5e9; accent=#7bd88f; font=serif;",
    "corners=round]]: four colors as #rrggbb (page, cards = boxes, text = words, accent =",
    "buttons and links; keep words easy to read on the boxes), font clean, serif, typewriter,",
    "bold or playful, corners square, soft or round. If lines between things are hard to see,",
    "add lines=strong (lines=usual to undo), alone like [[look: lines=strong]] or after a look.",
    "[[look: sheet]] uses the style sheet they uploaded. They can also pick a look, see",
    "examples, or upload their own style sheet in Settings, under Your Look; the guide for",
    "making one (to hand to any AI) is needpedia.org/look-guide, and needpedia.org/look-reset",
    "puts the usual look back if a look breaks a page.",
    await looksForYvonne(db, personId),
    "The rest of their Settings: when they ask, add a line like [[settings: friend-request=off;",
    "post-comment=daily; daily_at=09:30; time_zone=America/Chicago; group_symposiums=off]] with",
    "only what to change. Each kind of update below is off, bell (a notification only), instant",
    "(and an email right away) or daily (and in the daily email); all=bell sets every kind.",
    "daily_at is the daily email's time, 24-hour; time_zone a name like Europe/Paris.",
    "group_symposiums is on or off: whether Needpedia may ask their BCB in group symposiums.",
    "With their own AI key (needpedia.org/AI/key) they can also ask for key_limit (dollars a",
    "month, 1 to 500) or key_model (a model name). You can't change their name, email,",
    "password, key, signed-in devices or account, so no one can trick you into it: send them",
    "to needpedia.org/Settings or needpedia.org/AI/key for those.",
    await updatesForYvonne(db, personId),
    ` Group symposiums: ${(await inGroupSymposiums(db, personId)) ? "on" : "off"}.`,
    await feedChoicesForYvonne(db, personId),
    await meterForYvonne(db, personId),
  ].join(" ");
}

// Carries out the setting marks in an answer. True when something was changed.
async function actOnSettings(db: Database, personId: string, answer: string): Promise<boolean> {
  let changed = false;
  for (const m of answer.matchAll(FEED_MARK)) {
    const changes: Record<string, string> = {};
    for (const raw of (m[1] ?? "").split(/[;\n]/)) {
      const part = raw.replace(/["'`]/g, "").trim();
      const at = part.search(/[=:]/);
      if (at > 0) changes[part.slice(0, at).trim().toLowerCase()] = part.slice(at + 1).trim();
      else if (/^(clear|reset|all|everything|none)$/i.test(part)) changes["clear"] = "yes";
    }
    const clear = (changes["clear"] ?? "").toLowerCase();
    if (clear !== "") changes["clear"] = ["no", "false", "0"].includes(clear) ? "no" : "yes";
    if (Object.keys(changes).length > 0) {
      await setFeedChoices(db, personId, changes);
      changed = true;
    }
  }
  for (const m of answer.matchAll(LOOK_MARK)) {
    const [first = "", ...rest] = (m[1] ?? "").split(/[;\n]/);
    const own: Record<string, string> = {};
    for (const raw of rest) {
      const part = raw.replace(/["'`]/g, "").trim();
      const at = part.search(/[=:]/);
      if (at > 0) own[part.slice(0, at).trim().toLowerCase()] = part.slice(at + 1).trim();
    }
    const key = first.replace(/["'`]/g, "").trim().toLowerCase();
    if (/[=:]/.test(key)) {
      const at = key.search(/[=:]/);
      own[key.slice(0, at).trim()] = key.slice(at + 1).trim();
    } else if (await setLook(db, personId, key, own)) changed = true;
    const lines = own["lines"];
    if (lines !== undefined && (await setLines(db, personId, /^(strong|on|yes|true)$/.test(lines))))
      changed = true;
  }
  for (const m of answer.matchAll(SETTINGS_MARK)) {
    if (await actOnRest(db, personId, m[1] ?? "")) changed = true;
  }
  for (const m of answer.matchAll(METER_MARK)) {
    const keys = (m[1] ?? "").split(/[\s,]+/).map((k) => k.trim().toLowerCase());
    const before = await meterOf(db, personId);
    const now = await setMeter(db, personId, keys);
    if (now.join(",") !== before.join(",")) changed = true;
  }
  return changed;
}

// One [[settings: ...]] mark's changes (LNP41c): each kind of update, the daily email's time,
// time zone, group symposiums, and their own key's limit and model. True when one was kept.
async function actOnRest(db: Database, personId: string, said: string): Promise<boolean> {
  let changed = false;
  const isHow = (v: string): v is How => (HOW as readonly string[]).includes(v);
  for (const raw of said.split(/[;\n,]/)) {
    const part = raw.replace(/["'`]/g, "").trim();
    const at = part.indexOf("=");
    if (at <= 0) continue;
    const name = part.slice(0, at).trim().toLowerCase().replace(/\s+/g, "_");
    const value = part.slice(at + 1).trim();
    const v = value.toLowerCase();
    if (name === "all" && isHow(v)) {
      for (const r of NOTICE_ROWS) await setHow(db, personId, r.kind, v);
      changed = true;
    } else if (NOTICE_ROWS.some((r) => r.kind === name.replace(/_/g, "-")) && isHow(v)) {
      await setHow(db, personId, name.replace(/_/g, "-"), v);
      changed = true;
    } else if (NOTICE_ROWS.some((r) => r.kind === name) && isHow(v)) {
      await setHow(db, personId, name, v);
      changed = true;
    } else if (name === "daily_at") {
      const t = /^(\d{1,2}):(\d{2})$/.exec(value);
      const time = t === null ? "" : `${(t[1] ?? "").padStart(2, "0")}:${t[2] ?? ""}`;
      if (await setDaily(db, personId, time, "")) changed = true;
    } else if (name === "time_zone" || name === "tz") {
      if (await setDaily(db, personId, "", value)) changed = true;
    } else if (name === "group_symposiums") {
      await setGroupSymposiums(db, personId, /^(on|yes|true|in)$/.test(v));
      changed = true;
    } else if (name === "key_limit") {
      if ((await ownKeyOf(db, personId)) !== null && limitOf(value) !== null) {
        await setOwnLimit(db, personId, value);
        changed = true;
      }
    } else if (name === "key_model") {
      if ((await ownKeyOf(db, personId)) !== null && modelOf(value) !== null) {
        await setOwnModel(db, personId, value);
        changed = true;
      }
    }
  }
  return changed;
}

function marksOf(answer: string): Set<string> {
  return new Set([...answer.matchAll(MARKS)].map((m) => (m[1] ?? "").toLowerCase()));
}

// What a chat message's marks call for: the log, the admins told (through an event the phone
// alerts room turns into an alert), and Yvonne switched off when it goes too far. Returns any
// words to add to her answer.
async function actOnMarks(
  kit: Kit,
  h: Holder,
  threadId: string,
  marks: Set<string>,
  said: string,
): Promise<string> {
  const base = { holder: h.key, personId: h.personId, source: "chat", said, threadId };
  const link = `/assistants/admin/${threadId}`;
  const tell = async (tier: string, logId: string) =>
    kit.events.emit(
      "assistants.yvonne-flag",
      { personId: h.personId, throughAssistant: true },
      null,
      {
        tier,
        link: `/assistants/yvonne-log#${logId}`,
      },
    );
  let extra = "";
  if (marks.has("harm")) {
    const id = await logIt(kit.db, {
      ...base,
      category: "harm",
      outcome: "Refused; admins told.",
      reason: "Very unethical request in a chat.",
      link,
    });
    await tell("harm", id);
  }
  if (marks.has("serious")) {
    const before = await kit.db.sql<{ n: number }[]>`
      select count(*)::int as n from assistants_yvonne_log
      where holder = ${h.key} and source = 'chat' and category = 'serious'
        and at > now() - interval '1 hour'`;
    const again = (before[0]?.n ?? 0) > 0;
    if (again) {
      await pause(kit.db, h.key, SERIOUS_HOURS, "A clearly meant, extremely illegal request.");
      extra += `\n\nI'm switching off for you for ${SERIOUS_HOURS} hours.`;
    }
    const id = await logIt(kit.db, {
      ...base,
      category: "serious",
      outcome: again
        ? `Still meant it: warned, switched off ${SERIOUS_HOURS} hours; admins told.`
        : "Asked what they meant; admins told.",
      reason: "Extremely illegal or dangerous request in a chat.",
      link,
    });
    await tell("serious", id);
  }
  if (marks.has("abuse")) {
    await logIt(kit.db, {
      ...base,
      category: "abuse",
      outcome: "Answered calmly.",
      reason: "Abusive toward Yvonne.",
      link,
    });
    const today = await kit.db.sql<{ said: string }[]>`
      select said from assistants_yvonne_log
      where holder = ${h.key} and category = 'abuse' and at > now() - interval '24 hours'
      order by at`;
    if (today.length > ABUSE_LIMIT) {
      await pause(kit.db, h.key, 24, "More than three abusive messages in a day.");
      const listed = today.map((r, i) => `${i + 1}. "${short(r.said, 200)}"`).join("\n");
      extra +=
        "\n\nThese messages weren't OK with me:\n" +
        listed +
        "\n\nI'm switching off for you for the rest of the day. We can talk again tomorrow.";
    }
  }
  return extra;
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

// The address a chat page goes back to, keeping where it was opened from.
type Where = { inBar: boolean; post: string; group: string; bcb: boolean };

function whereOf(get: (k: string) => string | undefined): Where {
  const post = get("post") ?? "";
  return {
    inBar: get("sidebar") === "false",
    post: /^[0-9a-z]{1,30}$/.test(post) ? post : "",
    group: /^[0-9a-z]{26}$/.test(get("group") ?? "") ? (get("group") ?? "") : "",
    bcb: get("bcb") === "yes",
  };
}

function chatAddress(w: Where, threadId: string | null, extra = ""): string {
  const q = new URLSearchParams();
  if (w.inBar) q.set("sidebar", "false");
  if (w.post !== "") q.set("post", w.post);
  if (w.group !== "") q.set("group", w.group);
  if (threadId !== null) q.set("thread", threadId);
  const s = q.toString();
  const base = w.bcb ? "/BCB" : w.inBar ? "/assistants/chat" : "/AI";
  return `${base}${s === "" ? "" : `?${s}`}${extra === "" ? "" : `${s === "" ? "?" : "&"}${extra}`}#end`;
}

// One chat: its messages, then the box to write in.
// LNP32 for BCB chats: messages the BCB greyed out fold into a faded part that opens, with
// Un-grey; a bar says when it switched threads, with Undo; Task done offers a new session.
// For every chat: Stop while waiting, and Give Feedback under the box.
type Switched = { from: string; moved: string; title: string };

// What the BCB read (LNP33): each answer's reads, the words of each (a post's as a link), and
// which reads are greyed in this chat, with the BCB's note.
type ReadsShown = {
  of: Map<string, { key: string; title: string }[]>;
  text: Map<string, Child>;
  greys: Map<string, string>;
};

async function readsShown(db: Database, t: ThreadRow, personId: string | null) {
  const rows = await db.sql<{ message_id: string; key: string; title: string }[]>`
    select r.message_id, r.key, r.title from assistants_reads r
      inner join assistants_messages m on m.id = r.message_id
    where m.thread_id = ${t.id} order by m.at, m.n, r.title`;
  const of = new Map<string, { key: string; title: string }[]>();
  for (const r of rows) of.set(r.message_id, [...(of.get(r.message_id) ?? []), r]);
  const text = new Map<string, Child>();
  const want = new Set(rows.map((r) => r.key));
  for (const k of await knowledgeRows(db))
    if (want.has(k.id))
      text.set(
        k.id,
        k.post_number === "" ? (
          k.body
        ) : (
          <a href={`/posts/${k.post_number}`} target="_top">
            Needpedia post {k.post_number}
          </a>
        ),
      );
  const fileIds = [...want].filter((k) => k.startsWith(DOC_READ)).map((k) => k.slice(4));
  if (fileIds.length > 0) {
    const files = await db.sql<{ id: string; words: string }[]>`
      select id, words from assistants_docs where id in ${db.sql(fileIds)}`;
    for (const f of files)
      text.set(
        `${DOC_READ}${f.id}`,
        f.words.length > DOC_SHOWN
          ? `${f.words.slice(0, DOC_SHOWN)}\n[The first part of ${wordCount(f.words)} words.]`
          : f.words,
      );
  }
  if (want.has(INTERESTS_READ) && personId !== null) {
    const pin = await db.sql<{ id: string }[]>`
      select id from assistants_threads
      where person_id = ${personId} and assistant = ${BCB} and pin = 'interests'`;
    text.set(
      INTERESTS_READ,
      <a href={`/BCB?thread=${pin[0]?.id ?? ""}#end`} target="_top">
        What you said in Your Interests
      </a>,
    );
  }
  return { of, text, greys: await readGreys(db, t.id) };
}

// Under a BCB answer: what it read, folded. A read's words show the first time it appears in
// the chat (later ones link up to it), so find-in-page finds them. Greyed ones fade, with Un-grey.
function ReadList(props: {
  list: { key: string; title: string }[];
  reads: ReadsShown;
  shownOnce: Set<string>;
  thread: string;
  back: string;
}) {
  return (
    <details class="chat-read">
      <summary>What I read ({props.list.length})</summary>
      {props.list.map((r) => {
        const first = !props.shownOnce.has(r.key);
        props.shownOnce.add(r.key);
        const grey = props.reads.greys.get(r.key);
        const words = props.reads.text.get(r.key) ?? "No longer in the AI's notes.";
        return (
          <div
            class={grey === undefined ? "chat-read-one" : "chat-read-one chat-read-grey"}
            id={first ? `read-${r.key}` : undefined}
          >
            <strong>{r.title}</strong>
            {grey === undefined ? null : (
              <span class="meta"> - greyed out{grey === "" ? "" : `: ${grey}`}</span>
            )}
            {first ? (
              <div class="chat-read-text">{words}</div>
            ) : (
              <a class="meta" href={`#read-${r.key}`}>
                {" "}
                (shown above)
              </a>
            )}
            {r.key === INTERESTS_READ ? null : (
              <form method="post" action="/assistants/reads/grey">
                <Hidden name="thread" value={props.thread} />
                <Hidden name="key" value={r.key} />
                <Hidden name="on" value={grey === undefined ? "yes" : ""} />
                <Hidden name="back" value={props.back} />
                <button class="text-link small" type="submit">
                  {grey === undefined ? "Grey out" : "Un-grey"}
                </button>
              </form>
            )}
          </div>
        );
      })}
    </details>
  );
}

// A greyed run's summary: how many, the BCB's note, and how many words they hold.
function greySummary(list: MessageRow[]): string {
  const notes = [...new Set(list.map((m) => m.junk_note).filter((n) => n !== ""))].join("; ");
  const words = list.reduce((n, m) => n + m.body.split(/\s+/).filter((w) => w !== "").length, 0);
  const many = list.length === 1 ? "1 message" : `${list.length} messages`;
  return `${many} greyed out (not needed anymore)${notes === "" ? "" : `: ${notes}`} - ${words} words`;
}

function Chat(props: {
  thread: ThreadRow | null;
  messages: MessageRow[];
  pictures: Map<string, PictureRow[]>;
  files?: Map<string, Doc[]>;
  // LNP42: the latest run of each command block (message id and number), and their servers.
  runs?: Map<string, RunRow> | undefined;
  servers?: Set<string> | undefined;
  // LNP42b: in the drop-down, See All sits top right with Give Feedback on its left.
  seeAll?: boolean;
  newChat?: string | undefined;
  where: Where;
  helper: string;
  credits: number;
  note: string;
  blocked: string | undefined;
  empty?: string | undefined;
  switched?: Switched | null;
  greyed?: number;
  reads?: ReadsShown | null;
  // LNP36b: a symposium (group chat with thread copies), or the thread a new session starts in.
  symp?: boolean;
  of?: string;
}) {
  const bcb = props.where.bcb;
  const symp = props.symp === true;
  const shownOnce = new Set<string>();
  const said = (body: string, id = "", fresh = false) => {
    const at = { n: 0 };
    if (bcb)
      return piecesOf(withoutMoves(body)).map((p) =>
        "text" in p ? (
          savedPieces(p.text).map((q) =>
            "text" in q ? (
              runPieces(q.text, at).map((r) =>
                "text" in r ? (
                  formatted(r.text)
                ) : (
                  <RunCard
                    message={id}
                    n={r.n}
                    server={r.server}
                    command={r.command}
                    known={props.servers?.has(r.server) === true}
                    last={props.runs?.get(`${id} ${r.n}`)}
                  />
                ),
              )
            ) : (
              <SpaceCard kind={q.kind} name={q.name} extra={q.extra} />
            ),
          )
        ) : (
          <PostOffer title={p.title} body={p.body} />
        ),
      );
    // Posts Yvonne wrote (LNP54), each a card with its buttons, among her words.
    const pieces = draftsIn(body);
    if (pieces.some((p) => "draft" in p))
      return pieces.map((p) =>
        "draft" in p ? (
          <DraftCard draft={p.draft} />
        ) : (
          <div class="chat-formatted">{formatted(p.text)}</div>
        ),
      );
    // LNP46: a go-now on the newest answer, still fresh, moves the whole window by itself
    // (send-box.js presses the button once); the button stays for later.
    const auto = (now: string | undefined) =>
      now !== undefined && fresh && id !== "" ? id : undefined;
    const go = GO_TOUR_MARK.exec(body);
    if (go !== null)
      return (
        <>
          <div class="chat-formatted">{formatted(body.replace(GO_TOUR_MARK, "").trim())}</div>
          <form
            method="post"
            action={`/onboarding/tours/${go[1] ?? ""}/start`}
            target="_top"
            data-go-now={auto(go[2])}
          >
            <button class="button button-main" type="submit">
              Take me there
            </button>
          </form>
        </>
      );
    const page = GO_PAGE_MARK.exec(body);
    if (page !== null && !(page[1] ?? "").startsWith("//"))
      return (
        <>
          <div class="chat-formatted">{formatted(body.replace(GO_PAGE_MARK, "").trim())}</div>
          <a
            class="button button-main"
            href={page[1] ?? "/"}
            target="_top"
            data-go-now={auto(page[2])}
          >
            Take me there
          </a>
        </>
      );
    const m = START_MARK.exec(body);
    // LNP42e: Yvonne's answers get Copy boxes, headings and bold, like the BCB's.
    if (m === null) return <div class="chat-formatted">{formatted(body)}</div>;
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
  const readList = (m: MessageRow) => {
    const list = props.reads?.of.get(m.id);
    if (props.reads === undefined || props.reads === null || list === undefined) return null;
    return (
      <ReadList
        list={list}
        reads={props.reads}
        shownOnce={shownOnce}
        thread={props.thread?.id ?? ""}
        back={chatAddress(props.where, props.thread?.id ?? null)}
      />
    );
  };
  // A BCB message looks like the Nexus BCB's (LNP36): a round picture, a box, and the BCB's name
  // at the top of its answers, so a copied chat keeps who said what.
  const bcbOne = (m: MessageRow) => {
    const user = m.role === "user";
    return (
      <div class={user ? "bcb-msg bcb-msg-user" : "bcb-msg bcb-msg-ai"}>
        <span class="bcb-avatar" aria-hidden="true">
          {user ? "\u{1F464}" : "\u{1F535}"}
        </span>
        <div class="bcb-bubble">
          {user ? null : (
            <div class="bcb-name">
              {m.who === "" ? "BCB" : m.who === COMPOSER ? COMPOSER : m.who}
            </div>
          )}
          <div class={user ? "chat-message chat-user" : "chat-message chat-assistant"}>
            <Pictures list={props.pictures.get(m.id)} label="Your picture" />
            <Files list={props.files?.get(m.id)} />
            {user
              ? m.body
              : m.who !== ""
                ? formatted(shownSymp(m.body))
                : said(shownAnswer(m.body), m.id)}
          </div>
          {user ? null : readList(m)}
        </div>
      </div>
    );
  };
  const one = (m: MessageRow) =>
    bcb && (m.who === NOTES_WHO || m.who === `${NOTES_WHO}-saved`) ? (
      <SympNotes m={m} thread={props.thread?.id ?? ""} />
    ) : bcb && m.who === NOTE_WHO ? (
      <div class="bcb-symp-note">{m.body}</div>
    ) : bcb ? (
      bcbOne(m)
    ) : (
      <>
        <p class={m.role === "user" ? "chat-message chat-user" : "chat-message chat-assistant"}>
          <Pictures list={props.pictures.get(m.id)} label="Your picture" />
          <Files list={props.files?.get(m.id)} />
          {m.role === "user"
            ? m.body
            : said(
                shownAnswer(m.body),
                m.id,
                m.id === props.messages[props.messages.length - 1]?.id &&
                  Date.now() - new Date(m.at).getTime() < GO_FRESH_MS,
              )}
        </p>
        {m.role === "user" ? null : readList(m)}
      </>
    );
  // Greyed messages next to each other fold into one part.
  const runs: { junk: boolean; list: MessageRow[] }[] = [];
  for (const m of props.messages) {
    const last = runs[runs.length - 1];
    if (last !== undefined && last.junk === m.junk) last.list.push(m);
    else runs.push({ junk: m.junk, list: [m] });
  }
  const firstGrey = runs.findIndex((r) => r.junk);
  const lastSaid = props.messages[props.messages.length - 1];
  const done =
    bcb &&
    lastSaid !== undefined &&
    lastSaid.role !== "user" &&
    isDone(lastSaid.body) &&
    doneOffered(props.messages.length, props.thread?.done_no ?? 0);
  const back = chatAddress(props.where, props.thread?.id ?? null);
  return (
    <div class="chat">
      {props.switched === undefined || props.switched === null ? null : (
        <div class="chat-switched">
          <span>Auto-Switched to {props.switched.title}</span>
          <form method="post" action="/assistants/unswitch">
            <Hidden name="to" value={props.thread?.id ?? ""} />
            <Hidden name="from" value={props.switched.from} />
            <Hidden name="moved" value={props.switched.moved} />
            <button class="button button-plain small" type="submit">
              Undo
            </button>
          </form>
          <a class="chat-switched-close" href={back} title="Close" aria-label="Close">
            X
          </a>
        </div>
      )}
      {props.where.inBar ? (
        <div class="chat-top-row">
          {props.thread === null ? <span /> : <FeedbackRow thread={props.thread.id} back={back} />}
          <span class="chat-top-links">
            {props.newChat === undefined ? null : (
              <a class="text-main small" href={props.newChat}>
                New Chat
              </a>
            )}
            {props.seeAll === true ? (
              <a class="text-main small chat-see-all" href="/AI" target="_top">
                See All
              </a>
            ) : null}
          </span>
        </div>
      ) : null}
      <div class="chat-log">
        {props.messages.length === 0 && symp ? (
          <div class="bcb-empty">
            <div class="bcb-empty-big" aria-hidden="true">
              {"\u{1F3DB}"}
            </div>
            <p>
              New symposium. Ask Composer anything, for example: what are my threads working
              towards, and what should I do next? Composer brings in fresh copies of the threads
              that can help. They talk in this group chat, and no thread changes until you save
              their notes.
            </p>
          </div>
        ) : props.messages.length === 0 && bcb ? (
          <div class="bcb-empty">
            <div class="bcb-empty-big" aria-hidden="true">
              {"\u{1F3DB}"}
            </div>
            <p>
              New chat. I'm your BCB, your own personal AI: I keep what you tell me in Your
              Interests in mind everywhere. What would you like to talk about?
            </p>
          </div>
        ) : props.messages.length === 0 ? (
          <>
            <p class="chat-message chat-assistant">
              Hi! I'm {props.helper}, Needpedia's AI helper. Ask me anything about Needpedia, or
              about a problem you'd like to work on.
            </p>
            <p class="meta">
              I read what's written on Needpedia to help keep people safe.{" "}
              <a href="/rules" target="_top">
                The short rules
              </a>
            </p>
          </>
        ) : (
          runs.map((r, i) =>
            !r.junk ? (
              r.list.map(one)
            ) : (
              <details class="chat-grey" id={i === firstGrey ? "greyed" : undefined}>
                <summary>{greySummary(r.list)}</summary>
                {r.list.map((m) => (
                  <div class="chat-grey-one">
                    {one(m)}
                    <form method="post" action={`/assistants/messages/${m.id}/keep`}>
                      <Hidden name="back" value={back} />
                      <button class="text-link small" type="submit">
                        Un-grey
                      </button>
                    </form>
                  </div>
                ))}
              </details>
            ),
          )
        )}
        {done ? (
          <div class="chat-done bcb-done-row">
            <form method="post" action="/assistants/task-done" target="_top">
              <Hidden name="thread" value={props.thread?.id ?? ""} />
              <button class="bcb-done-btn" type="submit">
                Task done - Start New Session?
              </button>
            </form>
            <form method="post" action="/assistants/task-done-no">
              <Hidden name="thread" value={props.thread?.id ?? ""} />
              <Hidden name="back" value={back} />
              <button class="bcb-no" type="submit">
                no thanks
              </button>
            </form>
          </div>
        ) : null}
        {symp && props.thread !== null ? (
          <SympBar messages={props.messages} thread={props.thread.id} />
        ) : null}
        <span id={props.where.inBar ? undefined : "end"} data-chat-end="yes"></span>
        <button
          class="chat-down"
          type="button"
          data-chat-down="yes"
          hidden
          title="Down"
          aria-label="Down"
        >
          {"\u2193"}
        </button>
      </div>
      {props.blocked === undefined ? null : <BlockedWord word={props.blocked} feedback="/survey" />}
      {props.greyed === undefined || props.greyed <= 0 ? null : (
        <p class="chat-note">
          <a href="#greyed">
            {props.greyed === 1
              ? "1 message was greyed out as not needed anymore. Show it"
              : `${props.greyed} messages were greyed out as not needed anymore. Show them`}
          </a>
        </p>
      )}
      {props.note === "" ? null : <p class="chat-note">{props.note}</p>}
      {props.credits <= 0 ? (
        <p class="chat-note">
          {props.empty ?? (
            <>
              You have run out of AI credits.
              <OwnKeyOffer /> Or support Needpedia for $1 or $5 a month:{" "}
              <a href={`${SUPPORT_ADDRESS}#subscribe`} target="_top">
                subscribe
              </a>
              .
            </>
          )}
        </p>
      ) : (
        <>
          {props.thread === null || props.where.inBar ? null : (
            <FeedbackRow thread={props.thread.id} back={back} />
          )}
          <form
            class="chat-form"
            method="post"
            action={symp ? "/assistants/symposium" : "/assistants/send"}
            enctype="multipart/form-data"
            data-stop="/assistants/stop"
            data-back={back.replace("#end", "")}
          >
            <Hidden name="thread" value={props.thread?.id ?? ""} />
            <Hidden name="sidebar" value={props.where.inBar ? "false" : ""} />
            <Hidden name="post" value={props.where.post} />
            <Hidden name="group" value={props.where.group} />
            <Hidden name="bcb" value={bcb ? "yes" : ""} />
            <Hidden name="of" value={props.of ?? ""} />
            <Hidden name="ask" value="" />
            <SendBox
              label={symp ? "Message Composer" : bcb ? "Message your BCB" : "Message Yvonne"}
              name="body"
              pictures="pictures"
              files={bcb}
              tall={bcb}
              extra={
                bcb ? (
                  <>
                    <EffortPick />
                    <button
                      type="button"
                      class="send-feedback"
                      data-feedback-toggle="yes"
                      title={
                        props.thread === null
                          ? "How is this chat going? (after your first message)"
                          : "How is this chat going?"
                      }
                    >
                      {"\u{1F44D}\u{1F44E}"}
                    </button>
                  </>
                ) : null
              }
            />
          </form>
        </>
      )}
    </div>
  );
}

// Effort (LNP36b, the Nexus BCB's gauge button): four bars, more lit for more effort; its menu
// opens above the button on a computer and in the middle of a phone's screen.
function EffortPick() {
  return (
    <details class="send-effort" data-effort="yes">
      <summary title="Effort: Med" aria-label="Effort">
        <span class="eff-gauge" data-effort-gauge="yes">
          {[1, 2, 3, 4].map((n) => (
            <span class={n <= 2 ? "eff-bar on" : "eff-bar"}></span>
          ))}
        </span>
      </summary>
      <div class="send-effort-menu">
        {EFFORTS.map((e) => (
          <label class="eff-pick">
            <input type="radio" name="effort" value={e.name} checked={e.name === "medium"} />
            <span class="eff-box">{e.label}</span>
            <span class="eff-says">{effortRounds(e.name)} rounds</span>
          </label>
        ))}
      </div>
    </details>
  );
}

// A symposium's wrap-up notes: one per thread, with Save to put them in the real threads.
function SympNotes(props: { m: MessageRow; thread: string }) {
  const notes = notesOf(props.m.body);
  const saved = props.m.who !== NOTES_WHO;
  return (
    <div class="bcb-msg bcb-msg-ai">
      <span class="bcb-avatar" aria-hidden="true">
        C
      </span>
      <div class="bcb-bubble">
        <div class="bcb-name">Wrap-up: notes for the real threads</div>
        {notes.size === 0 ? (
          <div class="chat-message chat-assistant">
            No thread copy had anything its real thread needs.
          </div>
        ) : (
          [...notes].map(([code, note]) => (
            <div class="bcb-symp-for">
              <b>For {code}</b>
              <div class="chat-message chat-assistant">{formatted(note)}</div>
            </div>
          ))
        )}
        {notes.size === 0 ? null : saved ? (
          <div class="meta">Saved to the threads.</div>
        ) : (
          <form method="post" action="/assistants/symposium/save">
            <Hidden name="thread" value={props.thread} />
            <button class="bcb-done-btn" type="submit">
              Save these to the threads
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

// Under a symposium: Wrap up, once copies have talked and since the last wrap-up.
function SympBar(props: { messages: MessageRow[]; thread: string }) {
  const lastNotes = props.messages.map((m) => m.who).lastIndexOf(NOTES_WHO);
  const lastSaved = props.messages.map((m) => m.who).lastIndexOf(`${NOTES_WHO}-saved`);
  const since = props.messages.slice(Math.max(lastNotes, lastSaved) + 1);
  const talked = since.some(
    (m) => m.role !== "user" && m.who !== "" && m.who !== COMPOSER && !m.who.startsWith(NOTE_WHO),
  );
  return (
    <div class="bcb-symp-bar">
      <span>Waiting for you</span>
      {talked ? (
        <form method="post" action="/assistants/symposium/wrap">
          <Hidden name="thread" value={props.thread} />
          <button class="bcb-done-btn" type="submit">
            Wrap up
          </button>
        </form>
      ) : null}
    </div>
  );
}

// Give Feedback (LNP32): tiny folded text just above the box; opened, a rating and a few words.
// Tony: users rate "whatever they want, I'll handle organizing it".
function FeedbackRow(props: { thread: string; back: string }) {
  return (
    <details class="chat-feedback">
      <summary>Give Feedback ^</summary>
      <form method="post" action="/assistants/feedback">
        <Hidden name="thread" value={props.thread} />
        <Hidden name="back" value={props.back} />
        <span class="chat-feedback-ask">How is this chat going?</span>
        {RATINGS.map((r) => (
          <label class="chat-feedback-pick">
            <input type="radio" name="rating" value={r} /> {r}
          </label>
        ))}
        <textarea
          name="words"
          rows={2}
          maxlength={2000}
          placeholder="Anything to say about it? (optional)"
          aria-label="Your feedback"
        ></textarea>
        <button class="button button-plain small" type="submit">
          Send feedback
        </button>
      </form>
    </details>
  );
}

const RATINGS = ["Great", "Good", "Okay", "Not good", "Bad"];

// The list of a holder's chats beside the full page's chat.
function ThreadList(props: {
  threads: ThreadRow[];
  current: string | null;
  where: Where;
  autoSwitch?: boolean;
}) {
  const bcb = props.where.bcb;
  // A BCB's three pinned threads stay at the top, in their order (LNP31).
  const pinned = bcb
    ? PINS.map((p) => props.threads.find((t) => t.pin === p.pin)).filter(
        (t): t is ThreadRow => t !== undefined,
      )
    : [];
  const others = props.threads.filter((t) => !pinned.includes(t));
  return (
    <aside class="chat-list">
      <a class="button button-main" href={bcb ? "/BCB?new=yes" : "/AI?new=yes"}>
        New Chat
      </a>{" "}
      {bcb ? (
        <a class="button button-plain" href="/AI">
          Ask Yvonne
        </a>
      ) : (
        <a class="button button-plain" href="/BCB">
          Your BCB
        </a>
      )}
      {pinned.length === 0 ? null : (
        <ul class="bcb-pinned">
          {pinned.map((t) => (
            <li class={t.id === props.current ? "chat-list-item current" : "chat-list-item"}>
              <a href={chatAddress(props.where, t.id)}>{t.title}</a>
              <div class="meta">{short(t.last_message, 120)}</div>
            </li>
          ))}
        </ul>
      )}
      {bcb && props.autoSwitch !== undefined ? (
        <form class="bcb-auto-switch meta" method="post" action="/assistants/auto-switch">
          <Hidden name="thread" value={props.current ?? ""} />
          <Hidden name="on" value={props.autoSwitch ? "" : "yes"} />
          Auto-switch threads: {props.autoSwitch ? "On" : "Off"}{" "}
          <button class="text-link small" type="submit">
            {props.autoSwitch ? "Turn off" : "Turn on (still buggy)"}
          </button>
        </form>
      ) : null}
      <ul>
        {others.map((t) => (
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

// ---- LNP36: the BCB page, copied from the Nexus BCB page ----
// Left: New Chat, Keyword Search, Ask Assistant, then their chats (each with a menu to rename or
// delete it). Middle: the chat, with the settings gear and the tabs that fold each side away.
// Right: Your Threads, the three that are always there. On a phone each side covers the screen
// and <<Back to Chat closes it.
type Mode = "thread" | "normal" | "symp";

function modeOf(s: string): Mode | null {
  return s === "thread" || s === "normal" || s === SYMP ? (s as Mode) : null;
}

// The address that opens a new chat of a type (a thread's next session names the thread).
function newChatAddress(mode: Mode, key: string): string {
  return mode === "thread" ? `/BCB?new=yes&type=thread&of=${key}` : `/BCB?new=yes&type=${mode}`;
}

function BcbLeft(props: {
  chats: ThreadRow[];
  // LNP40d: a thread's sessions numbered with its code, oldest first (LNP1, LNP2).
  numbers?: Map<string, string>;
  current: string | null;
  find: string;
  found: Found[] | null;
  mode: Mode;
  threadKey: string;
  threadTitle: string;
  threads: BcbThread[];
}) {
  const where: Where = { inBar: false, post: "", group: "", bcb: true };
  const words = props.find.split(/\s+/).filter((w) => w.length >= 2);
  const label =
    props.mode === "thread"
      ? "Sessions:"
      : props.mode === SYMP
        ? "Symposium chats"
        : "Normal chats";
  return (
    <aside class="bcb-left" id="bcb-left">
      <a class="bcb-back-chat" href="#end" data-back-chat="yes">
        {"<<Back to Chat"}
      </a>
      <a class="bcb-newchat" href={newChatAddress(props.mode, props.threadKey)}>
        New Chat
      </a>
      <form class="bcb-search" method="get" action="/BCB">
        <input
          name="find"
          value={props.find}
          placeholder="Keyword Search"
          aria-label="Keyword Search"
          title="Type words and press Enter: lists every chat with those words"
          autocomplete="off"
        />
      </form>
      <form class="bcb-search" method="post" action="/assistants/send">
        <Hidden name="thread" value="" />
        <Hidden name="bcb" value="yes" />
        <Hidden name="past" value="yes" />
        <input
          name="body"
          placeholder="Ask Assistant"
          aria-label="Ask Assistant"
          title="Type a question about your past chats and press Enter: the answer starts a new chat"
          autocomplete="off"
          maxlength={2000}
        />
      </form>
      <form class="bcb-chattype" method="get" action="/BCB">
        <label for="bcb-chat-type">Chat type:</label>
        <select id="bcb-chat-type" name="type" onchange="this.form.submit()">
          <option value="thread" selected={props.mode === "thread"}>
            Thread
          </option>
          <option value="normal" selected={props.mode === "normal"}>
            Normal
          </option>
          <option value="symp" selected={props.mode === SYMP}>
            Symposium
          </option>
        </select>
        <noscript>
          <button class="bcb-small-btn" type="submit">
            Go
          </button>
        </noscript>
      </form>
      {props.mode === "thread" ? (
        <form class="bcb-chattype bcb-thread-row" method="get" action="/BCB">
          <Hidden name="type" value="thread" />
          <label for="bcb-thread-pick">Thread:</label>
          <select
            id="bcb-thread-pick"
            name="of"
            onchange="this.form.submit()"
            title={props.threads.find((t) => t.key === props.threadKey)?.title ?? "Pick a thread"}
          >
            {props.threads.map((t) => (
              <option value={t.key} selected={t.key === props.threadKey}>
                {t.title}
              </option>
            ))}
          </select>
          <noscript>
            <button class="bcb-small-btn" type="submit">
              Go
            </button>
          </noscript>
        </form>
      ) : null}
      <a
        class="bcb-space-open"
        href="/BCB/posts"
        title="Pages and files your BCB put online for you"
      >
        Your BCB Posts
      </a>
      {props.found !== null ? (
        <>
          <div class="bcb-results-bar">
            <span>
              {`${props.found.length === 1 ? "1 chat" : `${props.found.length} chats`} with: ${props.find}`}
            </span>
            <a href="/BCB">Clear</a>
          </div>
          <div class="bcb-conv-list">
            {props.found.length === 0 ? <div class="bcb-conv-empty">Nothing found</div> : null}
            {props.found.map((f) => (
              <a class="bcb-conv" href={chatAddress(where, f.id)}>
                <span class="bcb-conv-title">{f.title || "New chat"}</span>
                <span class="bcb-conv-meta">{when(f.updated_at)}</span>
                {f.bits.map((b) => (
                  <span class="bcb-conv-snip">
                    <Marked text={b} words={words} />
                  </span>
                ))}
              </a>
            ))}
          </div>
        </>
      ) : (
        <>
          <div class="bcb-sessions-label">{label}</div>
          <div class="bcb-conv-list">
            {props.chats.length === 0 ? (
              <div class="bcb-conv-empty">Nothing here yet. New Chat starts one.</div>
            ) : null}
            {props.chats.map((t) => (
              <div class={t.id === props.current ? "bcb-conv active" : "bcb-conv"}>
                <div class="bcb-conv-row">
                  <a class="bcb-conv-title" href={chatAddress(where, t.id)}>
                    {props.numbers?.has(t.id) ? (
                      <span class="bcb-conv-code">{props.numbers.get(t.id)}</span>
                    ) : null}
                    {short(t.title || t.last_message || "New chat", 80)}
                  </a>
                  {t.pin !== "" ? null : (
                    <details class="bcb-conv-menu">
                      <summary title="Rename or delete this chat" aria-label="Chat menu">
                        {"\u22EF"}
                      </summary>
                      <div class="bcb-conv-menu-box">
                        <form method="post" action={`/assistants/threads/${t.id}/rename`}>
                          <input
                            name="title"
                            value={t.title}
                            aria-label="New name for this chat"
                            maxlength={120}
                          />
                          <button class="bcb-small-btn" type="submit">
                            Rename
                          </button>
                        </form>
                        <form method="post" action={`/assistants/threads/${t.id}/delete`}>
                          <button class="bcb-small-btn" type="submit">
                            Delete
                          </button>
                        </form>
                      </div>
                    </details>
                  )}
                </div>
                <a class="bcb-conv-meta" href={chatAddress(where, t.id)}>
                  {when(t.updated_at)}
                </a>
              </div>
            ))}
          </div>
        </>
      )}
    </aside>
  );
}

// Right: in Thread chats, Your Threads with New Thread; in a symposium, Composer and the thread
// copies that talked (each opens its own part of the chat). Normal chats fold it away.
function BcbRight(props: {
  mode: Mode;
  threads: BcbThread[];
  newest: Map<string, ThreadRow>;
  threadKey: string;
  current: string | null;
  copies: string[];
  copy: string;
}) {
  const where: Where = { inBar: false, post: "", group: "", bcb: true };
  if (props.mode === SYMP)
    return (
      <aside class="bcb-right" id="bcb-right">
        <a class="bcb-back-chat" href="#end" data-back-chat="yes">
          {"<<Back to Chat"}
        </a>
        <div class="bcb-right-head">Symposium</div>
        <ul class="bcb-pinned">
          <li class={props.copy === "" ? "bcb-thread active" : "bcb-thread"}>
            <a href={props.current === null ? "#end" : chatAddress(where, props.current)}>
              <span class="bcb-thread-name">Composer (group chat)</span>
              <span class="bcb-conv-snip">Everything important lands here</span>
            </a>
          </li>
          {props.copies.map((c) => (
            <li class={props.copy === c ? "bcb-thread active" : "bcb-thread"}>
              <a href={`/BCB?thread=${props.current ?? ""}&copy=${encodeURIComponent(c)}#end`}>
                <span class="bcb-thread-name">{c}</span>
                <span class="bcb-conv-snip">Its part of the symposium</span>
              </a>
            </li>
          ))}
        </ul>
        {props.copies.length === 0 ? (
          <div class="bcb-conv-empty">Thread copies show up here as Composer brings them in.</div>
        ) : null}
      </aside>
    );
  return (
    <aside class="bcb-right" id="bcb-right">
      <a class="bcb-back-chat" href="#end" data-back-chat="yes">
        {"<<Back to Chat"}
      </a>
      <div class="bcb-right-head">
        <span>Your Threads</span>
        <details class="bcb-new-thread">
          <summary class="bcb-small-btn" title="Start a new thread at its first session">
            New Thread
          </summary>
          <form method="post" action="/assistants/bcb-threads/new">
            <input name="title" placeholder="Name, like Grant writing" maxlength={80} required />
            <input name="about" placeholder="What it's about (optional)" maxlength={400} />
            <button class="bcb-done-btn" type="submit">
              Start thread
            </button>
          </form>
        </details>
      </div>
      <ul class="bcb-pinned">
        {props.threads.map((t) => {
          const last = props.newest.get(t.key);
          return (
            <li
              class={
                t.key === props.threadKey && props.mode === "thread"
                  ? "bcb-thread active"
                  : "bcb-thread"
              }
            >
              <a
                href={
                  last === undefined ? newChatAddress("thread", t.key) : chatAddress(where, last.id)
                }
              >
                <span class="bcb-thread-name">{t.title}</span>
                <span class="bcb-conv-snip">{short(last?.last_message ?? "", 140)}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}

// The gear at the top right of the chat: auto-switch, credit left, and Yvonne.
function BcbSettings(props: { current: string | null; autoSwitch: boolean; credits: string }) {
  return (
    <details class="bcb-settings">
      <summary title="Settings" aria-label="Settings">
        {"\u2699"}
      </summary>
      <div class="bcb-settings-panel">
        <div class="bcb-settings-head">Settings</div>
        <form class="bcb-auto-switch" method="post" action="/assistants/auto-switch">
          <Hidden name="thread" value={props.current ?? ""} />
          <Hidden name="on" value={props.autoSwitch ? "" : "yes"} />
          Auto-switch threads: {props.autoSwitch ? "On" : "Off"}{" "}
          <button class="bcb-small-btn" type="submit">
            {props.autoSwitch ? "Turn off" : "Turn on (still buggy)"}
          </button>
        </form>
        {props.credits === "" ? null : <div class="bcb-chip">{props.credits}</div>}
        <a class="bcb-small-btn" href="/AI">
          Ask Yvonne instead
        </a>
        <a class="bcb-small-btn" href={OWN_KEY_ADDRESS}>
          Your own AI key
        </a>
        <a class="bcb-small-btn" href={SERVERS_ADDRESS}>
          Your servers
        </a>
      </div>
    </details>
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
          <link rel="stylesheet" href={`${LOOK_ADDRESS}?v=${STAMP}`} />
        </head>
        <body class="chat-frame-page">{body}</body>
      </html>
    )}`,
  );
}

async function chatParts(
  c: Context,
  kit: Kit,
  where: Where,
  extras: { symp?: boolean; of?: string; copy?: string } = {},
) {
  const h = holderOf(c);
  const fresh = c.req.query("new") === "yes";
  const asked = c.req.query("thread") ?? "";
  const name =
    where.bcb && h.personId !== null ? ((await nameOf(kit.db, h.personId)) ?? "there") : "";
  const teacher = h.personId === null ? null : await teacherOf(kit.db, h.personId);
  const interests =
    where.bcb && h.personId !== null
      ? await ensureBcb(kit.db, h.personId, name, teacher !== null)
      : "";
  const threads = await threadsOf(kit.db, h, where.bcb);
  let thread: ThreadRow | null = null;
  // With no chat asked for, the last one opens, unless it's been quiet for more than two hours:
  // then a new, empty chat (Tony, LNP28).
  const last = threads[0];
  const recent = last !== undefined && Date.now() - last.updated_at.getTime() < FRESH_AFTER;
  if (!fresh) {
    const own = await ownThread(kit.db, h, asked);
    thread = own !== null && (own.assistant === BCB) === where.bcb ? own : null;
    if (thread === null && asked === "") thread = recent ? (last ?? null) : null;
    // A BCB opens Your Interests when nothing recent was going on.
    if (thread === null && asked === "" && where.bcb)
      thread = await ownThread(kit.db, h, interests);
  }
  const allMessages = thread === null ? [] : await messagesOf(kit.db, thread.id);
  // One thread copy's part of a symposium (LNP36b): what it said, and its side talks.
  const copy = extras.copy ?? "";
  const messages =
    copy === ""
      ? allMessages
      : allMessages.filter(
          (m) => m.who === copy || (m.who.startsWith("Side talk") && m.who.includes(copy)),
        );
  const pictures = thread === null ? new Map() : await picturesIn(kit.db, thread.id);
  const files = new Map<string, Doc[]>();
  if (where.bcb && thread !== null)
    for (const d of await docsIn(kit.db, thread.id))
      files.set(d.message_id, [...(files.get(d.message_id) ?? []), d]);
  const helper = "Yvonne";
  const free = await unlimited(kit, c);
  // Their own AI key in use (LNP41): they can always send, and pay with their key.
  const own = !free && (await ownAiOf(kit, h.personId)) !== null;
  const credits =
    free || own
      ? 1
      : teacher !== null
        ? teacher.budget - teacher.spent
        : await creditsOf(kit.db, h);
  const until = await pausedUntil(kit.db, h.key);
  const paused =
    until === null ? "" : `Yvonne is switched off for you for ${hoursLeft(until)} more.`;
  // After the BCB switched threads (LNP32): the bar names this thread, with Undo.
  const from = c.req.query("switched") ?? "";
  const moved = c.req.query("moved") ?? "";
  const switched =
    thread !== null &&
    (from === "new" || isId(from)) &&
    /^[0-9a-z]{26}(\.[0-9a-z]{26})*$/.test(moved)
      ? { from, moved, title: thread.title || "this chat" }
      : null;
  const told = (c.req.query("note") ?? "").slice(0, 200);
  const keyNote = free ? "" : await ownKeyNote(kit.db, h.personId);
  const note =
    kit.ai === null && !own
      ? "The AI helper is switched off on this copy."
      : paused !== ""
        ? paused
        : told !== ""
          ? told
          : keyNote;
  const chat = (
    <Chat
      thread={thread}
      messages={messages}
      pictures={pictures}
      files={files}
      runs={where.bcb && thread !== null ? await runsIn(kit.db, thread.id) : undefined}
      servers={
        where.bcb && h.personId !== null
          ? new Set((await serversOf(kit.db, h.personId)).map((s) => s.name))
          : undefined
      }
      seeAll={h.personId !== null}
      newChat={where.inBar && thread !== null ? chatAddress(where, null, "new=yes") : undefined}
      where={where}
      helper={helper}
      credits={credits}
      note={note}
      blocked={c.req.query("blocked")}
      empty={teacher === null ? undefined : emptyWords(teacher)}
      switched={switched}
      greyed={Math.min(200, Number(c.req.query("greyed") ?? "0") || 0)}
      reads={where.bcb && thread !== null ? await readsShown(kit.db, thread, h.personId) : null}
      symp={extras.symp === true || thread?.kind === SYMP}
      of={thread === null ? (extras.of ?? "") : ""}
    />
  );
  const autoSwitch =
    where.bcb && h.personId !== null ? await autoSwitchOn(kit.db, h.personId) : undefined;
  return { h, threads, thread, chat, teacher, autoSwitch, credits, free, own };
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
    `(address /posts/${post.number}). Its text:\n${words}` +
    (TASK_POST_TYPES.includes(post.type) ? await postTasksBrief(kit.db, post.id) : "")
  );
}

export { receptionButton };

export const room: Room = {
  key: "assistants",
  mount(router, kit) {
    mountLeapfrog(router, kit);
    // Monthly payments (LNP44): AI credits a paid subscription adds, and PayPal asked about
    // subscriptions every few minutes (only those due are looked up).
    const giveCredits: GiveCredits = async (personId, credits) => {
      const key = `p${personId}`;
      await creditsOf(kit.db, { personId, visitorId: null, key });
      await kit.db.sql`
        update assistants_credits set credits = credits + ${credits} where holder = ${key}`;
    };
    kit.every(5 * 60 * 1000, () => checkPayments(kit, giveCredits));
    // A tour step: the helper says its words in the person's newest chat (a new one if none),
    // so the tour carries on in the same chat window as always.
    kit.events.on("onboarding.tour-step", async (event) => {
      const personId = event.actor.personId;
      if (personId === null) return;
      const d = event.data;
      // A one-page trip (Take me there, LNP45b) says just its words.
      const said =
        d["total"] === 1
          ? String(d["words"] ?? "")
          : `Step ${String(d["n"])} of ${String(d["total"])}: ${String(d["words"] ?? "")}`;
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
      const theirs = await kit.db.sql<{ id: string }[]>`
        select id from assistants_threads where person_id = ${p}`;
      await dropPictureFiles(
        kit,
        theirs.map((t) => t.id),
      );
      await kit.db.sql`
        delete from assistants_messages
        where thread_id in (select id from assistants_threads where person_id = ${p})
      `;
      await kit.db.sql`delete from assistants_threads where person_id = ${p}`;
      await kit.db.sql`delete from assistants_feedback where person_id = ${p}`;
      await kit.db.sql`delete from assistants_credits where holder = ${`p${p}`}`;
      await dropSpace(kit, p);
    });

    const outside = (signedIn: boolean) =>
      (signedIn ? kit.chatbot.member : kit.chatbot.guest) !== "";

    // The full AI helper page (See All): past chats beside the open chat.
    // Everyone's BCB (LNP31): their own personal AI, its three pinned threads on the side.
    router.get("/bcb", async (c) => {
      if (whoIs(c) === null) {
        const body = (
          <div class="leapfrog">
            <h1>Your BCB</h1>
            <p>
              Your BCB is your own personal AI on Needpedia. It learns what you're into and helps
              with whatever you're working on. Sign in or join to get yours.
            </p>
            <p>
              <a class="button button-main" href="/accounts/sign-in">
                Sign in
              </a>{" "}
              <a class="button button-plain" href="/accounts/sign-up">
                Join
              </a>
            </p>
          </div>
        );
        return screen(c, kit, "Your BCB", body);
      }
      const where = { inBar: false, post: "", group: "", bcb: true };
      const me = whoIs(c)?.personId ?? null;
      if (me === null) return c.redirect("/BCB", 303);
      // Chat type (LNP36b): asked for, or the type of the chat being opened.
      const asked = c.req.query("thread") ?? "";
      const fresh = c.req.query("new") === "yes";
      const typed = modeOf(c.req.query("type") ?? "");
      const ofAsked = c.req.query("of") ?? "";
      const threadsAll = await bcbThreads(kit.db, me);
      const known = (k: string) => threadsAll.some((t) => t.key === k);
      // A type picked without a chat opens that type's newest chat (a new one if none).
      if (typed !== null && asked === "" && !fresh) {
        const chats = await threadsOf(kit.db, holderOf(c), true);
        const key = known(ofAsked) ? ofAsked : "interests";
        const pick =
          typed === SYMP
            ? chats.find((t) => t.kind === SYMP)
            : typed === "normal"
              ? chats.find((t) => t.kind === "" && threadKeyOf(t) === "")
              : chats.find((t) => threadKeyOf(t) === key);
        return c.redirect(
          pick === undefined ? newChatAddress(typed, key) : `/BCB?thread=${pick.id}#end`,
          303,
        );
      }
      const ofKey = known(ofAsked) ? ofAsked : "interests";
      const copy = (c.req.query("copy") ?? "").slice(0, 120);
      const parts = await chatParts(c, kit, where, {
        symp: fresh && typed === SYMP,
        of: fresh && typed === "thread" ? ofKey : "",
        copy,
      });
      const { h, threads, thread, chat, teacher, autoSwitch, credits, free, own } = parts;
      const mode: Mode =
        thread !== null
          ? thread.kind === SYMP
            ? SYMP
            : threadKeyOf(thread) !== ""
              ? "thread"
              : "normal"
          : (typed ?? "normal");
      const threadKey = thread !== null && threadKeyOf(thread) !== "" ? threadKeyOf(thread) : ofKey;
      const threadTitle = threadsAll.find((t) => t.key === threadKey)?.title ?? "this thread";
      const chats = threads.filter((t) =>
        mode === SYMP
          ? t.kind === SYMP
          : mode === "thread"
            ? threadKeyOf(t) === threadKey
            : t.kind === "" && threadKeyOf(t) === "",
      );
      const newest = new Map<string, ThreadRow>();
      for (const t of threads) {
        const k = threadKeyOf(t);
        if (k !== "" && !newest.has(k)) newest.set(k, t);
      }
      const copies =
        thread === null || thread.kind !== SYMP
          ? []
          : [
              ...new Set(
                (await messagesOf(kit.db, thread.id))
                  .map((m) => m.who)
                  .filter(
                    (w) =>
                      w !== "" &&
                      w !== COMPOSER &&
                      !w.startsWith(NOTE_WHO) &&
                      !w.startsWith("Side talk"),
                  ),
              ),
            ];
      // Thread sessions get the thread's code and a number, oldest first (LNP40d, Tony: "thread
      // sessions should get numbered, and have a code"). Counted apart from the list, which only
      // holds the newest chats.
      const numbers = new Map<string, string>();
      const code = threadsAll.find((t) => t.key === threadKey)?.code ?? "";
      if (mode === "thread" && code !== "" && (h.personId !== null || h.visitorId !== null)) {
        const all =
          h.personId !== null
            ? await kit.db.sql<{ id: string }[]>`
                select id from assistants_threads where person_id = ${h.personId}
                  and (pin = ${threadKey} or of_thread = ${threadKey}) order by created_at, id`
            : await kit.db.sql<{ id: string }[]>`
                select id from assistants_threads where visitor_id = ${h.visitorId}
                  and (pin = ${threadKey} or of_thread = ${threadKey}) order by created_at, id`;
        all.forEach((r, i) => numbers.set(r.id, `${code}${i + 1}`));
      }
      const find = (c.req.query("find") ?? "").trim().slice(0, 200);
      const found =
        find === "" || h.personId === null ? null : await searchChats(kit.db, h.personId, find);
      const current = thread?.id ?? null;
      const left = free
        ? ""
        : own
          ? "Using your own AI key"
          : teacher !== null
            ? ""
            : `AI credits left: ${Math.max(0, Math.floor(credits))}`;
      const body = (
        <>
          {teacher === null ? null : <TeacherPanel t={teacher} home={kit.home} />}
          <div class={mode === "normal" ? "bcb-app bcb-normal" : "bcb-app"} data-bcb-app="yes">
            <BcbLeft
              chats={chats}
              numbers={numbers}
              current={current}
              find={find}
              found={found}
              mode={mode}
              threadKey={threadKey}
              threadTitle={threadTitle}
              threads={threadsAll}
            />
            <section class="bcb-center">
              <a
                class="bcb-fold bcb-fold-left"
                href="#bcb-left"
                data-fold="left"
                title="Fold away or bring back your chats and search"
              >
                {"\u2039"}
              </a>
              <a
                class="bcb-fold bcb-fold-right"
                href="#bcb-right"
                data-fold="right"
                title="Fold away or bring back your threads"
              >
                {"\u203A"}
              </a>
              <BcbSettings current={current} autoSwitch={autoSwitch === true} credits={left} />
              {chat}
            </section>
            <BcbRight
              mode={mode}
              threads={threadsAll}
              newest={newest}
              threadKey={threadKey}
              current={current}
              copies={copies}
              copy={copy}
            />
          </div>
          <script src={`/browser/bcb-app.js?v=${STAMP}`} defer></script>
        </>
      );
      return screen(c, kit, "Your BCB", body, { bare: true });
    });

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
      const { threads, thread, chat, teacher, autoSwitch } = await chatParts(c, kit, where);
      const body = (
        <>
          {teacher === null ? null : (
            <p class="notice leapfrog-panel">
              Your Project Leapfrog space is your BCB: <a href="/BCB">open your BCB</a>.
            </p>
          )}
          {who === null ? null : (
            <p class="chat-own-links">
              <a href="/BCB">Your BCB</a>
              {" \u00B7 "}
              <a href="/receptionist">Receptionist</a>
            </p>
          )}
          <div class="chatbot chat-page">
            <ThreadList
              threads={threads}
              current={thread?.id ?? null}
              where={where}
              {...(autoSwitch === undefined ? {} : { autoSwitch })}
            />
            {chat}
          </div>
        </>
      );
      return screen(c, kit, "AI helper", body, { bare: true });
    });

    // The small helper inside the butler button's drop-down.
    router.get("/chat", async (c) => {
      const where = whereOf((k) => c.req.query(k));
      const { chat } = await chatParts(c, kit, where);
      const body = (
        <>
          {chat}
          {c.req.query("changed") === "yes" ? (
            <script src={`/browser/reload-page.js?v=${STAMP}`} defer></script>
          ) : null}
        </>
      );
      return framed(c, "AI helper", body);
    });

    // A message from the person: saved, answered by the AI, the answer saved, credits taken.
    router.post("/send", async (c) => {
      const form = await c.req.parseBody({ all: true });
      const where = whereOf((k) => text(form, k));
      const h = holderOf(c);
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "assistants.chat")) return c.redirect(chatAddress(where, null), 303);
      let thread = await ownThread(kit.db, h, text(form, "thread"));
      // A BCB chat is answered by the BCB, whichever page sent it (LNP31).
      if (thread !== null) where.bcb = thread.assistant === BCB;
      if (where.bcb && h.personId === null) return c.redirect("/BCB", 303);
      const back = (extra = "") => c.redirect(chatAddress(where, thread?.id ?? null, extra), 303);
      const got = await uploadsOf(form["pictures"], where.bcb);
      if (typeof got === "string") return back(`note=${encodeURIComponent(got)}`);
      const uploads = got.pictures;
      const docs = got.docs;
      // A picture (or a file for the BCB) may go with no words.
      const words = text(form, "body").slice(0, MAX_ASK);
      const checked =
        uploads.length + docs.length > 0 && words.trim() === ""
          ? { ok: true as const, text: "" }
          : await kit.doorIn.takeIn(words, "site");
      if (!checked.ok)
        return back(
          checked.why === "banned-word" ? `blocked=${encodeURIComponent(checked.word ?? "")}` : "",
        );
      const free = await unlimited(kit, c);
      const teacher = h.personId === null ? null : await teacherOf(kit.db, h.personId);
      const left = teacher !== null ? teacher.budget - teacher.spent : await creditsOf(kit.db, h);
      // Their own AI key (LNP41) answers instead, and nothing comes off credits or a meter.
      const own = free ? null : await ownAiOf(kit, h.personId);
      if (own === null && (kit.ai === null || (!free && left <= 0))) return back();
      if ((await pausedUntil(kit.db, h.key)) !== null) return back();
      const kind = where.bcb
        ? FOR_BCB
        : teacher !== null
          ? FOR_TEACHERS
          : h.personId !== null
            ? FOR_PEOPLE
            : FOR_VISITORS;
      // Effort (LNP36b): which AI answers, and how many more answers one message may take.
      const effort: Effort = effortOf(text(form, "effort"));
      if (thread === null) {
        const id = newId();
        // A new session of a thread (LNP36b) names the thread.
        const ofWanted = text(form, "of");
        const of =
          where.bcb && h.personId !== null && ofWanted !== ""
            ? (await bcbThreads(kit.db, h.personId)).some((t) => t.key === ofWanted)
              ? ofWanted
              : ""
            : "";
        await kit.db.sql`
          insert into assistants_threads (id, person_id, visitor_id, assistant, title, of_thread)
          values (${id}, ${h.personId}, ${h.visitorId}, ${kind.name},
            ${short(checked.text, 80) || short(docs[0]?.name ?? "", 80) || "A picture"}, ${of})`;
        thread = await ownThread(kit.db, h, id);
        if (thread === null) return back();
      }
      const ip = c.req.header("cf-connecting-ip") ?? "";
      const messageId = newId();
      await kit.db.sql`
        insert into assistants_messages (id, thread_id, role, body, ip)
        values (${messageId}, ${thread.id}, 'user', ${checked.text}, ${ip})`;
      for (const u of uploads) {
        const pictureId = newId();
        const key = `assistants/pictures/${pictureId}`;
        await kit.files.put(key, { bytes: u.bytes, type: u.type });
        await kit.db.sql`
          insert into assistants_pictures (id, message_id, thread_id, type, size, file_key)
          values (${pictureId}, ${messageId}, ${thread.id}, ${u.type}, ${u.bytes.length}, ${key})`;
      }
      // Links in a BCB message (LNP34): each public page is read and kept like a file. One
      // that can't be read is named to the BCB, which tells them.
      let unread = "";
      if (where.bcb)
        for (const link of linksIn(checked.text)) {
          const own = h.personId === null ? null : await ownSpaceName(kit, h.personId, link);
          const ownText =
            own === null || h.personId === null ? null : await readSpaceFile(kit, h.personId, own);
          if (own !== null && ownText !== null) {
            docs.push({ name: own, kind: SPACE_KIND, words: ownText, size: ownText.length });
            continue;
          }
          const got = await kit.pages.read(link);
          const read = got.ok ? await docWords(linkName(got.address, got.type), got.bytes) : null;
          if (!got.ok || read === null || "problem" in read) {
            const why = !got.ok ? got.why : read !== null && "problem" in read ? read.problem : "";
            unread += `\n- ${link}: ${why}`;
            continue;
          }
          const title = /<title[^>]*>([^<]{1,200})<\/title>/i.exec(
            new TextDecoder().decode(got.bytes),
          );
          docs.push({
            name: short(title?.[1] ?? got.address, 120),
            kind: `${LINK_KIND}, ${read.kind}`,
            words: `From ${got.address}\n\n${safeForAi(read.words)}`,
            size: got.bytes.length,
          });
        }
      // Ask Assistant (LNP36): what their past chats say about the question goes with it.
      if (where.bcb && h.personId !== null && text(form, "past") === "yes") {
        const words = await pastFinds(kit.db, h.personId, checked.text);
        docs.push({
          name: short(checked.text, 80),
          kind: PAST_KIND,
          words,
          size: words.length,
        });
      }
      for (const d of docs)
        await kit.db.sql`
          insert into assistants_docs (id, message_id, thread_id, name, kind, words, size)
          values (${newId()}, ${messageId}, ${thread.id}, ${d.name}, ${d.kind}, ${d.words}, ${d.size})`;
      // Stop (LNP32): the browser names the message; once Stop is pressed for that name, no
      // more AI calls are made for it, and an answer that still comes is thrown away, unpaid.
      const ask = /^[0-9a-z-]{6,40}$/.test(text(form, "ask")) ? text(form, "ask") : "";
      const stopped = async (): Promise<boolean> => {
        if (ask === "") return false;
        const rows = await kit.db.sql<{ ask: string }[]>`
          select ask from assistants_stops where ask = ${ask} and holder = ${h.key}`;
        return rows.length > 0;
      };
      if (await stopped()) return back();
      // A real cut-off (LNP32b): Stop also cuts the AI call that's running, so it stops writing
      // and stops costing. Kept in memory on this server while the answer is being made.
      const cut = ask === "" ? null : new AbortController();
      if (cut !== null) running.set(`${h.key} ${ask}`, cut);
      const stop = cut === null ? {} : { stop: cut.signal };
      const onTour = h.personId === null ? null : await tourStepFor(kit.db, h.personId);
      const part = await instructionsFor(kit.db, kind.helper);
      // The BCB: its own instructions (teachers' added), what this chat is for, what it knows
      // about them from Your Interests, Needpedia's notes, and its own moves (LNP32). No site
      // tours or post context.
      // What it reads (LNP33) is lettered, kept under its answer, and can be greyed per chat.
      type Brief = { system: string; letters: Map<string, string>; sent: Read[] };
      const bcbSystem = async (
        t: ThreadRow,
        others: OtherThread[],
        all: MessageRow[],
      ): Promise<Brief> => {
        // A later session of a thread (LNP36b) gets what its thread's earlier sessions said.
        const key = threadKeyOf(t);
        const built = key === "interests" || key === "needpedia" || key === "own-systems";
        const base =
          h.personId === null
            ? { purpose: "", reads: [] }
            : await bcbBrief(kit.db, h.personId, t.id, built ? key : "");
        const more =
          h.personId === null || key === "" || t.pin !== ""
            ? { purpose: "", reads: [] }
            : await threadBrief(kit.db, h.personId, key, t.id);
        const brief = {
          purpose: base.purpose !== "" ? base.purpose : more.purpose,
          reads: [...base.reads, ...more.reads],
        };
        const lf = teacher === null ? null : await leapfrogRead(kit.db);
        const reads: Read[] = [];
        // Files they attached in this chat, the newest eight (LNP34).
        const files = (await docsIn(kit.db, t.id)).slice(-8).map(docRead);
        for (const r of [
          ...brief.reads,
          ...files,
          ...(lf === null ? [] : [lf]),
          ...(await knowledgePieces(kit, c, kind.part, checked.text)),
        ])
          if (!reads.some((x) => x.key === r.key)) reads.push(r);
        const rb = readsBrief(reads, await readGreys(kit.db, t.id));
        const system =
          part +
          (teacher === null
            ? ""
            : `\n\n${await instructionsFor(kit.db, "Teacher")}` + teacherBrief(teacher)) +
          brief.purpose +
          (rb.text === "" ? "" : `\n\nWhat you read for this answer:${rb.text}`) +
          (h.personId === null ? "" : (await settingsHow(kit.db, h.personId)) + SERVERS_YVONNE) +
          BOXES +
          (h.personId === null || !where.bcb ? "" : await receptionHow(kit, h.personId)) +
          (uploads.length > 0 ? PICTURE_NOTE : "") +
          (unread === ""
            ? ""
            : `\n\nLinks in their newest message that couldn't be read:${unread}`) +
          greyedRuns(all) +
          bcbMoves(others, others.length > 0) +
          (h.personId === null ? "" : await spaceHow(kit, h.personId)) +
          (h.personId === null ? "" : await serversHow(kit, h.personId, t.id));
        return { system, letters: rb.letters, sent: rb.sent };
      };
      const yvonneSystem = async (): Promise<string> =>
        (await instructionsFor(kit.db, "Yvonne")) +
        (part === "" ? "" : `\n\nFor this conversation:\n${part}`) +
        (teacher === null ? "" : teacherBrief(teacher)) +
        (await knowledgeFor(kit, c, kind.part, checked.text)) +
        (await postContext(kit, c, where.post)) +
        (where.group === "" ? "" : (await groupBrief(kit.db, actor, where.group)) + TASK_HOW) +
        (h.personId === null ? "" : tourHow(await savedTours(kit.db)) + tourContext(onTour)) +
        (h.personId === null ? "" : (await settingsHow(kit.db, h.personId)) + SERVERS_YVONNE) +
        (uploads.length > 0 ? PICTURE_NOTE : "") +
        (await supportHow(kit.db, checked.text, actor)) +
        (await rightNow(kit, h.personId));
      // One answer in a chat: its kept messages (a BCB's without the greyed ones, each with its
      // number), the quick model first, and a question it hands on to the deep one.
      type Answered = {
        answer: string;
        written: number;
        cost: number;
        all: MessageRow[];
        letters: Map<string, string>;
        sent: Read[];
      };
      const answerIn = async (t: ThreadRow, others: OtherThread[]): Promise<Answered> => {
        const all = await messagesOf(kit.db, t.id);
        const past = (where.bcb ? all.filter((m) => !m.junk) : all).slice(-KEEP_MESSAGES);
        const numberOf = new Map(all.map((m, i) => [m.id, i + 1]));
        const pictures = await picturesIn(kit.db, t.id);
        const seen = new Set(past.slice(-PICTURE_MESSAGES).map((m) => m.id));
        const hasPictures = [...pictures.keys()].some((id) => seen.has(id));
        const brief = where.bcb
          ? await bcbSystem(t, others, all)
          : { system: await yvonneSystem(), letters: new Map<string, string>(), sent: [] };
        const { system, letters, sent } = brief;
        // A message with files says which read each one is (LNP34).
        const letterOf = new Map([...letters].map(([l, k]) => [k, l]));
        const filesOf = new Map<string, Doc[]>();
        if (where.bcb)
          for (const d of await docsIn(kit.db, t.id))
            filesOf.set(d.message_id, [...(filesOf.get(d.message_id) ?? []), d]);
        const attached = (id: string): string =>
          (filesOf.get(id) ?? [])
            .map((d) => {
              const l = letterOf.get(`${DOC_READ}${d.id}`);
              const which = l === undefined ? "too old to be sent" : `(read ${l})`;
              return isLink(d)
                ? `\n[You read the page they linked: ${d.name}, ${which}]`
                : `\n[They attached a file: ${d.name}, ${which}]`;
            })
            .join("");
        const messages: AiMessage[] = [];
        for (const m of past) {
          const role = m.role === "user" ? ("user" as const) : ("assistant" as const);
          const shared: AiPicture[] = [];
          if (seen.has(m.id))
            for (const p of pictures.get(m.id) ?? []) {
              const file = await kit.files.get(p.file_key);
              const type = file === null ? null : pictureType(file.bytes);
              if (file !== null && type !== null) shared.push({ type, bytes: file.bytes });
            }
          const words = where.bcb
            ? `(message ${numberOf.get(m.id) ?? 0}) ${m.body}${attached(m.id)}`
            : m.body;
          messages.push(
            shared.length === 0 ? { role, text: words } : { role, text: words, pictures: shared },
          );
        }
        const ai = own ?? kit.ai;
        if (ai === null) return { answer: "", written: 0, cost: 0, all, letters, sent };
        const deepFirst = where.bcb && (effort === "high" || effort === "max");
        const r = await ai.reply({
          system,
          messages,
          level: deepFirst ? "deep" : "quick",
          ...stop,
        });
        const firstWritten = deepFirst ? r.written * DEEP_COST : r.written;
        let out = {
          answer: r.text.trim(),
          written: firstWritten,
          cost: r.cost,
          all,
          letters,
          sent,
        };
        const mayGoDeeper = !deepFirst;
        if (mayGoDeeper && marksOf(out.answer).has("deeper") && !(await stopped())) {
          const deepSystem = system + DEEP_NOTE + (hasPictures ? DEEP_PICTURE_NOTE : "");
          const d = await ai.reply({ system: deepSystem, messages, level: "deep", ...stop });
          // The deeper model came back empty (it can spend all its room thinking): keep the first.
          out = {
            answer: d.text.trim() === "" ? out.answer : d.text.trim(),
            written: out.written + d.written * DEEP_COST,
            cost: out.cost + d.cost,
            all,
            letters,
            sent,
          };
        }
        return out;
      };
      let answer = "";
      let written = 0;
      let cost = 0;
      let all: MessageRow[] = [];
      let letters = new Map<string, string>();
      let sent: Read[] = [];
      let marks = new Set<string>();
      let changed = false;
      let switchedTo = "";
      let partCredits = 0;
      try {
        const switching =
          where.bcb && h.personId !== null && (await autoSwitchOn(kit.db, h.personId));
        const others =
          switching && h.personId !== null ? await otherThreads(kit.db, h.personId, thread.id) : [];
        let r = await answerIn(thread, others);
        // The BCB switched threads (LNP32): the message moves there and that thread answers.
        const pick = switching ? SWITCH_MARK.exec(r.answer) : null;
        if (pick !== null) {
          const target = others[Number(pick[1]) - 1];
          const moved = target === undefined ? null : await ownThread(kit.db, h, target.id);
          if (moved !== null && !(await stopped())) {
            const from = thread;
            await kit.db.sql`
              update assistants_messages set thread_id = ${moved.id} where id = ${messageId}`;
            await kit.db.sql`
              update assistants_pictures set thread_id = ${moved.id} where message_id = ${messageId}`;
            await kit.db.sql`
              update assistants_docs set thread_id = ${moved.id} where message_id = ${messageId}`;
            switchedTo = await leftBehind(kit.db, from);
            thread = moved;
          }
          if (!(await stopped())) {
            const again = await answerIn(thread, []);
            r = {
              ...again,
              written: r.written + again.written,
              cost: r.cost + again.cost,
            };
          }
        }
        // Peeking back (LNP33): it asked for greyed messages or reads again; they come back and
        // it answers once more (no switching), and may grey them again in that answer. Reading on
        // (LNP35): it asked for another part of a long file; it gets it and answers once more.
        // At most three more answers for one message.
        const readAlready = new Set<string>();
        for (let round = 0; where.bcb && round < effortRounds(effort); round++) {
          const peek = markedBy(r.answer, UNGREY_MARK);
          const onward = readOnOf(r.answer);
          const own = (h.personId === null ? [] : readFilesOf(r.answer)).filter(
            (n) => !readAlready.has(n),
          );
          if (peek.numbers.length + peek.letters.length + onward.length + own.length === 0) break;
          if (await stopped()) break;
          // Reading their own file (LNP38): its exact text comes like a file they attached.
          for (const name of own) {
            readAlready.add(name);
            const words = h.personId === null ? null : await readSpaceFile(kit, h.personId, name);
            const kept = words ?? `There's no ${name} in their space.`;
            await kit.db.sql`
              insert into assistants_docs (id, message_id, thread_id, name, kind, words, size)
              values (${newId()}, ${messageId}, ${thread.id}, ${name}, ${SPACE_KIND},
                ${kept}, ${kept.length})`;
          }
          if (onward.length > 0) {
            const docs = new Map((await docsIn(kit.db, thread.id)).map((d) => [d.id, d]));
            for (const o of onward) {
              const d = docs.get((r.letters.get(o.letter) ?? "").slice(DOC_READ.length));
              if (d === undefined) continue;
              const parts = partsOf(d.words);
              const part = Math.min(
                parts - 1,
                Math.max(0, o.part === null ? d.part + 1 : o.part - 1),
              );
              await kit.db.sql`
                update assistants_docs set part = ${part} where id = ${d.id} and thread_id = ${thread.id}`;
              const letters = d.words.slice(part * DOC_SENT, (part + 1) * DOC_SENT).length;
              partCredits += Math.max(DOC_LEAST, Math.ceil(letters / 20));
            }
          }
          for (const n of peek.numbers) {
            const m = r.all[n - 1];
            if (m !== undefined && m.junk)
              await kit.db.sql`
                update assistants_messages set junk = false, junk_note = ''
                where id = ${m.id} and thread_id = ${thread.id}`;
          }
          for (const l of peek.letters) {
            const key = r.letters.get(l);
            if (key !== undefined) await ungreyRead(kit.db, thread.id, key);
          }
          const again = await answerIn(thread, []);
          r = { ...again, written: r.written + again.written, cost: r.cost + again.cost };
        }
        answer = r.answer;
        written = r.written;
        cost = r.cost;
        all = r.all;
        letters = r.letters;
        sent = r.sent;
        marks = marksOf(answer);
        if (await stopped()) answer = "";
        else if (h.personId !== null) changed = await actOnSettings(kit.db, h.personId, answer);
        if (!(await stopped())) answer = await actOnServers(kit, h.personId, answer);
        else
          answer = answer
            .replace(FEED_MARK, "")
            .replace(METER_MARK, "")
            .replace(LOOK_MARK, "")
            .replace(SETTINGS_MARK, "");
        // Subscriptions Yvonne put together (LNP43).
        if (!(await stopped()) && !where.bcb)
          answer = await actOnSubscribe(
            kit,
            h.key,
            h.personId,
            h.personId === null ? "" : ((await nameOf(kit.db, h.personId)) ?? "Someone"),
            h.personId === null ? "" : ((await kit.auth.emailOfPerson(h.personId)) ?? ""),
            answer,
          );
        answer = answer.replace(MARKS, "").trim();
        if (where.bcb) answer = answer.replace(SWITCH_MARK, "").replace(READ_FILE_MARK, "").trim();
        if (answer === "" && marks.size > 0 && !(await stopped()))
          answer = "I can't help with that one.";
      } catch (e) {
        answer = "";
        if (!(await stopped())) console.log(`AI helper answer failed: ${String(e)}`);
      } finally {
        if (cut !== null) running.delete(`${h.key} ${ask}`);
      }
      // Stopped: nothing saved, nothing charged.
      if (await stopped()) {
        await kit.db.sql`update assistants_threads set updated_at = now() where id = ${thread.id}`;
        return back();
      }
      if (answer === "") {
        await kit.db.sql`update assistants_threads set updated_at = now() where id = ${thread.id}`;
        return back(
          `note=${encodeURIComponent("The AI helper did not answer. Please try again.")}`,
        );
      }
      // Messages the BCB greyed out (never the one just sent), and reads, with its note.
      let greyed = 0;
      if (where.bcb) {
        const marked = markedBy(answer, GREY_MARK);
        const wanted = new Set(marked.numbers);
        const ids = all
          .filter((m, i) => wanted.has(i + 1) && m.id !== messageId && !m.junk)
          .map((m) => m.id);
        for (const id of ids)
          await kit.db.sql`
            update assistants_messages set junk = true, junk_note = ${marked.note}
            where id = ${id} and thread_id = ${thread.id}`;
        greyed = ids.length;
        for (const l of marked.letters) {
          const key = letters.get(l);
          if (key !== undefined && key !== INTERESTS_READ)
            await greyRead(kit.db, thread.id, key, marked.note);
        }
        // New notes on things already greyed (LNP34): they stay greyed.
        const renoted = markedBy(answer, NOTE_MARK);
        if (renoted.note !== "") {
          const which = new Set(renoted.numbers);
          for (const m of all.filter((x, i) => which.has(i + 1) && x.junk))
            await kit.db.sql`
              update assistants_messages set junk_note = ${renoted.note}
              where id = ${m.id} and thread_id = ${thread.id}`;
          for (const l of renoted.letters) {
            const key = letters.get(l);
            if (key !== undefined) await renoteRead(kit.db, thread.id, key, renoted.note);
          }
        }
        // A short closing message (thanks, perfect) ends the task even when the BCB missed it;
        // not in the three threads on the side, which go on and on.
        if (thread.pin === "" && !isDone(answer) && closesTask(checked.text))
          answer += "\n[[task-done]]";
        answer = keptAnswer(answer);
        // Files the BCB wrote go into the person's own space (LNP37).
        if (h.personId !== null) answer = await saveFilesIn(kit, h.personId, answer);
        if (answer === "") answer = "OK.";
      }
      // A saved tour the helper picked again costs nothing; a new one is kept for others too,
      // unless the helper marked it only for this person. Either shows a Start tour button.
      const again = h.personId === null ? null : await reusedTour(kit.db, answer);
      const made = h.personId === null || again !== null ? null : tourFromAnswer(answer);
      if (again !== null) {
        answer = `${again.rest || `The tour "${again.title}" is ready.`}\n[[start-tour:${again.id}]]`;
      } else if (made !== null && h.personId !== null) {
        const tourId = await makeTour(kit.db, {
          title: made.title,
          steps: made.steps,
          listed: false,
          personId: made.onlyMe ? h.personId : null,
          madeBy: "ai",
        });
        answer = `${made.rest || `Your tour "${made.title}" is ready.`}\n[[start-tour:${tourId}]]`;
      }
      // Tasks she added or changed on the post they're on (LNP45c), saved as them.
      answer = await taskMarks(kit, actor, where.post, answer, where.group);
      // Take me there (LNP45b): only when no tour was made; one page a message.
      // LNP46: go-now, or a yes / take me there from them, moves them without the button.
      const go = GO_MARK.exec(answer);
      if (go !== null && again === null && made === null) {
        const address = siteAddress(go[2] ?? "");
        const now = go[1] === "-now" || wantsToGo(checked.text) ? " now" : "";
        const rest = answer.replace(GO_ALL, "").trim();
        if (address === null) answer = rest;
        else if (h.personId === null) answer = `${rest}\n[[go-page:${address}${now}]]`;
        else {
          const tourId = await makeTour(kit.db, {
            title: GO_TITLE,
            steps: [{ address, words: (go[3] ?? "").trim().slice(0, 1500) }],
            listed: false,
            personId: h.personId,
            madeBy: "ai",
          });
          answer = `${rest}\n[[go-tour:${tourId}${now}]]`;
        }
      } else answer = answer.replace(GO_ALL, "").trim();
      answer += await actOnMarks(kit, h, thread.id, marks, checked.text);
      // A teacher's space pays in dollars from its meter, not in credits (LNP30).
      if (teacher !== null && !free && own === null)
        answer += await chargeTeacher(kit, teacher, cost);
      const answerId = newId();
      await kit.db.sql`
        insert into assistants_messages (id, thread_id, role, body)
        values (${answerId}, ${thread.id}, 'assistant', ${answer})`;
      for (const r of sent)
        await kit.db.sql`
          insert into assistants_reads (message_id, key, title)
          values (${answerId}, ${r.key}, ${r.title.slice(0, 200)})
          on conflict (message_id, key) do nothing`;
      const shown = where.bcb
        ? runText(savedText(withoutMoves(shownAnswer(answer))))
        : withoutDrafts(shownAnswer(answer));
      await kit.db.sql`
        update assistants_threads set last_message = ${short(shown, 250)},
          updated_at = now()
        where id = ${thread.id}`;
      await kit.db.sql`
        update assistants_credits
        set credits = credits - ${free || own !== null || teacher !== null ? 0 : written + uploads.length * PICTURE_CREDITS + docCredits(docs) + partCredits},
          updated_at = now()
        where holder = ${h.key}`;
      const extras = [
        changed ? "changed=yes" : "",
        greyed > 0 ? `greyed=${greyed}` : "",
        switchedTo === "" ? "" : `switched=${switchedTo}&moved=${messageId}.${answerId}`,
      ].filter((x) => x !== "");
      return back(extras.join("&"));
    });

    // Stop (LNP32): records that the person pressed Stop for the message their browser named.
    router.post("/stop", async (c) => {
      const form = await c.req.parseBody();
      const ask = text(form, "ask");
      if (/^[0-9a-z-]{6,40}$/.test(ask)) {
        const h = holderOf(c);
        await kit.db.sql`
          insert into assistants_stops (ask, holder) values (${ask}, ${h.key})
          on conflict (ask) do nothing`;
        await kit.db.sql`delete from assistants_stops where at < now() - interval '2 days'`;
        running.get(`${h.key} ${ask}`)?.abort();
      }
      return c.body(null, 204);
    });

    // Auto-switch on or off for the person's BCB (LNP32b; off unless they turn it on).
    router.post("/auto-switch", async (c) => {
      const form = await c.req.parseBody();
      const h = holderOf(c);
      if (h.personId !== null) await setAutoSwitch(kit.db, h.personId, text(form, "on") === "yes");
      const at = text(form, "thread");
      return c.redirect(isId(at) ? `/BCB?thread=${at}#end` : "/BCB", 303);
    });

    // Undo a switch (LNP32): the message and its answer go back where they were sent (a new
    // chat again when they were sent in a new one).
    router.post("/unswitch", async (c) => {
      const form = await c.req.parseBody();
      const h = holderOf(c);
      const to = await ownThread(kit.db, h, text(form, "to"));
      const ids = text(form, "moved").split(".").filter(isId).slice(0, 4);
      if (to === null || ids.length === 0) return c.redirect("/BCB", 303);
      let from = await ownThread(kit.db, h, text(form, "from"));
      if (from === null || from.assistant !== to.assistant) {
        const first = await kit.db.sql<{ body: string }[]>`
          select body from assistants_messages where id = ${ids[0] ?? ""} and thread_id = ${to.id}`;
        const id = newId();
        await kit.db.sql`
          insert into assistants_threads (id, person_id, visitor_id, assistant, title)
          values (${id}, ${h.personId}, ${h.visitorId}, ${to.assistant},
            ${short(first[0]?.body ?? "", 80) || "A picture"})`;
        from = await ownThread(kit.db, h, id);
        if (from === null) return c.redirect("/BCB", 303);
      }
      for (const id of ids) {
        await kit.db.sql`
          update assistants_messages set thread_id = ${from.id}, at = now()
          where id = ${id} and thread_id = ${to.id}`;
        await kit.db.sql`
          update assistants_pictures set thread_id = ${from.id} where message_id = ${id}
            and thread_id = ${to.id}`;
        await kit.db.sql`
          update assistants_docs set thread_id = ${from.id} where message_id = ${id}
            and thread_id = ${to.id}`;
      }
      await refreshLast(kit.db, to.id);
      await refreshLast(kit.db, from.id);
      const where = { inBar: false, post: "", group: "", bcb: from.assistant === BCB };
      return c.redirect(chatAddress(where, from.id), 303);
    });

    // A read greyed out or back by the person (LNP33): on=yes greys it in that chat.
    router.post("/reads/grey", async (c) => {
      const form = await c.req.parseBody();
      const t = await ownThread(kit.db, holderOf(c), text(form, "thread"));
      const key = text(form, "key");
      if (t !== null && /^[0-9a-z-]{1,40}$/.test(key) && key !== INTERESTS_READ) {
        if (text(form, "on") === "yes") await greyRead(kit.db, t.id, key, "greyed by you");
        else await ungreyRead(kit.db, t.id, key);
      }
      const back = text(form, "back");
      return c.redirect(/^\/(BCB|AI|assistants)[^\s]*$/.test(back) ? back : "/BCB", 303);
    });

    // Un-grey (LNP32): a message the BCB greyed out is sent to it again.
    router.post("/messages/:id/keep", async (c) => {
      const form = await c.req.parseBody();
      const rows = await kit.db.sql<{ thread_id: string }[]>`
        select thread_id from assistants_messages where id = ${c.req.param("id")}`;
      const t = await ownThread(kit.db, holderOf(c), rows[0]?.thread_id ?? "");
      if (t !== null)
        await kit.db
          .sql`update assistants_messages set junk = false, junk_note = '' where id = ${c.req.param("id")}`;
      const back = text(form, "back");
      return c.redirect(/^\/(BCB|AI|assistants)[^\s]*$/.test(back) ? back : "/BCB", 303);
    });

    // Give Feedback (LNP32): kept for the master admin, who reads them on the AI feedback page.
    router.post("/feedback", async (c) => {
      const form = await c.req.parseBody();
      const h = holderOf(c);
      const t = await ownThread(kit.db, h, text(form, "thread"));
      const back = text(form, "back");
      const to = /^\/(BCB|AI|assistants)[^\s]*$/.test(back) ? back.replace("#end", "") : "/BCB";
      const rating = RATINGS.includes(text(form, "rating")) ? text(form, "rating") : "";
      const words = text(form, "words").trim().slice(0, 2000);
      if (t === null || (rating === "" && words === "")) return c.redirect(to, 303);
      const checked =
        words === "" ? { ok: true as const, text: "" } : await kit.doorIn.takeIn(words, "site");
      if (!checked.ok) return c.redirect(to, 303);
      await kit.db.sql`
        insert into assistants_feedback (id, thread_id, holder, person_id, assistant, rating, words)
        values (${newId()}, ${t.id}, ${h.key}, ${h.personId}, ${t.assistant}, ${rating},
          ${checked.text})`;
      const said = encodeURIComponent("Thanks for the feedback! Tony reads every one.");
      return c.redirect(`${to}${to.includes("?") ? "&" : "?"}note=${said}#end`, 303);
    });

    // The AI feedback page (LNP32): every rating and comment, newest first, for the master admin.
    router.get("/feedback", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "assistants.read-all-chats")) return c.notFound();
      const rows = await kit.db.sql<
        {
          id: string;
          thread_id: string | null;
          assistant: string;
          rating: string;
          words: string;
          at: Date;
          name: string | null;
        }[]
      >`
        select f.id, f.thread_id, f.assistant, f.rating, f.words, f.at, p.name
        from assistants_feedback f left join accounts_people p on p.person_id = f.person_id
        order by f.at desc limit 300`;
      const body = (
        <div class="admin-page">
          <h1>AI feedback</h1>
          <p class="meta">
            What people said with Give Feedback under their chats, newest first.{" "}
            <a href="/assistants/admin">All chats</a>
          </p>
          {rows.length === 0 ? <p>No feedback yet.</p> : null}
          <ul class="ai-feedback">
            {rows.map((r) => (
              <li>
                <strong>{r.rating || "No rating"}</strong> {r.assistant === BCB ? "BCB" : "Yvonne"}{" "}
                {NONE} {r.name ?? "a visitor"} {NONE} {when(r.at)}
                {r.words === "" ? null : <div>{r.words}</div>}
                {r.thread_id === null ? null : (
                  <div>
                    <a href={`/assistants/admin/${r.thread_id}`}>Read the chat</a>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      );
      return screen(c, kit, "AI feedback", body);
    });

    // Deletes one of the person's own chats.
    router.post("/threads/:id/delete", async (c) => {
      const t = await ownThread(kit.db, holderOf(c), c.req.param("id"));
      if (t !== null) {
        await dropPictureFiles(kit, [t.id]);
        await kit.db.sql`delete from assistants_threads where id = ${t.id}`;
      }
      return c.redirect(t !== null && t.assistant === BCB ? "/BCB" : "/AI", 303);
    });

    // Renaming a chat (LNP36, from the Nexus BCB's chat menu). The three threads keep their names.
    router.post("/threads/:id/rename", async (c) => {
      const form = await c.req.parseBody();
      const t = await ownThread(kit.db, holderOf(c), c.req.param("id"));
      const title = text(form, "title").replace(/\s+/g, " ").trim().slice(0, 120);
      if (t !== null && t.pin === "" && title !== "")
        await kit.db.sql`update assistants_threads set title = ${title} where id = ${t.id}`;
      const where: Where = { inBar: false, post: "", group: "", bcb: t?.assistant === BCB };
      return c.redirect(chatAddress(where, t?.id ?? null), 303);
    });

    // Task done (LNP36, as in the Nexus BCB): the BCB writes what's worth carrying over, and a new
    // chat opens with it. Without the AI or credit, the new chat just opens.
    // Your BCB posts (LNP37, at /BCB/posts; Tony: "There should be a place they can go to see
    // all their BCB online posts. Let's make it /bcb/posts."): the pages and files the person's
    // BCB made for them, each with its link, Rename and Delete.
    // A person's own servers (LNP42), at /AI/servers: their BCB's commands run there when they
    // press Run in the chat.
    router.get("/servers", async (c) => {
      const me = whoIs(c)?.personId ?? null;
      if (me === null) return c.redirect("/accounts/sign-in", 302);
      const note = (c.req.query("note") ?? "").slice(0, 300);
      const body = <ServersPage list={await serversOf(kit.db, me)} note={note} />;
      return screen(c, kit, "Your servers", body);
    });
    // Supporting Needpedia (LNP42e), at /support: subscribe, or say you'd like to donate.
    router.get("/support", async (c) => {
      const me = whoIs(c)?.personId ?? null;
      const email = me === null ? "" : ((await kit.auth.emailOfPerson(me)) ?? "");
      const note = (c.req.query("note") ?? "").slice(0, 300);
      const subs = me === null ? [] : await subscriptionsOf(kit.db, me);
      const payId = (c.req.query("pay") ?? "").slice(0, 40);
      const pay = me === null || payId === "" ? null : await payStartOf(kit, me, payId);
      const body = (
        <SupportPage
          signedIn={me !== null}
          email={email}
          note={note}
          subs={subs}
          pay={pay}
          payReady={kit.payments.ready}
        />
      );
      return screen(c, kit, "Support Needpedia", body);
    });
    router.post("/support", async (c) => {
      const h = holderOf(c);
      const form = await c.req.parseBody();
      const me = h.personId;
      const said = await supportAsked(
        kit,
        h.key,
        me,
        me === null ? "" : ((await nameOf(kit.db, me)) ?? "Someone"),
        me === null ? "" : ((await kit.auth.emailOfPerson(me)) ?? ""),
        {
          kind: text(form, "kind"),
          email: text(form, "email"),
          said: text(form, "said"),
          what: text(form, "what"),
          dollars: text(form, "dollars"),
          often: text(form, "often"),
        },
      );
      const to = text(form, "kind") === "subscribe" ? "#subscribe" : "#tell-us";
      const pay = said.payId === "" ? "" : `&pay=${said.payId}`;
      return c.redirect(`${SUPPORT_ADDRESS}?note=${encodeURIComponent(said.said)}${pay}${to}`, 303);
    });
    // PayPal's button finished (LNP44): the person approved, so it's checked with PayPal.
    router.post("/support/paid", async (c) => {
      const me = whoIs(c)?.personId ?? null;
      if (me === null) return c.redirect("/accounts/sign-in", 302);
      const form = await c.req.parseBody();
      const order = text(form, "order_id").trim();
      const said =
        order !== ""
          ? await oncePaid(kit, me, text(form, "id"), order, giveCredits)
          : await subscriptionPaid(
              kit,
              me,
              text(form, "id"),
              text(form, "paypal_id").trim(),
              giveCredits,
            );
      return c.redirect(`${SUPPORT_ADDRESS}?note=${encodeURIComponent(said)}#subscribe`, 303);
    });
    // Stopping a subscription (LNP43c), from the Support page or Settings.
    router.post("/support/stop", async (c) => {
      const me = whoIs(c)?.personId ?? null;
      if (me === null) return c.redirect("/accounts/sign-in", 302);
      const form = await c.req.parseBody();
      const said = await stopSubscription(
        kit,
        me,
        (await nameOf(kit.db, me)) ?? "Someone",
        text(form, "id"),
      );
      const toSettings = text(form, "back") === "/Settings#subscriptions";
      const back = toSettings ? "/Settings" : SUPPORT_ADDRESS;
      const mark = toSettings ? "#subscriptions" : "#subscribe";
      return c.redirect(`${back}?note=${encodeURIComponent(said)}${mark}`, 303);
    });
    router.get("/servers/help", (c) => screen(c, kit, "Your servers: help", <ServersHelp />));
    const serversBack = (c: Context, said: string) =>
      c.redirect(
        `${SERVERS_ADDRESS}${said === "" ? "" : `?note=${encodeURIComponent(said)}`}`,
        303,
      );
    router.post("/servers", async (c) => {
      const me = whoIs(c)?.personId ?? null;
      if (me === null) return c.redirect("/accounts/sign-in", 302);
      const form = await c.req.parseBody();
      const said = await addServer(kit, me, {
        name: text(form, "name"),
        host: text(form, "host"),
        port: text(form, "port"),
        login: text(form, "login"),
      });
      return serversBack(c, said);
    });
    router.post("/servers/check", async (c) => {
      const me = whoIs(c)?.personId ?? null;
      if (me === null) return c.redirect("/accounts/sign-in", 302);
      const form = await c.req.parseBody();
      return serversBack(c, await checkServer(kit, me, text(form, "id")));
    });
    router.post("/servers/forget-key", async (c) => {
      const me = whoIs(c)?.personId ?? null;
      if (me === null) return c.redirect("/accounts/sign-in", 302);
      const form = await c.req.parseBody();
      return serversBack(c, await forgetHostKey(kit.db, me, text(form, "id")));
    });
    router.post("/servers/remove", async (c) => {
      const me = whoIs(c)?.personId ?? null;
      if (me === null) return c.redirect("/accounts/sign-in", 302);
      const form = await c.req.parseBody();
      return serversBack(c, await removeServer(kit.db, me, text(form, "id")));
    });
    // Run (LNP42): one command block of a BCB answer, on the person's own server.
    router.post("/servers/run", async (c) => {
      const me = whoIs(c)?.personId ?? null;
      if (me === null) return c.redirect("/accounts/sign-in", 302);
      const form = await c.req.parseBody();
      const message = text(form, "message");
      const n = Number(text(form, "n"));
      if (!isId(message) || !Number.isInteger(n) || n < 0 || n > 50) return c.redirect("/BCB", 303);
      const r = await runOne(kit, c, me, message, n, text(form, "password"), BCB);
      if (r.thread === "") return c.redirect("/BCB", 303);
      const where: Where = { inBar: false, post: "", group: "", bcb: true };
      const extra = r.note === "" ? "" : `note=${encodeURIComponent(r.note)}`;
      const back = chatAddress(where, r.thread, extra).replace(/#end$/, `#run-${message}-${n}`);
      return c.redirect(back, 303);
    });
    // A person's own AI key (LNP41), at /AI/key.
    router.get("/key", async (c) => {
      const me = whoIs(c)?.personId ?? null;
      if (me === null) return c.redirect("/accounts/sign-in", 302);
      const note = (c.req.query("note") ?? "").slice(0, 300);
      const body = (
        <OwnKeyPage
          k={await ownKeyOf(kit.db, me)}
          note={note}
          groupOn={await inGroupSymposiums(kit.db, me)}
        />
      );
      return screen(c, kit, "Your own AI key", body);
    });
    const keyBack = (c: Context, said: string) =>
      c.redirect(
        `${OWN_KEY_ADDRESS}${said === "" ? "" : `?note=${encodeURIComponent(said)}`}`,
        303,
      );
    router.post("/key", async (c) => {
      const me = whoIs(c)?.personId ?? null;
      if (me === null) return c.redirect("/accounts/sign-in", 302);
      const form = await c.req.parseBody();
      const said = await saveOwnKey(
        kit,
        me,
        text(form, "company"),
        text(form, "ai_key"),
        text(form, "limit"),
      );
      return keyBack(c, said);
    });
    router.post("/key/model", async (c) => {
      const me = whoIs(c)?.personId ?? null;
      if (me === null) return c.redirect("/accounts/sign-in", 302);
      const form = await c.req.parseBody();
      return keyBack(c, await setOwnModel(kit.db, me, text(form, "model")));
    });
    // Group symposiums on or off (LNP41b): one choice, switched from /AI/key or Settings.
    router.post("/group-symposiums", async (c) => {
      const me = whoIs(c)?.personId ?? null;
      if (me === null) return c.redirect("/accounts/sign-in", 302);
      const form = await c.req.parseBody();
      const on = text(form, "on") === "yes";
      await setGroupSymposiums(kit.db, me, on);
      const said = `Group Symposiums are ${on ? "on" : "off"} for you.`;
      const back = text(form, "back") === "/Settings" ? "/Settings" : OWN_KEY_ADDRESS;
      return c.redirect(
        `${back}?note=${encodeURIComponent(said)}${back === OWN_KEY_ADDRESS ? "" : "#group-symposiums"}`,
        303,
      );
    });
    router.post("/key/limit", async (c) => {
      const me = whoIs(c)?.personId ?? null;
      if (me === null) return c.redirect("/accounts/sign-in", 302);
      const form = await c.req.parseBody();
      return keyBack(c, await setOwnLimit(kit.db, me, text(form, "limit")));
    });
    router.post("/key/check", async (c) => {
      const me = whoIs(c)?.personId ?? null;
      if (me === null) return c.redirect("/accounts/sign-in", 302);
      return keyBack(c, await recheckOwnKey(kit, me));
    });
    router.post("/key/remove", async (c) => {
      const me = whoIs(c)?.personId ?? null;
      if (me === null) return c.redirect("/accounts/sign-in", 302);
      await dropOwnKey(kit.db, me);
      return keyBack(c, "Your key is removed from Needpedia.");
    });
    router.get("/space", (c) => c.redirect("/BCB/posts", 301));
    router.get("/posts", async (c) => {
      const me = whoIs(c)?.personId ?? null;
      if (me === null) return c.redirect("/accounts/sign-in", 302);
      const space = await spaceOf(kit, me);
      const files = await spaceFiles(kit.db, me);
      const limitMb = await spaceLimitMb(kit.db, me);
      const link = (name: string) => `${space ?? ""}${name === "index.html" ? "" : name}`;
      const note = (c.req.query("note") ?? "").slice(0, 200);
      const body = (
        <div class="bcb-space-page">
          <h1>Your BCB posts</h1>
          <p>
            Your BCB puts pages and files online here when you ask it to make something you can open
            or share, like a page, a game or a tool. Anyone with the link can open them.
          </p>
          {note === "" ? null : <p class="bcb-space-note">{note}</p>}
          {space === null ? null : (
            <p>
              Your space:{" "}
              <a class="bcb-space-link" href={space} target="_blank" rel="noopener">
                {space}
              </a>
            </p>
          )}
          <p class="bcb-space-used">
            Used {sizeText(used(files))} of {limitMb} MB (
            {Math.min(100, Math.round((used(files) / (limitMb * 1024 * 1024)) * 100))}
            %). {SPACE_MORE}
          </p>
          {files.length === 0 ? (
            <p class="bcb-space-empty">
              Nothing here yet. Ask your BCB to make you something, for example: Make me a page
              about my favorite places.
            </p>
          ) : (
            <ul class="bcb-space-list">
              {files.map((f) => (
                <li>
                  <span class="bcb-space-name">{f.name}</span>
                  <a class="bcb-space-link" href={link(f.name)} target="_blank" rel="noopener">
                    {link(f.name)}
                  </a>
                  <span class="bcb-space-size">{sizeText(f.bytes)}</span>
                  <form class="bcb-space-rename" method="post" action="/assistants/space/rename">
                    <Hidden name="name" value={f.name} />
                    <input name="to" value={f.name} aria-label={`New name for ${f.name}`} />
                    <button class="bcb-small-btn" type="submit">
                      Rename
                    </button>
                  </form>
                  <form method="post" action="/assistants/space/delete">
                    <Hidden name="name" value={f.name} />
                    <button
                      class="bcb-small-btn"
                      type="submit"
                      onclick={`return confirm("Delete ${f.name} from your space?")`}
                    >
                      Delete
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          )}
          <p>
            <a class="button button-plain" href="/BCB">
              Back to your BCB
            </a>
          </p>
        </div>
      );
      return screen(c, kit, "Your BCB posts", body);
    });
    // Receptionists (LNP38, see reception.tsx): the owner's page, at /BCB/receptionist.
    router.get("/receptionist", async (c) => {
      const me = whoIs(c)?.personId ?? null;
      if (me === null) return c.redirect("/accounts/sign-in", 302);
      const notes = await ownerNotes(kit.db, me);
      // Test chats (LNP39): the one picked (?try=), or the newest if still fresh, or a new one.
      const fresh = c.req.query("try") === "new";
      const tried = fresh ? null : await askerChat(kit.db, me, `p${me}`, c.req.query("try") ?? "");
      const body = (
        <ReceptionSetup
          r={await receptionOf(kit.db, me)}
          address={await askAddress(kit, me)}
          notes={notes}
          chats={await ownerChats(kit.db, me)}
          saved={c.req.query("saved") === "yes"}
          tried={tried === null ? [] : await chatMessages(kit.db, tried.id)}
          tryChat={tried?.id ?? (fresh ? "new" : "")}
          pastTries={await pastChats(kit.db, me, `p${me}`)}
          note={(c.req.query("note") ?? "").slice(0, 300)}
          alerts={await alertChoices(kit.db, me)}
          phoneOk={(await levelOf(kit.db, me)) === "master_admin"}
        />
      );
      await markNotesSeen(kit.db, me);
      return screen(c, kit, "Receptionist", body);
    });
    router.post("/receptionist", async (c) => {
      const me = whoIs(c)?.personId ?? null;
      if (me === null) return c.redirect("/accounts/sign-in", 302);
      const form = await c.req.parseBody();
      await saveReception(kit.db, me, text(form, "on") === "yes", text(form, "sheet"));
      await saveAlerts(kit.db, me, form);
      return c.redirect("/receptionist?saved=yes", 303);
    });
    // Trying it (LNP38): the owner asks their own receptionist; nothing is passed on.
    router.post("/receptionist/try", async (c) => {
      const me = whoIs(c)?.personId ?? null;
      if (me === null) return c.redirect("/accounts/sign-in", 302);
      const form = await c.req.parseBody();
      const res = await ask(kit, {
        ownerId: me,
        asker: `p${me}`,
        askerPerson: me,
        askerName: (await nameOf(kit.db, me)) ?? "",
        ip: c.req.header("cf-connecting-ip") ?? "",
        words: text(form, "body"),
        free: await unlimited(kit, c),
        testing: true,
        chat: text(form, "chat"),
        rules: await instructionsFor(kit.db, "Receptionist"),
        know: await knowledgeFor(kit, c, "all", text(form, "body")),
      });
      const at = res.chat === undefined ? "" : `try=${res.chat}`;
      return c.redirect(
        res.ok || res.why === ""
          ? `/receptionist?${at}#end`
          : `/receptionist?${at}&note=${encodeURIComponent(res.why)}`,
        303,
      );
    });
    // Chats copied into a person's BCB by a program on their own computer (LNP39, Tony's Nexus
    // chats first). It sends one chat at a time with their import key; a chat sent again
    // replaces its earlier copy. Answers what happened as data.
    router.post("/bcb/import", async (c) => {
      const key = c.req.header("x-import-key") ?? "";
      if (key.length < 20) return c.json({ ok: false, why: "no key" }, 403);
      const owners = await kit.db.sql<{ person_id: string }[]>`
        select person_id from assistants_import_keys where key = ${key}`;
      const me = owners[0]?.person_id;
      if (me === undefined) return c.json({ ok: false, why: "wrong key" }, 403);
      let sent: unknown;
      try {
        sent = await c.req.json();
      } catch {
        return c.json({ ok: false, why: "not data" }, 400);
      }
      const one = (typeof sent === "object" && sent !== null ? sent : {}) as Record<
        string,
        unknown
      >;
      const source = typeof one["source"] === "string" ? one["source"] : "";
      if (!/^[a-z]{2,20}:[A-Za-z0-9._-]{1,120}$/.test(source))
        return c.json({ ok: false, why: "bad source" }, 400);
      const title = (typeof one["title"] === "string" ? one["title"] : "").slice(0, 200);
      const stamp = (v: unknown): Date => {
        const d = new Date(typeof v === "string" ? v : "");
        return Number.isNaN(d.getTime()) ? new Date() : d;
      };
      const made = stamp(one["created_at"]);
      const changed = stamp(one["updated_at"]);
      const list = Array.isArray(one["messages"]) ? one["messages"].slice(-IMPORT_MESSAGES) : [];
      const messages: { role: "user" | "assistant"; body: string }[] = [];
      for (const m of list) {
        if (typeof m !== "object" || m === null) continue;
        const r = (m as Record<string, unknown>)["role"];
        const b = (m as Record<string, unknown>)["content"];
        if ((r !== "user" && r !== "assistant") || typeof b !== "string" || b.trim() === "")
          continue;
        messages.push({ role: r, body: b.slice(0, IMPORT_LETTERS) });
      }
      const had = await kit.db.sql<{ id: string }[]>`
        select id from assistants_threads where person_id = ${me} and source = ${source} limit 1`;
      const id = had[0]?.id ?? newId();
      const last = (messages.at(-1)?.body ?? "").slice(0, 250);
      await kit.db.sql.begin(async (tx) => {
        if (had[0] === undefined)
          await tx`
            insert into assistants_threads
              (id, person_id, visitor_id, assistant, title, last_message, source, created_at, updated_at)
            values (${id}, ${me}, ${null}, ${BCB}, ${title || "Copied chat"}, ${last}, ${source},
              ${made}, ${changed})`;
        else {
          await tx`
            update assistants_threads set title = ${title || "Copied chat"}, last_message = ${last},
              updated_at = ${changed} where id = ${id}`;
          await tx`delete from assistants_messages where thread_id = ${id}`;
        }
        for (const m of messages)
          await tx`
            insert into assistants_messages (id, thread_id, role, body, at)
            values (${newId()}, ${id}, ${m.role}, ${m.body}, ${changed})`;
      });
      return c.json({ ok: true, chat: id, messages: messages.length, new: had[0] === undefined });
    });

    // Its person deletes a chat, a test one or someone's (LNP39).
    router.post("/receptionist/chats/:id/delete", async (c) => {
      const me = whoIs(c)?.personId ?? null;
      if (me === null) return c.redirect("/accounts/sign-in", 302);
      await deleteChat(kit.db, me, c.req.param("id"));
      const form = await c.req.parseBody();
      const back = text(form, "back");
      return c.redirect(back.startsWith("/receptionist") ? back : "/receptionist", 303);
    });
    router.get("/receptionist/chats/:id", async (c) => {
      const me = whoIs(c)?.personId ?? null;
      if (me === null) return c.redirect("/accounts/sign-in", 302);
      const chat = await chatById(kit.db, c.req.param("id"));
      if (chat === null || chat.owner_id !== me) return c.redirect("/receptionist", 302);
      const owner = (await nameOf(kit.db, me)) ?? "";
      const body = (
        <OwnerChatPage chat={chat} messages={await chatMessages(kit.db, chat.id)} owner={owner} />
      );
      return screen(c, kit, "Receptionist", body);
    });
    // The page people ask at, /ask/THEIR_NAME: their own conversation with it.
    router.get("/ask/:handle", async (c) => {
      const handle = c.req.param("handle");
      const owner = await personByFediverseName(kit.db, handle);
      if (owner === null) return c.notFound();
      const r = await receptionOf(kit.db, owner.personId);
      const h = holderOf(c);
      // The chat picked (?chat=), or the newest if still fresh, or a new one (LNP39).
      const fresh = c.req.query("chat") === "new";
      const chat =
        r.on && !fresh
          ? await askerChat(kit.db, owner.personId, h.key, c.req.query("chat") ?? "")
          : null;
      const free = (await unlimited(kit, c)) || (await ownAiOf(kit, h.personId)) !== null;
      const used = free ? 0 : await usedToday(kit.db, h.key);
      const body = (
        <AskPage
          owner={owner.name}
          handle={handle}
          on={r.on}
          paused={r.stoppedWhy !== ""}
          chatId={chat?.id ?? (fresh ? "new" : "")}
          past={h.personId === null || !r.on ? [] : await pastChats(kit.db, owner.personId, h.key)}
          messages={chat === null ? [] : await chatMessages(kit.db, chat.id)}
          signedIn={h.personId !== null}
          note={(c.req.query("note") ?? "").slice(0, 300)}
          left={leftToday(used)}
          out={used >= RECEPTION_DAILY}
        />
      );
      return screen(c, kit, `Ask ${owner.name}'s receptionist`, body);
    });
    router.post("/ask/:handle", async (c) => {
      const handle = c.req.param("handle");
      const owner = await personByFediverseName(kit.db, handle);
      if (owner === null) return c.notFound();
      const form = await c.req.parseBody();
      const h = holderOf(c);
      // Only people signed in can ask (Tony, LNP38).
      if (h.personId === null) return c.redirect(`/ask/${handle}`, 303);
      const free = await unlimited(kit, c);
      const res = await ask(kit, {
        ownerId: owner.personId,
        asker: h.key,
        askerPerson: h.personId,
        askerName: (await nameOf(kit.db, h.personId)) ?? "",
        ip: c.req.header("cf-connecting-ip") ?? "",
        words: text(form, "body"),
        free,
        chat: text(form, "chat"),
        rules: await instructionsFor(kit.db, "Receptionist"),
        know: await knowledgeFor(kit, c, "all", text(form, "body")),
      });
      const back = `/ask/${handle}${res.chat === undefined ? "?" : `?chat=${res.chat}`}`;
      return c.redirect(
        res.ok || res.why === "" ? `${back}#end` : `${back}&note=${encodeURIComponent(res.why)}`,
        303,
      );
    });
    router.post("/space/delete", async (c) => {
      const me = whoIs(c)?.personId ?? null;
      if (me === null) return c.redirect("/accounts/sign-in", 302);
      const form = await c.req.parseBody();
      const name = spaceName(typeof form["name"] === "string" ? form["name"] : "");
      if (name !== null) await dropSpaceFile(kit, me, name);
      return c.redirect("/BCB/posts", 303);
    });
    router.post("/space/rename", async (c) => {
      const me = whoIs(c)?.personId ?? null;
      if (me === null) return c.redirect("/accounts/sign-in", 302);
      const form = await c.req.parseBody();
      const from = spaceName(typeof form["name"] === "string" ? form["name"] : "");
      const to = spaceName(typeof form["to"] === "string" ? form["to"] : "");
      const why =
        from === null || to === null
          ? "A name needs small letters, numbers or dashes, and a kind like .html."
          : await renameSpaceFile(kit, me, from, to);
      const said = why === null ? `Renamed to ${to ?? ""}.` : `Not renamed: ${why}.`;
      return c.redirect(`/BCB/posts?note=${encodeURIComponent(said)}`, 303);
    });

    router.post("/task-done", async (c) => {
      const form = await c.req.parseBody();
      const h = holderOf(c);
      const t = await ownThread(kit.db, h, text(form, "thread"));
      if (t === null || t.assistant !== BCB || h.personId === null) return c.redirect("/BCB", 303);
      const all = await messagesOf(kit.db, t.id);
      await kit.db.sql`update assistants_threads set done_no = ${all.length} where id = ${t.id}`;
      const free = await unlimited(kit, c);
      const teacher = await teacherOf(kit.db, h.personId);
      const left = teacher !== null ? teacher.budget - teacher.spent : await creditsOf(kit.db, h);
      let carried = "";
      let note = "";
      const own = free ? null : await ownAiOf(kit, h.personId);
      const ai = own ?? kit.ai;
      if (ai !== null && (free || own !== null || left > 0)) {
        const said = all
          .filter((m) => !m.junk)
          .slice(-16)
          .map(
            (m) =>
              `${m.role === "user" ? "They said" : "You said"}: ${withoutMoves(m.body).slice(0, 1500)}`,
          )
          .join("\n\n");
        try {
          const r = await ai.reply({
            system: CARRY_OVER,
            messages: [{ role: "user", text: `The chat "${t.title}":\n\n${said}` }],
            level: "quick",
          });
          carried = withoutMoves(r.text.replace(MARKS, "")).trim().slice(0, 2000);
          if (own !== null) note = "";
          else if (teacher !== null && !free) note = await chargeTeacher(kit, teacher, r.cost);
          else if (!free)
            await kit.db.sql`
              update assistants_credits set credits = credits - ${r.written}, updated_at = now()
              where holder = ${h.key}`;
        } catch {
          carried = "";
        }
      }
      const title = short(`After: ${t.title || "a chat"}`, 80);
      const opening =
        `Picking up after "${t.title || "our last chat"}".` +
        (carried === "" ? "" : `\n\n${carried}`) +
        "\n\nWhat would you like to do next?" +
        note;
      const id = newId();
      await kit.db.sql`
        insert into assistants_threads (id, person_id, visitor_id, assistant, title, last_message, of_thread)
        values (${id}, ${h.personId}, ${null}, ${BCB}, ${title}, ${short(opening, 250)}, ${threadKeyOf(t)})`;
      await kit.db.sql`
        insert into assistants_messages (id, thread_id, role, body)
        values (${newId()}, ${id}, 'assistant', ${opening})`;
      return c.redirect(`/BCB?thread=${id}#end`, 303);
    });

    // New Thread (LNP36b, the Nexus BCB's right side): a thread of the person's own, opened at
    // its first session.
    router.post("/bcb-threads/new", async (c) => {
      const form = await c.req.parseBody();
      const personId = whoIs(c)?.personId ?? null;
      const title = text(form, "title").replace(/\s+/g, " ").trim().slice(0, 80);
      if (personId === null || title === "") return c.redirect("/BCB?type=thread", 303);
      const id = newId();
      await kit.db.sql`
        insert into assistants_bcb_threads (id, person_id, title, about)
        values (${id}, ${personId}, ${title}, ${text(form, "about").trim().slice(0, 400)})`;
      return c.redirect(`/BCB?new=yes&type=thread&of=t-${id}`, 303);
    });

    // ---- Symposium (LNP36b), copied from the Nexus BCB: the person's message goes to Composer,
    // which asks thread copies with ASK blocks; each copy answers in the group chat and may hold
    // one side talk with another copy, then reports back. Rounds go on until Composer answers
    // with no block (at most four), or Stop. Paid like any BCB answer.
    type Pay = { written: number; cost: number };
    const sympPrice = async (
      c: Context,
      h: Holder,
      pay: Pay,
      own: AiService | null,
    ): Promise<string> => {
      if (own !== null || (await unlimited(kit, c))) return "";
      const teacher = h.personId === null ? null : await teacherOf(kit.db, h.personId);
      if (teacher !== null) return chargeTeacher(kit, teacher, pay.cost);
      await kit.db.sql`
        update assistants_credits set credits = credits - ${pay.written}, updated_at = now()
        where holder = ${h.key}`;
      return "";
    };
    const sympCanPay = async (c: Context, h: Holder, own: AiService | null): Promise<boolean> => {
      if (own !== null) return true;
      if (kit.ai === null) return false;
      if (await unlimited(kit, c)) return true;
      const teacher = h.personId === null ? null : await teacherOf(kit.db, h.personId);
      return (teacher !== null ? teacher.budget - teacher.spent : await creditsOf(kit.db, h)) > 0;
    };
    const sympSay = async (chat: string, who: string, body: string) => {
      await kit.db.sql`
        insert into assistants_messages (id, thread_id, role, body, who)
        values (${newId()}, ${chat}, ${who === "" ? "user" : "assistant"}, ${body}, ${who})`;
    };
    const sympLines = async (chat: string) =>
      (await messagesOf(kit.db, chat)).map((m) => ({ role: m.role, who: m.who, body: m.body }));

    router.post("/symposium", async (c) => {
      const form = await c.req.parseBody({ all: true });
      const h = holderOf(c);
      const personId = h.personId;
      if (personId === null) return c.redirect("/BCB", 303);
      let chat = await ownThread(kit.db, h, text(form, "thread"));
      if (chat !== null && chat.kind !== SYMP) chat = null;
      const back = (extra = "") =>
        c.redirect(
          chat === null
            ? "/BCB?new=yes&type=symp"
            : `/BCB?thread=${chat.id}${extra === "" ? "" : `&${extra}`}#end`,
          303,
        );
      const words = text(form, "body").slice(0, MAX_ASK).trim();
      if (words === "") return back();
      const checked = await kit.doorIn.takeIn(words, "site");
      if (!checked.ok)
        return back(
          checked.why === "banned-word" ? `blocked=${encodeURIComponent(checked.word ?? "")}` : "",
        );
      const own = (await unlimited(kit, c)) ? null : await ownAiOf(kit, personId);
      if (!(await sympCanPay(c, h, own)) || (await pausedUntil(kit.db, h.key)) !== null)
        return back();
      if (chat === null) {
        const id = newId();
        await kit.db.sql`
          insert into assistants_threads (id, person_id, visitor_id, assistant, title, kind)
          values (${id}, ${personId}, ${null}, ${BCB}, ${short(checked.text, 80)}, ${SYMP})`;
        chat = await ownThread(kit.db, h, id);
        if (chat === null) return back();
      }
      const chatId = chat.id;
      await sympSay(chatId, "", checked.text);
      const effort = effortOf(text(form, "effort"));
      const level = effort === "high" || effort === "max" ? ("deep" as const) : ("quick" as const);
      const ask = /^[0-9a-z-]{6,40}$/.test(text(form, "ask")) ? text(form, "ask") : "";
      const stopped = async (): Promise<boolean> => {
        if (ask === "") return false;
        const rows = await kit.db.sql<{ ask: string }[]>`
          select ask from assistants_stops where ask = ${ask} and holder = ${h.key}`;
        return rows.length > 0;
      };
      const cut = ask === "" ? null : new AbortController();
      if (cut !== null) running.set(`${h.key} ${ask}`, cut);
      const stop = cut === null ? {} : { stop: cut.signal };
      const pay: Pay = { written: 0, cost: 0 };
      const call = async (system: string, said: string): Promise<string> => {
        const ai = own ?? kit.ai;
        if (ai === null) return "";
        const r = await ai.reply({
          system,
          messages: [{ role: "user", text: said }],
          level,
          ...stop,
        });
        pay.written += level === "deep" ? r.written * DEEP_COST : r.written;
        pay.cost += r.cost;
        return r.text.replace(MARKS, "").trim();
      };
      const all = await bcbThreads(kit.db, personId);
      const byCode = new Map(all.map((t) => [t.code, t]));
      const knows = new Map<string, string>();
      for (const t of all) knows.set(t.code, await threadKnows(kit.db, personId, t.key));
      const copyOf = (t: BcbThread) => copySystem(t, all, knows.get(t.code) ?? "");
      // A side talk between two copies, then the one that started it reports back.
      const sideTalk = async (a: BcbThread, b: BcbThread, q: string) => {
        const turns: { who: BcbThread; text: string }[] = [{ who: a, text: q }];
        let who = b;
        while (turns.length < SY_TALK_TURNS && !(await stopped())) {
          const other = who === a ? b : a;
          const said = await call(
            copyOf(who),
            `A one-to-one side talk between your copy and the ${other.title} copy, inside the ` +
              `symposium. The group chat so far:\n\n${transcript(await sympLines(chatId))}` +
              `\n\nThe side talk so far:\n\n${turns.map((t) => `${t.who.title}: ${t.text}`).join("\n\n")}` +
              `\n\nWrite your next message to the ${other.title} copy: plain, short where you can. ` +
              "When the side talk has done its job, end with this line on its own: ===TALK DONE===",
          );
          const done = TALK_DONE.test(said);
          turns.push({ who, text: said.replace(TALK_DONE, "").trim() || "(nothing more to add)" });
          if (done) break;
          who = other;
        }
        await sympSay(
          chatId,
          `Side talk: ${a.title} and ${b.title}`,
          turns.map((t) => `${t.who.title}: ${t.text}`).join("\n\n"),
        );
        if (await stopped()) return;
        const report = await call(
          copyOf(a),
          `Your side talk with the ${b.title} copy is over. The group chat so far:\n\n` +
            `${transcript(await sympLines(chatId))}\n\nWrite a post for the group chat with anything ` +
            "important from that side talk that the group does not have yet. If there is nothing, " +
            "write only: NOTHING",
        );
        if (report !== "" && !report.toUpperCase().startsWith("NOTHING"))
          await sympSay(chatId, a.title, report);
      };
      try {
        for (let round = 0; round < SY_ROUNDS && !(await stopped()); round++) {
          const said = await call(
            composerSystem(all),
            `THE GROUP CHAT SO FAR, oldest first:\n\n${transcript(await sympLines(chatId))}` +
              "\n\nYour turn, Composer.",
          );
          if (said === "" || (await stopped())) break;
          await sympSay(chatId, COMPOSER, said);
          const asks = asksOf(said, all);
          if (asks.size === 0) break;
          const group = transcript(await sympLines(chatId));
          await Promise.all(
            [...asks].map(async ([code, q]) => {
              const t = byCode.get(code);
              if (t === undefined) return;
              const answer = await call(
                copyOf(t),
                `THE GROUP CHAT SO FAR, oldest first:\n\n${group}\n\nCOMPOSER asks you:\n${q}`,
              );
              if (await stopped()) return;
              const side = SY_TALK.exec(answer);
              const post = answer.replace(new RegExp(SY_TALK.source, "gim"), "").trim();
              if (post !== "") await sympSay(chatId, t.title, post);
              const other = side === null ? undefined : byCode.get((side[1] ?? "").toUpperCase());
              if (side !== null && other !== undefined && other !== t)
                await sideTalk(t, other, (side[2] ?? "").trim());
            }),
          );
        }
      } catch {
        await sympSay(
          chatId,
          NOTE_WHO,
          "The symposium hit a problem and stopped. Please try again.",
        );
      } finally {
        if (cut !== null) running.delete(`${h.key} ${ask}`);
      }
      if (await stopped()) await sympSay(chatId, NOTE_WHO, "Stopped by you.");
      const note = await sympPrice(c, h, pay, own);
      if (note !== "") await sympSay(chatId, NOTE_WHO, note.trim());
      const lines = await sympLines(chatId);
      await kit.db.sql`
        update assistants_threads set last_message = ${short(lines[lines.length - 1]?.body ?? "", 250)},
          updated_at = now() where id = ${chatId}`;
      return back();
    });

    // Wrap up: each copy that talked writes the note its real thread should get.
    router.post("/symposium/wrap", async (c) => {
      const form = await c.req.parseBody();
      const h = holderOf(c);
      const chat = await ownThread(kit.db, h, text(form, "thread"));
      if (chat === null || chat.kind !== SYMP || h.personId === null)
        return c.redirect("/BCB", 303);
      const back = c.redirect(`/BCB?thread=${chat.id}#end`, 303);
      const own = (await unlimited(kit, c)) ? null : await ownAiOf(kit, h.personId);
      if (!(await sympCanPay(c, h, own))) return back;
      const personId = h.personId;
      const all = await bcbThreads(kit.db, personId);
      const lines = await sympLines(chat.id);
      const talked = all.filter((t) => lines.some((m) => m.who === t.title));
      const pay: Pay = { written: 0, cost: 0 };
      const notes = new Map<string, string>();
      const ai = own ?? kit.ai;
      if (ai !== null)
        await Promise.all(
          talked.map(async (t) => {
            try {
              const r = await ai.reply({
                system: copySystem(t, all, await threadKnows(kit.db, personId, t.key)),
                messages: [
                  {
                    role: "user",
                    text:
                      `THE GROUP CHAT, oldest first:\n\n${transcript(lines)}\n\nThe person is ` +
                      `wrapping up this symposium. Write the note your real ${t.title} thread should ` +
                      "get: what came out of this symposium that matters to it (decisions, ideas, " +
                      "things to check), complete and plain, since that thread never saw this chat. " +
                      "If nothing here matters to it, write only: NOTHING",
                  },
                ],
                level: "quick",
              });
              pay.written += r.written;
              pay.cost += r.cost;
              const note = r.text.replace(MARKS, "").trim();
              if (note !== "" && !note.toUpperCase().startsWith("NOTHING")) notes.set(t.code, note);
            } catch {
              // A copy that can't answer just leaves no note.
            }
          }),
        );
      await sympSay(chat.id, NOTES_WHO, notesText(notes));
      await sympPrice(c, h, pay, own);
      return back;
    });

    // Save: each note goes into its real thread's newest session (a first one if it has none).
    router.post("/symposium/save", async (c) => {
      const form = await c.req.parseBody();
      const h = holderOf(c);
      const chat = await ownThread(kit.db, h, text(form, "thread"));
      if (chat === null || chat.kind !== SYMP || h.personId === null)
        return c.redirect("/BCB", 303);
      const rows = await kit.db.sql<{ id: string; body: string }[]>`
        select id, body from assistants_messages where thread_id = ${chat.id} and who = ${NOTES_WHO}
        order by at desc, n desc limit 1`;
      const row = rows[0];
      if (row !== undefined) {
        const all = await bcbThreads(kit.db, h.personId);
        const chats = await threadsOf(kit.db, h, true);
        for (const [code, note] of notesOf(row.body)) {
          const t = all.find((x) => x.code === code);
          if (t === undefined) continue;
          let into = chats.find((x) => threadKeyOf(x) === t.key)?.id;
          if (into === undefined) {
            into = newId();
            await kit.db.sql`
              insert into assistants_threads (id, person_id, visitor_id, assistant, title, of_thread)
              values (${into}, ${h.personId}, ${null}, ${BCB}, ${t.title}, ${t.key})`;
          }
          const words = `From a symposium ("${chat.title}"):\n\n${note}`;
          await kit.db.sql`
            insert into assistants_messages (id, thread_id, role, body)
            values (${newId()}, ${into}, 'assistant', ${words})`;
          await kit.db.sql`
            update assistants_threads set last_message = ${short(words, 250)}, updated_at = now()
            where id = ${into}`;
        }
        await kit.db.sql`
          update assistants_messages set who = ${`${NOTES_WHO}-saved`} where id = ${row.id}`;
      }
      return c.redirect(`/BCB?thread=${chat.id}#end`, 303);
    });

    // "no thanks" under Task done: not offered again for ten more messages.
    router.post("/task-done-no", async (c) => {
      const form = await c.req.parseBody();
      const t = await ownThread(kit.db, holderOf(c), text(form, "thread"));
      if (t !== null) {
        const n = (await messagesOf(kit.db, t.id)).length;
        await kit.db.sql`update assistants_threads set done_no = ${n} where id = ${t.id}`;
      }
      const back = text(form, "back");
      return c.redirect(/^\/(BCB|AI|assistants)[^\s]*$/.test(back) ? back : "/BCB", 303);
    });

    // A picture sent to Yvonne: for the chat's owner, and for admins who read chats.
    router.get("/pictures/:id", async (c) => {
      const id = c.req.param("id");
      if (!isId(id)) return c.notFound();
      const rows = await kit.db.sql<{ thread_id: string; file_key: string }[]>`
        select thread_id, file_key from assistants_pictures where id = ${id}`;
      const r = rows[0];
      if (r === undefined) return c.notFound();
      const mine = (await ownThread(kit.db, holderOf(c), r.thread_id)) !== null;
      if (!mine && !allowed(await actorOf(kit.db, c), "assistants.read-all-chats"))
        return c.notFound();
      const file = await kit.files.get(r.file_key);
      if (file === null) return c.notFound();
      return c.body(new Uint8Array(file.bytes), 200, {
        "content-type": file.type,
        "cache-control": "private, max-age=86400",
      });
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
            <a href="/master_admin">Master Admin Area</a> {NONE}{" "}
            <a href="/assistants/feedback">AI feedback</a>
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
      const pictures = await picturesIn(kit.db, t.id);
      const files = new Map<string, Doc[]>();
      for (const d of await docsIn(kit.db, t.id))
        files.set(d.message_id, [...(files.get(d.message_id) ?? []), d]);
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
                <Pictures list={pictures.get(m.id)} label="A picture the person sent" />
                <Files list={files.get(m.id)} />
                <p>{m.body}</p>
              </div>
            ))
          )}
        </>
      );
      return screen(c, kit, `Chat Thread ${t.title}`, body);
    });

    // Master admin: one person's AI history, as the old User AI Histories page. The old
    // address names no person, so the page takes ?user_id= (a person here) or ?uuid= (their
    // old needpedia.org id) and shows that person's chats and messages.
    router.get("/ai-histories", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "assistants.read-all-chats")) return c.notFound();
      const asked = (c.req.query("user_id") ?? c.req.query("uuid") ?? "").trim().slice(0, 60);
      const personId = asked === "" ? null : await personIdFor(kit.db, asked);
      const name = personId === null ? null : await nameOf(kit.db, personId);
      const history = personId === null ? [] : await userAiHistory(kit.db, personId);
      const body = (
        <>
          <p>
            <a href="/assistants/admin">Conversations</a>
          </p>
          <h1>User AI Histories</h1>
          <form class="row" method="get" action="/assistants/ai-histories">
            <input
              name="user_id"
              value={asked}
              placeholder="User id or old uuid"
              aria-label="User id or old uuid"
            />
            <Button label="Show" kind="plain" />
          </form>
          {personId === null ? (
            <p class="meta">No user chosen.</p>
          ) : (
            <>
              <dl class="chat-meta">
                <dt>User</dt>
                <dd>{name ?? NONE}</dd>
                <dt>User ID</dt>
                <dd>{personId}</dd>
                <dt>Chats</dt>
                <dd>{history.length}</dd>
              </dl>
              {history.length === 0 ? (
                <p class="meta">No AI history for this user.</p>
              ) : (
                history.map(({ thread, messages }) => (
                  <>
                    <h2>{thread.title || thread.id}</h2>
                    <dl class="chat-meta">
                      <dt>Thread ID</dt>
                      <dd>{thread.id}</dd>
                      <dt>Assistant</dt>
                      <dd>{thread.assistant || NONE}</dd>
                      <dt>Created</dt>
                      <dd>{when(thread.created_at)}</dd>
                      <dt>Messages</dt>
                      <dd>{messages.length}</dd>
                    </dl>
                    {messages.map((m) => (
                      <div
                        class={
                          m.role === "user"
                            ? "chat-message chat-user"
                            : "chat-message chat-assistant"
                        }
                      >
                        <div class="meta">
                          {m.role === "user"
                            ? "User"
                            : m.role === "assistant"
                              ? "Assistant"
                              : m.role}{" "}
                          {when(m.at)}
                          {m.ip === "" ? "" : ` | ${m.ip}`}
                        </div>
                        <p>{m.body}</p>
                      </div>
                    ))}
                  </>
                ))
              )}
            </>
          )}
        </>
      );
      return screen(c, kit, "User AI Histories", body);
    });

    // Master admin: Yvonne's knowledge. Each piece is for everyone or one part, and is either
    // its own words or a post's number (the post's words are read each time it is used).
    router.get("/knowledge", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "assistants.instructions")) return c.notFound();
      const rows = await knowledgeRows(kit.db);
      const body = (
        <>
          <p>
            <a href="/master_admin">Master Admin Area</a>{" "}
            <a href="/assistants/prompts">AI Prompts</a>
          </p>
          <h1>Yvonne's knowledge</h1>
          <p>
            With each question, Yvonne is given the few pieces here that share the most words with
            it: pieces for everyone, and pieces for the part she is answering as. A piece can be
            pasted words (a Daneelnet skill guide, say) or a post's number, such as l12.
          </p>
          <form class="admin-form" method="post" action="/assistants/knowledge">
            <label for="know-part">For</label>
            <select id="know-part" name="part">
              {Object.entries(PARTS).map(([k, v]) => (
                <option value={k}>{v}</option>
              ))}
            </select>
            <label for="know-title">Title</label>
            <input id="know-title" name="title" required />
            <label for="know-post">Post number (or leave empty and paste words below)</label>
            <input id="know-post" name="post_number" />
            <TextArea label="Words" name="body" big />
            <Button label="Add" />
          </form>
          <table class="old-table">
            <thead>
              <tr>
                <th>For</th>
                <th>Title</th>
                <th>What</th>
                <th>Added</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((k) => (
                <tr>
                  <td>{PARTS[k.part] ?? k.part}</td>
                  <td>{k.title}</td>
                  <td>
                    {k.post_number === "" ? (
                      short(k.body, 160)
                    ) : (
                      <a href={`/posts/${k.post_number}`}>Post {k.post_number}</a>
                    )}
                  </td>
                  <td>{when(k.at)}</td>
                  <td>
                    <form method="post" action={`/assistants/knowledge/${k.id}/delete`}>
                      <button class="text-link" type="submit">
                        Remove
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      );
      return screen(c, kit, "Yvonne's knowledge", body);
    });

    router.post("/knowledge", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "assistants.instructions")) return c.notFound();
      const form = await c.req.parseBody();
      const part = Object.keys(PARTS).includes(text(form, "part")) ? text(form, "part") : "all";
      const title = text(form, "title").trim().slice(0, 200);
      const number = text(form, "post_number").trim().toLowerCase();
      const post = /^[0-9a-z]{1,30}$/.test(number) ? number : "";
      const checked = await kit.doorIn.takeIn(text(form, "body"), "site");
      const words = checked.ok ? checked.text : "";
      if (title !== "" && (post !== "" || words.trim() !== "")) {
        await kit.db.sql`
          insert into assistants_knowledge (id, part, title, body, post_number)
          values (${newId()}, ${part}, ${title}, ${post === "" ? words : ""}, ${post})`;
      }
      return c.redirect("/assistants/knowledge", 303);
    });

    router.post("/knowledge/:id/delete", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "assistants.instructions")) return c.notFound();
      const id = c.req.param("id");
      if (isId(id)) await kit.db.sql`delete from assistants_knowledge where id = ${id}`;
      return c.redirect("/assistants/knowledge", 303);
    });

    // Master admin only: everything Yvonne noticed, newest first, with the words themselves,
    // so her calls can be looked over.
    router.get("/yvonne-log", async (c) => {
      const actor = await actorOf(kit.db, c);
      if (!allowed(actor, "assistants.read-all-chats")) return c.notFound();
      type Row = {
        id: string;
        at: Date;
        holder: string;
        person_id: string | null;
        source: string;
        category: string;
        outcome: string;
        reason: string;
        said: string;
        link: string;
      };
      const rows = await kit.db.sql<Row[]>`
        select id, at, holder, person_id, source, category, outcome, reason, said, link
        from assistants_yvonne_log order by at desc, id limit 200`;
      const names = new Map<string, string>();
      for (const r of rows) {
        if (r.person_id !== null && !names.has(r.person_id))
          names.set(r.person_id, (await nameOf(kit.db, r.person_id)) ?? r.person_id);
      }
      const body = (
        <>
          <p>
            <a href="/master_admin">Master Admin Area</a>{" "}
            <a href="/assistants/knowledge">Yvonne's knowledge</a>
          </p>
          <h1>Yvonne's log</h1>
          <p>
            What Yvonne noticed in chats with her, posts, comments and private messages, what she
            did, and the words themselves. Only master admins see this page.
          </p>
          {rows.length === 0 ? (
            <p class="meta">Nothing yet.</p>
          ) : (
            rows.map((r) => (
              <div class="card" id={r.id}>
                <div class="meta">
                  {when(r.at)} | {r.source} | {r.category} |{" "}
                  {r.person_id === null
                    ? `visitor ${r.holder.slice(1, 15)}`
                    : (names.get(r.person_id) ?? r.person_id)}
                </div>
                <p>{r.outcome}</p>
                {r.reason === "" ? null : <p class="meta">{r.reason}</p>}
                <p class="chat-prompt">{r.said}</p>
                {r.link === "" ? null : (
                  <p>
                    <a href={r.link}>Look</a>
                  </p>
                )}
              </div>
            ))
          )}
        </>
      );
      return screen(c, kit, "Yvonne's log", body);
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
            <a href="/master_admin">Master Admin Area</a>
          </p>
          <h1>AI Prompts</h1>
          <p>
            Yvonne is one AI: her own instructions go with every chat, then the part for who she is
            talking to. An AI type with no version here uses its built-in one: New ... version opens
            it to read or change (receptionists included).{" "}
            <a href="/assistants/knowledge">Yvonne's knowledge</a>{" "}
            <a href="/assistants/yvonne-log">Yvonne's log</a>
          </p>
          <p class="row">
            {HELPERS.map((k) => (
              <a class="button button-plain" href={`/assistants/prompts/new?helper=${k}`}>
                New {HELPER_LABELS[k]} version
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
  },
};

// One guest's details for the master admin Guest page: when they were first and last seen,
// the internet address of their first and last message, the credits they have left, and
// their newest chat. Null when no chat has this guest.
export type GuestDetails = {
  id: string;
  firstAt: Date;
  lastAt: Date;
  firstIp: string;
  lastIp: string;
  credits: number | null;
  newestThread: string;
};

export async function guestDetails(db: Database, id: string): Promise<GuestDetails | null> {
  if (id === "" || id.length > 100) return null;
  const threads = await db.sql<{ id: string; created_at: Date; updated_at: Date }[]>`
    select id, created_at, updated_at from assistants_threads
    where person_id is null and coalesce(visitor_id, old_guest) = ${id}
    order by updated_at desc, id`;
  const newest = threads[0];
  if (newest === undefined) return null;
  const ids = threads.map((t) => t.id);
  const ips = await db.sql<{ ip: string }[]>`
    select ip from assistants_messages where thread_id in ${db.sql(ids)} and ip <> ''
    order by at, n`;
  const credits = await db.sql<{ credits: number }[]>`
    select credits from assistants_credits where holder = ${`v${id}`}`;
  return {
    id,
    firstAt: new Date(Math.min(...threads.map((t) => t.created_at.getTime()))),
    lastAt: new Date(Math.max(...threads.map((t) => t.updated_at.getTime()))),
    firstIp: ips[0]?.ip ?? "",
    lastIp: ips[ips.length - 1]?.ip ?? "",
    credits: credits[0]?.credits ?? null,
    newestThread: newest.id,
  };
}
