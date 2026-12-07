// Record IDs and home copy. Every record gets a random global ID plus its home copy (rule 15).
import { createHash, randomInt } from "node:crypto";

// The ID alphabet leaves out letters that look like numbers or each other.
const ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz";
const ID_LENGTH = 26;
const ID_SHAPE = /^[0123456789abcdefghjkmnpqrstvwxyz]{26}$/;

export type Ref = { id: string; home: string };

// A fresh ID has no time or counter inside, so IDs do not sort by age.
export function newId(): string {
  let id = "";
  for (let i = 0; i < ID_LENGTH; i += 1) id += ALPHABET[randomInt(ALPHABET.length)] ?? "";
  return id;
}

// The ID a record copied from needpedia.org gets: always the same for the same kind and old
// number, so the import can run again and old addresses can find the copy.
export function oldSiteId(kind: string, oldId: number | string): string {
  const bytes = createHash("sha256").update(`needpedia-old:${kind}:${oldId}`).digest();
  let out = "";
  for (let i = 0; i < ID_LENGTH; i += 1) out += ALPHABET[(bytes[i] ?? 0) & 31];
  return out;
}

// True only for exactly 26 characters from the shared alphabet.
export function isId(value: string): boolean {
  return ID_SHAPE.test(value);
}

// Builds a record pointer from a web origin and an ID. A trailing slash is allowed and dropped.
export function makeRef(home: string, id: string): Ref {
  if (!isId(id)) throw new Error(`Bad record id: ${id}`);
  let url: URL;
  try {
    url = new URL(home);
  } catch {
    throw new Error(`Bad home origin: ${home}`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:")
    throw new Error(`Bad home origin: ${home}`);
  if (url.username !== "" || url.password !== "") throw new Error(`Bad home origin: ${home}`);
  if (url.pathname !== "/") throw new Error(`Bad home origin: ${home}`);
  if (url.search !== "" || url.hash !== "") throw new Error(`Bad home origin: ${home}`);
  return { id, home: url.origin };
}

// The public web address of a record pointer.
export function refUrl(ref: Ref): string {
  return `${ref.home}/r/${ref.id}`;
}

// Turns a public record URL back into a pointer. Anything else gives null.
export function parseRefUrl(url: string): Ref | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  if (parsed.username !== "" || parsed.password !== "") return null;
  if (parsed.search !== "" || parsed.hash !== "") return null;
  const mark = "/r/";
  if (!parsed.pathname.startsWith(mark)) return null;
  const id = parsed.pathname.slice(mark.length);
  if (!isId(id) || parsed.pathname !== `${mark}${id}`) return null;
  return { id, home: parsed.origin };
}
