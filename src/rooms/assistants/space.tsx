// People's own spaces (LNP37). Tony (LNP36): "I want them to be able to claim a bit for users so
// they can try their own stuff like I did with 3D mode Needpedia. Naturally it can tell users
// that they can contact me for more, and doesn't crash, or slow down the server much."
// A person's BCB writes a file between [[file: NAME]] and [[/file]]; it's saved at once in
// their space and served at the space address (u. in front of this copy's), at /THEIR_NAME/NAME.
// Files only, no programs run here, so the server barely notices. Every file is sent in a
// sandbox (no sign-in, cookies or saved storage), so a page can't reach anyone's account or
// another person's pages.
import type { Kit } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { newId } from "../../core/ids/offers.ts";
import { spaceAddress } from "../../core/adapters/offers.ts";
import { fediverseName, personByFediverseName } from "../accounts/offers.tsx";
import { subscribedGb } from "./support.tsx";

// How much room: each person, one file, how many files, and everyone together (so the disk
// never fills up).
export const SPACE_MB = 100;
export const SPACE_BYTES = SPACE_MB * 1024 * 1024;
export const SPACE_FILE_BYTES = 5 * 1024 * 1024;
export const SPACE_FILES = 500;
export const SPACE_ALL_BYTES = 5 * 1024 * 1024 * 1024;
export const SPACE_CONTACT = "Info@Needpedia.org";
export const SPACE_MORE = `Need more room? Contact Tony at ${SPACE_CONTACT}.`;

// A person's space limit in MB: the usual 100 MB plus what their active server space
// subscriptions add (LNP44). Everyone's spaces together get the same added.
export async function spaceLimitMb(db: Database, personId: string): Promise<number> {
  return SPACE_MB + (await subscribedGb(db, personId)) * 1024;
}

// The kinds of file a space holds, by the end of the name.
export const SPACE_TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8",
  htm: "text/html; charset=utf-8",
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  json: "application/json; charset=utf-8",
  txt: "text/plain; charset=utf-8",
  md: "text/plain; charset=utf-8",
  csv: "text/csv; charset=utf-8",
  svg: "image/svg+xml",
};

// A name: small letters, numbers, dashes and underscores, then one of the kinds above.
export function spaceName(raw: string): string | null {
  const n = raw.trim().toLowerCase().replace(/\s+/g, "-");
  const m = /^([a-z0-9][a-z0-9_-]{0,59})\.([a-z]{2,4})$/.exec(n);
  if (m === null || SPACE_TYPES[m[2] ?? ""] === undefined) return null;
  return n;
}

function typeOf(name: string): string {
  return SPACE_TYPES[name.slice(name.lastIndexOf(".") + 1)] ?? "text/plain; charset=utf-8";
}

// The address of a person's space (null for an account with no name yet).
export async function spaceOf(kit: Kit, personId: string): Promise<string | null> {
  const handle = await fediverseName(kit.db, personId);
  return handle === null ? null : `${spaceAddress(kit.home)}/${handle}/`;
}

export type SpaceFile = { id: string; name: string; bytes: number; at: Date };

export async function spaceFiles(db: Database, personId: string): Promise<SpaceFile[]> {
  return db.sql<SpaceFile[]>`
    select id, name, bytes, at from assistants_space_files
    where person_id = ${personId} order by name`;
}

export function used(files: { bytes: number }[]): number {
  return files.reduce((n, f) => n + f.bytes, 0);
}

