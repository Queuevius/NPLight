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

// How much room: each person, one file, how many files, and everyone together (so the disk
// never fills up).
export const SPACE_MB = 100;
export const SPACE_BYTES = SPACE_MB * 1024 * 1024;
export const SPACE_FILE_BYTES = 5 * 1024 * 1024;
export const SPACE_FILES = 500;
export const SPACE_ALL_BYTES = 5 * 1024 * 1024 * 1024;
export const SPACE_CONTACT = "Info@Needpedia.org";
export const SPACE_MORE = `Need more room? Contact Tony at ${SPACE_CONTACT}.`;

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
  if (mine > SPACE_BYTES) {
    await tellTony(
      kit,
      personId,
      `A person's space is full (${SPACE_MB} MB); they may ask for more.`,
    );
    return `the space would be over ${SPACE_MB} MB`;
  }
  const everyone = await kit.db.sql<{ n: string }[]>`
    select coalesce(sum(bytes), 0)::text as n from assistants_space_files`;
  const all = Number(everyone[0]?.n ?? "0") - (old?.bytes ?? 0) + bytes.length;
  if (all > SPACE_ALL_BYTES) {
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

export const FILE_MARK = /\[\[\s*file\s*:\s*([^\]]*)\]\]([\s\S]*?)\[\[\s*\/\s*file\s*\]\]/gi;
// Renaming (LNP37c): [[rename-file: OLD | NEW]].
export const RENAME_MARK = /\[\[\s*rename[\s_-]?file\s*:\s*([^|\]]*)\|([^\]]*)\]\]/gi;
// What a file becomes in the saved answer: [[saved: NAME | ADDRESS]] or [[not-saved: NAME | WHY]];
// a rename becomes [[renamed: NEW | ADDRESS]] or [[not-renamed: OLD | WHY]].
export const SAVED_MARK =
  /\[\[\s*(saved|not-saved|renamed|not-renamed)\s*:\s*([^|\]]*)\|([^\]]*)\]\]/gi;

// A file's text without a code box around it (models often add one).
export function fileText(raw: string): string {
  const t = raw.replace(/^\s*\n/, "").replace(/\n\s*$/, "");
  const box = /^\s*```[a-z0-9]*\n([\s\S]*?)\n```\s*$/i.exec(t);
  return box === null ? t : (box[1] ?? "");
}

// Saves each file the answer holds and puts a short mark in its place, which the chat shows as
// a card with the link (and the BCB reads later as what it saved).
export async function saveFilesIn(kit: Kit, personId: string, given: string): Promise<string> {
  const renames = [...given.matchAll(RENAME_MARK)];
  const found = [...given.matchAll(FILE_MARK)];
  if (found.length === 0 && renames.length === 0) return given;
  const space = await spaceOf(kit, personId);
  const linkTo = (name: string) => `${space ?? ""}${name === "index.html" ? "" : name}`;
  let renamedAll = "";
  let from = 0;
  for (const r of renames) {
    const start = r.index ?? 0;
    renamedAll += given.slice(from, start);
    from = start + r[0].length;
    const oldName = spaceName(r[1] ?? "");
    const newName = spaceName(r[2] ?? "");
    const shownOld = (r[1] ?? "").trim().slice(0, 80).replace(/[|\]]/g, "");
    let why: string | null;
    if (space === null) why = "this account has no name yet";
    else if (oldName === null || newName === null)
      why = "a name needs small letters and a kind like .html";
    else why = await renameSpaceFile(kit, personId, oldName, newName);
    renamedAll +=
      why === null && newName !== null
        ? `[[renamed: ${newName} | ${linkTo(newName)}]]`
        : `[[not-renamed: ${shownOld} | ${why ?? "it couldn't be renamed"}]]`;
  }
  const answer = renamedAll + given.slice(from);
  let out = "";
  let at = 0;
  for (const m of found) {
    const start = m.index ?? 0;
    out += answer.slice(at, start);
    at = start + m[0].length;
    const raw = (m[1] ?? "").trim().slice(0, 80).replace(/[|\]]/g, "");
    const name = spaceName(raw);
    let why: string | null;
    if (space === null) why = "this account has no name yet";
    else if (name === null) why = "the name needs small letters and a kind like .html";
    else why = await saveSpaceFile(kit, personId, name, fileText(m[2] ?? ""));
    out +=
      why === null && space !== null && name !== null
        ? `[[saved: ${name} | ${linkTo(name)}]]`
        : `[[not-saved: ${name ?? raw} | ${why ?? "it couldn't be saved"}]]`;
  }
  return out + answer.slice(at);
}

// What the side list shows for an answer with files in it.
export function savedText(answer: string): string {
  return answer.replace(SAVED_MARK, (_all, kind: string, name: string) => {
    const k = kind.toLowerCase();
    if (k === "saved") return `(Saved ${name.trim()})`;
    if (k === "renamed") return `(Renamed to ${name.trim()})`;
    return k === "not-saved" ? `(${name.trim()} not saved)` : `(${name.trim()} not renamed)`;
  });
}

export type SavedPiece =
  { text: string } | { saved: boolean; renamed: boolean; name: string; extra: string };

export function savedPieces(text: string): SavedPiece[] {
  const out: SavedPiece[] = [];
  let at = 0;
  for (const m of text.matchAll(SAVED_MARK)) {
    const start = m.index ?? 0;
    if (start > at) out.push({ text: text.slice(at, start) });
    const kind = (m[1] ?? "").toLowerCase();
    out.push({
      saved: kind === "saved" || kind === "renamed",
      renamed: kind.endsWith("renamed"),
      name: (m[2] ?? "").trim(),
      extra: (m[3] ?? "").trim(),
    });
    at = start + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}

// A saved file in the chat: its link, and the person's space page.
export function SpaceCard(props: {
  saved: boolean;
  renamed: boolean;
  name: string;
  extra: string;
}) {
  const link = props.saved && /^https?:[/][/][^\s"<>]+$/.test(props.extra) ? props.extra : "";
  return (
    <div class="bcb-space-card" data-space-file={props.name}>
      {link !== "" ? (
        <>
          <strong>
            {props.renamed ? "Renamed to" : "Saved to your space:"} {props.name}
          </strong>
          <a class="bcb-space-link" href={link} target="_blank" rel="noopener">
            {link}
          </a>
        </>
      ) : (
        <>
          <strong>
            {props.renamed ? "Not renamed" : "Not saved"}: {props.name}
          </strong>
          <span>
            Because {props.extra}. {SPACE_MORE}
          </span>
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
    `Their own web space: ${space} (${sizeText(used(files))} of ${SPACE_MB} MB used).`,
    "- When they ask you to make a page, game, tool or file they can open or share, write the",
    "  whole file between a line [[file: NAME]] and a line [[/file]], NAME like index.html,",
    "  game.js or notes.txt (small letters, numbers and dashes, ending in .html, .css, .js,",
    "  .json, .txt, .md, .csv or .svg). It's saved there at once and they get its link, so say",
    "  so. index.html opens at the space's own address. The same name again replaces the file,",
    "  so to change a file write it out whole. Pages can link each other by name and use",
    `  files up to ${sizeText(SPACE_FILE_BYTES)}. Pages there run in a safe box: no sign-ins,`,
    "  cookies or saved browser storage (localStorage). Only make files when they ask.",
    "- To rename a file, write a line [[rename-file: OLD | NEW]] (its old link stops working,",
    "  so say so). They can delete files on their posts page.",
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
