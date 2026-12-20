// One door for all incoming text (rule 3). Every source the website, the API,
// webhooks, assistants, messages, profiles and federation comes through takeIn,
// and each is checked the same way: cleaned, folded and matched against the
// banned word list held in the database. No pages or routes live here.
import type { Database } from "../db/offers.ts";

// The ways text can arrive. Every one is checked the same, with no exceptions.
export const SOURCES = [
  "site",
  "api",
  "webhook",
  "assistant",
  "message",
  "profile",
  "federation",
] as const;
export type Source = (typeof SOURCES)[number];

export const MAX_TEXT = 100000;
// Posts can be much longer (LNP44c). Tony: "Posts aren't supposed to have tiny limits like that."
// Old posts with long articles and pictures inside ran past the usual limit and couldn't be edited.
export const MAX_POST_TEXT = 5000000;
export const MAX_WORD = 100;

export type Refusal = "empty" | "too-long" | "banned-word" | "unknown-source";
export type Result = { ok: true; text: string } | { ok: false; why: Refusal; word?: string };

// True when this source is one we know.
function knownSource(source: string): source is Source {
  return (SOURCES as readonly string[]).includes(source);
}

// Hidden code points that must never reach the database. Tab (9) and newline
// (10) are kept on purpose. Control characters, zero-width marks and direction
// overrides are all refused.
function isHidden(code: number): boolean {
  return (
    code <= 8 ||
    (code >= 11 && code <= 31) ||
    (code >= 127 && code <= 159) ||
    (code >= 0x200b && code <= 0x200f) ||
    (code >= 0x202a && code <= 0x202e) ||
    (code >= 0x2060 && code <= 0x2069) ||
    code === 0xfeff
  );
}

// Every kind of line break becomes a newline, the letters are composed, hidden
// characters are removed, then both ends are trimmed.
export function clean(text: string): string {
  const one = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").normalize("NFC");
  let kept = "";
  for (const ch of one) {
    const code = ch.codePointAt(0) ?? 0;
    if (!isHidden(code)) kept += ch;
  }
  return kept.trim();
}

// The form used only for matching: accent marks and case are removed from the
// inside out, so "BaD", wide letters and accented "bad" all fold to "bad".
export function fold(text: string): string {
  const flat = clean(text).normalize("NFKD");
  let bare = "";
  for (const ch of flat) {
    if (/\p{M}/u.test(ch)) continue;
    bare += ch;
  }
  return bare.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
}

// True when this character is a letter or a number, used for the boundaries
// around a match. Anything else (space, punctuation) is not a word character.
function isWordChar(ch: string | undefined): boolean {
  return ch !== undefined && /[\p{L}\p{N}]/u.test(ch);
}

// The first word in the list found in the folded text as a whole word or phrase,
// not touching a letter or number on either side. Words like "c++" and "a.b"
// match exactly as written, never as patterns.
export function findBanned(text: string, words: string[]): string | undefined {
  const hay = fold(text);
  for (const word of words) {
    const needle = fold(word);
    if (needle === "") continue;
    let at = hay.indexOf(needle);
    while (at !== -1) {
      const before = at === 0 ? undefined : hay[at - 1];
      const after = hay[at + needle.length];
      if (!isWordChar(before) && !isWordChar(after)) return needle;
      at = hay.indexOf(needle, at + 1);
    }
  }
  return undefined;
}

// The door itself: it reads the banned word list and checks each text.
export type DoorIn = {
  // most: the longest text taken in; MAX_TEXT when left out.
  takeIn(text: string, source: string, most?: number): Promise<Result>;
  ban(word: string): Promise<boolean>;
  unban(word: string): Promise<boolean>;
  banned(): Promise<string[]>;
};

// Builds a DoorIn over a database. The list is kept in memory, but is read
// again after every ban or unban, so a change counts from the very next takeIn.
export function createDoorIn(db: Database): DoorIn {
  let cached: string[] | null = null;
  const list = async (): Promise<string[]> => {
    if (cached === null) {
      const rows = await db.sql<{ word: string }[]>`select word from core_banned_words`;
      cached = rows.map((row) => row.word);
    }
    return cached;
  };
  return {
    async takeIn(text: string, source: string, most: number = MAX_TEXT): Promise<Result> {
      if (!knownSource(source)) return { ok: false, why: "unknown-source" };
      const cleaned = clean(text);
      if (cleaned.length === 0) return { ok: false, why: "empty" };
      if (cleaned.length > most) return { ok: false, why: "too-long" };
      const word = findBanned(cleaned, await list());
      if (word !== undefined) return { ok: false, why: "banned-word", word };
      return { ok: true, text: cleaned };
    },
    async ban(word: string): Promise<boolean> {
      const folded = fold(word);
      if (folded === "" || folded.length > MAX_WORD) return false;
      await db.sql`insert into core_banned_words (word) values (${folded}) on conflict (word) do nothing`;
      cached = null;
      return true;
    },
    async unban(word: string): Promise<boolean> {
      const folded = fold(word);
      const rows =
        await db.sql`delete from core_banned_words where word = ${folded} returning word`;
      cached = null;
      return rows.length > 0;
    },
    async banned(): Promise<string[]> {
      return [...(await list())].sort();
    },
  };
}