export function sizeText(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

// Saving one file: replaces one of the same name. Gives back why not, or null when saved.
export async function saveSpaceFile(
  kit: Kit,
  personId: string,
  name: string,
  text: string,
): Promise<string | null> {
  const bytes = new TextEncoder().encode(text);
  if (bytes.length === 0) return "it was empty";
  if (bytes.length > SPACE_FILE_BYTES) return `it's over ${sizeText(SPACE_FILE_BYTES)}`;
  const files = await spaceFiles(kit.db, personId);
  const old = files.find((f) => f.name === name);
  if (old === undefined && files.length >= SPACE_FILES)
    return `the space holds ${SPACE_FILES} files at most`;
  const mine = used(files) - (old?.bytes ?? 0) + bytes.length;
  const limitMb = await spaceLimitMb(kit.db, personId);
  if (mine > limitMb * 1024 * 1024) {
    await tellTony(
      kit,
      personId,
      `A person's space is full (${limitMb} MB); they may ask for more.`,
    );
    return `the space would be over ${limitMb} MB`;
  }
  const everyone = await kit.db.sql<{ n: string }[]>`
    select coalesce(sum(bytes), 0)::text as n from assistants_space_files`;
  const all = Number(everyone[0]?.n ?? "0") - (old?.bytes ?? 0) + bytes.length;
  const bought = (await subscribedGb(kit.db, null)) * 1024 * 1024 * 1024;
  if (all > SPACE_ALL_BYTES + bought) {
    await tellTony(kit, personId, "All people's spaces together are full (5 GB).");
    return "the server's spaces are full for now";
  }
  const id = old?.id ?? newId();
  await kit.files.put(`assistants/space/${id}`, { bytes, type: typeOf(name) });
  if (old === undefined) {
    // Two saves of one new name at once: the second is refused, its bytes taken away.
    try {
      await kit.db.sql`
        insert into assistants_space_files (id, person_id, name, bytes, type)
        values (${id}, ${personId}, ${name}, ${bytes.length}, ${typeOf(name)})`;
    } catch {
      await kit.files.remove(`assistants/space/${id}`);
      return "another save of it was going on; please ask again";
    }
  } else
    await kit.db.sql`
      update assistants_space_files set bytes = ${bytes.length}, type = ${typeOf(name)}, at = now()
      where id = ${id}`;
  return null;
}

// Renaming a file (LNP37c): gives back why not, or null when renamed. Its old link stops working.
export async function renameSpaceFile(
  kit: Kit,
  personId: string,
  from: string,
  to: string,
): Promise<string | null> {
  if (from === to) return "the new name is the same";
  const files = await spaceFiles(kit.db, personId);
  if (!files.some((f) => f.name === from)) return `there's no ${from} in the space`;
  if (files.some((f) => f.name === to)) return `${to} is already taken`;
  try {
    await kit.db.sql`
      update assistants_space_files set name = ${to}, type = ${typeOf(to)}, at = now()
      where person_id = ${personId} and name = ${from}`;
  } catch {
    return `${to} is already taken`;
  }
  return null;
}

// A full space tells the master admin's phone (the phone alerts room, at most once an hour each).
async function tellTony(kit: Kit, personId: string, said: string): Promise<void> {
  await kit.events.emit("assistants.space-full", { personId, throughAssistant: true }, null, {
    said,
    link: "/master_admin/users",
  });
}

export async function dropSpaceFile(kit: Kit, personId: string, name: string): Promise<void> {
  const gone = await kit.db.sql<{ id: string }[]>`
    delete from assistants_space_files where person_id = ${personId} and name = ${name}
    returning id`;
  for (const g of gone) await kit.files.remove(`assistants/space/${g.id}`);
}

export async function dropSpace(kit: Kit, personId: string): Promise<void> {
  for (const f of await spaceFiles(kit.db, personId)) await dropSpaceFile(kit, personId, f.name);
}

// ---- The BCB's files: [[file: NAME]] then the file's text, then [[/file]] ----
// Also (LNP37c, LNP37d) renaming, changing part of a file, and deleting one.

export const FILE_MARK = /\[\[\s*file\s*:\s*([^\]]*)\]\]([\s\S]*?)\[\[\s*\/\s*file\s*\]\]/gi;
export const RENAME_MARK = /\[\[\s*rename[\s_-]?file\s*:\s*([^|\]]*)\|([^\]]*)\]\]/gi;
export const EDIT_MARK =
  /\[\[\s*edit[\s_-]?file\s*:\s*([^\]]*)\]\]([\s\S]*?)\[\[\s*\/\s*edit[\s_-]?file\s*\]\]/gi;
export const DELETE_MARK = /\[\[\s*delete[\s_-]?file\s*:\s*([^\]]*)\]\]/gi;
// What each becomes in the saved answer: [[KIND: NAME | ADDRESS or WHY]], KIND one of saved,
// renamed, edited, deleted, or not- before one of them.
export const SAVED_MARK =
  /\[\[\s*((?:not-)?(?:saved|renamed|edited|deleted))\s*:\s*([^|\]]*)\|([^\]]*)\]\]/gi;

// A file's text without a code box around it (models often add one).
export function fileText(raw: string): string {
  const t = raw.replace(/^\s*\n/, "").replace(/\n\s*$/, "");
  const box = /^\s*```[a-z0-9]*\n([\s\S]*?)\n```\s*$/i.exec(t);
  return box === null ? t : (box[1] ?? "");
}

// One piece of a change, without the one line break the BCB puts after and before the marks.
function bare(s: string): string {
  return s.replace(/^\r?\n/, "").replace(/\r?\n$/, "");
}

// The changes in an edit: [[old]] then exact text, [[new]] then what goes in its place.
// [[old: every]] (LNP38) changes every place the old text is, not just one.
export type Change = { old: string; next: string; every: boolean };

export function changesOf(body: string): Change[] | null {
  const parts = body.split(/\[\[\s*old\s*(:?\s*(?:every|all)\s*)?\]\]/i);
  if (parts.length < 3) return null;
  const out: Change[] = [];
  for (let i = 1; i + 1 < parts.length; i += 2) {
    const two = (parts[i + 1] ?? "").split(/\[\[\s*new\s*\]\]/i);
    if (two.length !== 2) return null;
    out.push({ old: bare(two[0] ?? ""), next: bare(two[1] ?? ""), every: (parts[i] ?? "") !== "" });
  }
  return out;
}

function escaped(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, (c) => `\\${c}`);
}

// Where an old text is in a file (LNP38). Exact first; then without spaces around it (the
// BCB often writes [[old]] text on one line with spaces); then with any run of spaces, tabs
// or line breaks matching any other, and small or capital letters alike.
type Places = { at: number; length: number }[];

function placesOf(text: string, old: string): { found: Places; exact: boolean } {
  const exact = (o: string) => {
    const out: { at: number; length: number }[] = [];
    for (let i = text.indexOf(o); i >= 0; i = text.indexOf(o, i + o.length))
      out.push({ at: i, length: o.length });
    return out;
  };
  let found = exact(old);
  if (found.length > 0) return { found, exact: true };
  const trimmed = old.trim();
  if (trimmed === "") return { found: [], exact: false };
  found = exact(trimmed);
  if (found.length > 0) return { found, exact: false };
  const loose = new RegExp(trimmed.split(/\s+/).map(escaped).join("\\s+"), "gi");
  found = [...text.matchAll(loose)].map((m) => ({ at: m.index ?? 0, length: m[0].length }));
  return { found, exact: false };
}

// Applies the changes, each old text found exactly once (or, for every, at least once); gives
// back the new text or why not.
export function applyChanges(text: string, changes: Change[]): { text: string } | { why: string } {
  let t = text;
  for (const c of changes) {
    const shown = c.old.trim().slice(0, 40);
    if (c.old.trim() === "") return { why: "an [[old]] part was empty" };
    const { found, exact } = placesOf(t, c.old);
    // Found once spaces around it were set aside: the new text goes in without them too.
    const next = exact ? c.next : c.next.trim();
    if (found.length === 0) return { why: `this part wasn't found: ${shown}` };
    if (found.length > 1 && !c.every)
      return {
        why: `this part is there ${found.length} times (old: every changes them all): ${shown}`,
      };
    for (const f of [...found].reverse()) t = t.slice(0, f.at) + next + t.slice(f.at + f.length);
  }
  return { text: t };
}

export async function readSpaceFile(
  kit: Kit,
  personId: string,
  name: string,
): Promise<string | null> {
  const rows = await kit.db.sql<{ id: string }[]>`
    select id from assistants_space_files where person_id = ${personId} and name = ${name}`;
  const row = rows[0];
  if (row === undefined) return null;
  const file = await kit.files.get(`assistants/space/${row.id}`);
  return file === null ? null : new TextDecoder().decode(file.bytes);
}

// Each match of a mark, in order, swapped for what make gives back.
async function swapEach(
  text: string,
  mark: RegExp,
  make: (m: RegExpMatchArray) => Promise<string>,
): Promise<string> {
  let out = "";
  let at = 0;
  for (const m of text.matchAll(mark)) {
    const start = m.index ?? 0;
    out += text.slice(at, start) + (await make(m));
    at = start + m[0].length;
  }
  return out + text.slice(at);
}

// A reason inside a mark can't hold the mark's own brackets or bar.
function safe(why: string | null): string | null {
  return why === null ? null : why.replace(/[[\]|]/g, "");
}

function shownName(raw: string): string {
  return raw.trim().slice(0, 80).replace(/[|\]]/g, "");
}

// Saves, renames, changes and deletes what the answer asks for, putting a short mark in place of
// each, which the chat shows as a card (and the BCB reads later as what it did).
export async function saveFilesIn(kit: Kit, personId: string, given: string): Promise<string> {
  const any = [FILE_MARK, RENAME_MARK, EDIT_MARK, DELETE_MARK].some(
    (mark) => given.search(mark) >= 0,
  );
  if (!any) return cutShort(given);
  const space = await spaceOf(kit, personId);
  const linkTo = (name: string) => `${space ?? ""}${name === "index.html" ? "" : name}`;
  const noName = "this account has no name yet";
  const badName = "a name needs small letters and a kind like .html";
  let a = await swapEach(given, RENAME_MARK, async (r) => {
    const oldName = spaceName(r[1] ?? "");
    const newName = spaceName(r[2] ?? "");
    let why: string | null;
    if (space === null) why = noName;
    else if (oldName === null || newName === null) why = badName;
    else why = await renameSpaceFile(kit, personId, oldName, newName);
    return why === null && newName !== null
      ? `[[renamed: ${newName} | ${linkTo(newName)}]]`
      : `[[not-renamed: ${shownName(r[1] ?? "")} | ${safe(why) ?? "it couldn't be renamed"}]]`;
  });
  a = await swapEach(a, EDIT_MARK, async (m) => {
    const name = spaceName(m[1] ?? "");
    const changes = changesOf(m[2] ?? "");
    let why: string | null = null;
    if (space === null) why = noName;
    else if (name === null) why = badName;
    else if (changes === null) why = "the changes need [[old]] and [[new]] parts";
    else {
      const now = await readSpaceFile(kit, personId, name);
      if (now === null) why = `there's no ${name} in the space`;
      else {
        const done = applyChanges(now, changes);
        why = "why" in done ? done.why : await saveSpaceFile(kit, personId, name, done.text);
      }
    }
    return why === null && name !== null
      ? `[[edited: ${name} | ${linkTo(name)}]]`
      : `[[not-edited: ${shownName(m[1] ?? "")} | ${safe(why) ?? "it couldn't be changed"}]]`;
  });
  a = await swapEach(a, FILE_MARK, async (m) => {
    const name = spaceName(m[1] ?? "");
    let why: string | null;
    if (space === null) why = noName;
    else if (name === null) why = badName;
    else why = await saveSpaceFile(kit, personId, name, fileText(m[2] ?? ""));
    return why === null && name !== null
      ? `[[saved: ${name} | ${linkTo(name)}]]`
      : `[[not-saved: ${name ?? shownName(m[1] ?? "")} | ${safe(why) ?? "it couldn't be saved"}]]`;
  });
  a = await swapEach(a, DELETE_MARK, async (m) => {
    const name = spaceName(m[1] ?? "");
    const there =
      name === null ? [] : (await spaceFiles(kit.db, personId)).filter((f) => f.name === name);
    if (name === null || there.length === 0)
      return `[[not-deleted: ${shownName(m[1] ?? "")} | there's no file by that name]]`;
    await dropSpaceFile(kit, personId, name);
    return `[[deleted: ${name} | done]]`;
  });
  return cutShort(a);
}

// A file or change with no end mark (LNP38): the answer ran out of room partway through. Nothing
// is saved, and the half-written rest isn't shown; the card says why.
const OPEN_MARK = /\[\[\s*(edit[\s_-]?)?file\s*:\s*([^\]]*)\]\]/i;

export function cutShort(answer: string): string {
  const m = OPEN_MARK.exec(answer);
  if (m === null) return answer;
  const kind = m[1] === undefined ? "not-saved" : "not-edited";
  const why =
    "the answer ran out of room before the end of it; ask for a shorter file, or a change to part of it";
  return `${answer.slice(0, m.index).trimEnd()}\n[[${kind}: ${shownName(m[2] ?? "")} | ${why}]]`;
}

// A file of theirs the BCB read (LNP38), kept like a file they attached.
export const SPACE_KIND = "Space file, exact text";

// Reading their own file (LNP38): [[read-file: NAME]] gets the exact text of a file in their
// space, so the BCB can change part of it without guessing.
export const READ_FILE_MARK = /\[\[\s*read[\s_-]?file\s*:\s*([^\]]*)\]\]/gi;

export function readFilesOf(answer: string): string[] {
  const out: string[] = [];
  for (const m of answer.matchAll(READ_FILE_MARK)) {
    const name = spaceName(m[1] ?? "");
    if (name !== null && !out.includes(name)) out.push(name);
  }
  return out.slice(0, 3);
}

// A link to a file in their own space (LNP38): its name, so the BCB gets the file's exact text
// (a page read the usual way gives only its words, not what to change). Null for any other link.
export async function ownSpaceName(
  kit: Kit,
  personId: string,
  link: string,
): Promise<string | null> {
  const space = await spaceOf(kit, personId);
  if (space === null) return null;
  let at: URL;
  let mine: URL;
  try {
    at = new URL(link);
    mine = new URL(space);
  } catch {
    return null;
  }
  if (at.host !== mine.host || !at.pathname.startsWith(mine.pathname)) return null;
  const rest = at.pathname.slice(mine.pathname.length);
  return rest === "" ? "index.html" : spaceName(rest);
}

// Whether a reason a file wasn't saved is about room (then the card says who to ask for more).
function aboutRoom(why: string): boolean {
  return /\bMB\b|\bGB\b|files at most|spaces are full/.test(why);
}

const DID: Record<string, string> = {
  saved: "Saved to your space:",
  renamed: "Renamed to",
  edited: "Changed",
  deleted: "Deleted",
};
const NOT_DID: Record<string, string> = {
  saved: "Not saved",
  renamed: "Not renamed",
  edited: "Not changed",
  deleted: "Not deleted",
};

// What the side list shows for an answer with files in it.
export function savedText(answer: string): string {
  return answer.replace(SAVED_MARK, (_all, kind: string, name: string) => {
    const k = kind.toLowerCase();
    const base = k.replace(/^not-/, "");
    return k.startsWith("not-")
      ? `(${NOT_DID[base] ?? "Not done"}: ${name.trim()})`
      : `(${DID[base] ?? "Done:"} ${name.trim()})`;
  });
}

export type SavedPiece = { text: string } | { kind: string; name: string; extra: string };

export function savedPieces(text: string): SavedPiece[] {
  const out: SavedPiece[] = [];
  let at = 0;
  for (const m of text.matchAll(SAVED_MARK)) {
    const start = m.index ?? 0;
    if (start > at) out.push({ text: text.slice(at, start) });
    out.push({
      kind: (m[1] ?? "").toLowerCase(),
      name: (m[2] ?? "").trim(),
      extra: (m[3] ?? "").trim(),
    });
    at = start + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}

// A file the BCB saved, renamed, changed or deleted, in the chat: its link, and the person's
// posts page.
export function SpaceCard(props: { kind: string; name: string; extra: string }) {
  const failed = props.kind.startsWith("not-");
  const base = props.kind.replace(/^not-/, "");
  const link = !failed && /^https?:[/][/][^\s"<>]+$/.test(props.extra) ? props.extra : "";
  return (
    <div class="bcb-space-card" data-space-file={props.name} data-space-did={props.kind}>
      {failed ? (
        <>
          <strong>
            {NOT_DID[base] ?? "Not done"}: {props.name}
          </strong>
          <span>
            Because {props.extra}.{aboutRoom(props.extra) ? ` ${SPACE_MORE}` : ""}
          </span>
        </>
      ) : (
        <>
          <strong>
            {DID[base] ?? "Done:"} {props.name}
          </strong>
          {link === "" ? null : (
            <a class="bcb-space-link" href={link} target="_blank" rel="noopener">
              {link}
            </a>
          )}
        </>
      )}
      <a class="bcb-space-all" href="/BCB/posts" target="_top">
        All your posts
      </a>
    </div>
  );
}

// What the BCB is told, after its other moves.
export async function spaceHow(kit: Kit, personId: string): Promise<string> {
  const space = await spaceOf(kit, personId);
  if (space === null) return "";
  const files = await spaceFiles(kit.db, personId);
  const link = (name: string) => `${space}${name === "index.html" ? "" : name}`;
  const list =
    files.length === 0
      ? " none yet."
      : files
          .slice(0, 40)
          .map((f) => `\n  ${link(f.name)}`)
          .join("") + (files.length > 40 ? `\n  and ${files.length - 40} more` : "");
  return [
    "",
    "",
    `Their own web space: ${space} (${sizeText(used(files))} of ${await spaceLimitMb(kit.db, personId)} MB used).`,
    "- When they ask you to make a page, game, tool or file they can open or share, write the",
    "  whole file between a line [[file: NAME]] and a line [[/file]], NAME like index.html,",
    "  game.js or notes.txt (small letters, numbers and dashes, ending in .html, .css, .js,",
    "  .json, .txt, .md, .csv or .svg). It's saved there at once and they get its link, so say",
    "  so. index.html opens at the space's own address. The same name again replaces the file,",
    "  so to change a file write it out whole. Pages can link each other by name and use",
    `  files up to ${sizeText(SPACE_FILE_BYTES)}. Pages there run in a safe box: no sign-ins,`,
    "  cookies or saved browser storage (localStorage). Only make files when they ask.",
    "- To change part of a file without writing it all out, write a line [[edit-file: NAME]],",
    "  then for each change a line [[old]], the exact text now in the file (enough to be found only",
    "  once), a line [[new]] and what goes in its place, and last a line [[/edit-file]]. Put each",
    "  part on its own lines. To change every place some words are (a name used all over a page),",
    "  write [[old: every]] in place of [[old]]. Big pages: change parts, don't write them again.",
    "- Before changing a file you haven't seen the exact text of this chat, reply with only a line",
    "  [[read-file: NAME]]: you get its exact text and answer then. Never guess the old text.",
    "- Whether a file was saved or changed shows on a card under your answer, so don't say it's",
    "  done; say what you're doing (\"Changing it now\"). A card saying it wasn't: tell them why, fix it.",
    "- To rename a file, write a line [[rename-file: OLD | NEW]] (its old link stops working,",
    "  so say so). To delete one, a line [[delete-file: NAME]]; only when they ask.",
    `- All their posts, with links, size and Delete: ${kit.home}/BCB/posts (give this link when`,
    "  they ask for their posts or links; or list the links below).",
    `- If they need more room, tell them to contact Tony at ${SPACE_CONTACT}.`,
    `- Their posts now:${list}`,
  ].join("\n");
}

// ---- Sending files at the space address ----

// Every file goes out in a sandbox: scripts run, but with no address of their own, so no
// cookies, no sign-in and nothing of anyone else's.
const SANDBOX =
  "sandbox allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox " +
  "allow-modals allow-downloads allow-pointer-lock";

function plain(status: number, text: string, extra: Record<string, string> = {}): Response {
  return new Response(text, {
    status,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "content-security-policy": SANDBOX,
      "x-content-type-options": "nosniff",
      ...extra,
    },
  });
}

export async function spaceResponse(
  db: Database,
  files: Kit["files"],
  method: string,
  path: string,
): Promise<Response> {
  if (method !== "GET" && method !== "HEAD") return plain(405, "Only reading here.");
  if (path === "/" || path === "")
    return plain(200, "People's own spaces on Needpedia. Each one is at /THEIR_NAME/.");
  const m = /^[/]([a-z0-9_]{1,30})(?:[/]([^/]*))?$/.exec(path);
  if (m === null) return plain(404, "Not found.");
  const handle = m[1] ?? "";
  if (m[2] === undefined) return plain(301, "Moved.", { location: `/${handle}/` });
  let asked = m[2];
  try {
    asked = decodeURIComponent(asked);
  } catch {
    return plain(404, "Not found.");
  }
  const name = asked === "" ? "index.html" : spaceName(asked);
  if (name === null) return plain(404, "Not found.");
  const person = await personByFediverseName(db, handle);
  if (person === null) return plain(404, "Not found.");
  const rows = await db.sql<{ id: string; type: string }[]>`
    select id, type from assistants_space_files
    where person_id = ${person.personId} and name = ${name}`;
  const row = rows[0];
  const file = row === undefined ? null : await files.get(`assistants/space/${row.id}`);
  if (row === undefined || file === null) return plain(404, "Not found.");
  return new Response(method === "HEAD" ? null : new Uint8Array(file.bytes), {
    status: 200,
    headers: {
      "content-type": row.type,
      "content-security-policy": SANDBOX,
      "x-content-type-options": "nosniff",
      "access-control-allow-origin": "*",
      "referrer-policy": "no-referrer",
      "cache-control": "public, max-age=60",
    },
  });
}
