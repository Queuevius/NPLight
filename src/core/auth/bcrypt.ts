// Checks a password against a hash made by the old site (Ruby on Rails, Devise, bcrypt),
// so people copied from needpedia.org can sign in here with the password they already use.
// It only checks; new passwords here are always made with scrypt in offers.ts.
// Written out in full so the site needs no extra package. The starting numbers Blowfish
// uses are the hex digits of pi, worked out once on first use instead of pasted in.
import { timingSafeEqual } from "node:crypto";

// The 64 letters bcrypt writes with: dot, slash, capitals, small letters, then digits.
const letters = (from: string, to: string) =>
  String.fromCharCode(
    ...Array.from(
      { length: to.charCodeAt(0) - from.charCodeAt(0) + 1 },
      (_, i) => from.charCodeAt(0) + i,
    ),
  );
const ALPHABET = "./" + letters("A", "Z") + letters("a", "z") + letters("0", "9");
const SHAPE = /^\$2[aby]\$(\d\d)\$([./A-Za-z0-9]{22})([./A-Za-z0-9]{31})$/;
// The words "OrpheanBeholderScryDoubt" as six numbers, the text bcrypt scrambles.
const MAGIC = [0x4f727068, 0x65616e42, 0x65686f6c, 0x64657253, 0x63727944, 0x6f756274];

let piWords: Uint32Array | null = null;

// Arctangent of one over x, times the scale, as a whole number.
function arctanInverse(x: bigint, scale: bigint): bigint {
  let term = scale / x;
  let sum = term;
  const xx = x * x;
  for (let k = 3n, sign = -1n; term !== 0n; k += 2n, sign = -sign) {
    term /= xx;
    sum += (sign * term) / k;
  }
  return sum;
}

// The first 1042 groups of eight hex digits of pi after the point, worked out once.
function startingWords(): Uint32Array {
  if (piWords !== null) return piWords;
  const count = 18 + 4 * 256;
  const bits = BigInt(count * 32 + 64);
  const scale = 1n << bits;
  const pi = 16n * arctanInverse(5n, scale) - 4n * arctanInverse(239n, scale);
  const fraction = (pi - 3n * scale) >> 64n;
  const words = new Uint32Array(count);
  for (let i = 0; i < count; i += 1) {
    words[i] = Number((fraction >> BigInt((count - 1 - i) * 32)) & 0xffffffffn);
  }
  piWords = words;
  return words;
}

// Turns bcrypt's own base64 letters into bytes.
function decode(text: string, length: number): Uint8Array {
  const out = new Uint8Array(length);
  let o = 0;
  const at = (i: number) => ALPHABET.indexOf(text[i] ?? "");
  for (let i = 0; o < length; i += 4) {
    const a = at(i);
    const b = at(i + 1);
    out[o++] = (a << 2) | (b >> 4);
    if (o >= length) break;
    const c = at(i + 2);
    out[o++] = ((b & 15) << 4) | (c >> 2);
    if (o >= length) break;
    out[o++] = ((c & 3) << 6) | at(i + 3);
  }
  return out;
}

// Turns bytes into bcrypt's own base64 letters.
function encode(bytes: Uint8Array): string {
  let text = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] ?? 0;
    const b = bytes[i + 1] ?? 0;
    const c = bytes[i + 2] ?? 0;
    text += (ALPHABET[a >> 2] ?? "") + (ALPHABET[((a & 3) << 4) | (b >> 4)] ?? "");
    if (i + 1 >= bytes.length) break;
    text += ALPHABET[((b & 15) << 2) | (c >> 6)] ?? "";
    if (i + 2 >= bytes.length) break;
    text += ALPHABET[c & 63] ?? "";
  }
  return text;
}

type State = { p: Uint32Array; s: Uint32Array };

// Scrambles one pair of numbers in place.
function encipher(st: State, lr: Uint32Array): void {
  const { p, s } = st;
  const f = (x: number) =>
    ((((s[x >>> 24] ?? 0) + (s[256 + ((x >>> 16) & 255)] ?? 0)) ^
      (s[512 + ((x >>> 8) & 255)] ?? 0)) +
      (s[768 + (x & 255)] ?? 0)) >>>
    0;
  let l = ((lr[0] ?? 0) ^ (p[0] ?? 0)) >>> 0;
  let r = lr[1] ?? 0;
  for (let i = 1; i <= 16; i += 2) {
    r = (r ^ f(l) ^ (p[i] ?? 0)) >>> 0;
    l = (l ^ f(r) ^ (p[i + 1] ?? 0)) >>> 0;
  }
  lr[0] = (r ^ (p[17] ?? 0)) >>> 0;
  lr[1] = l;
}

// Reads four bytes as one number, going round to the start when the bytes run out.
function reader(data: Uint8Array): () => number {
  let j = 0;
  return () => {
    let word = 0;
    for (let k = 0; k < 4; k += 1) {
      word = ((word << 8) | (data[j] ?? 0)) >>> 0;
      j = (j + 1) % data.length;
    }
    return word;
  };
}

// Mixes the key, and the salt when given, into the state.
function mix(st: State, key: Uint8Array, salt: Uint8Array | null): void {
  const nextKey = reader(key);
  for (let i = 0; i < 18; i += 1) st.p[i] = ((st.p[i] ?? 0) ^ nextKey()) >>> 0;
  const nextSalt = salt === null ? () => 0 : reader(salt);
  const lr = new Uint32Array(2);
  const fill = (into: Uint32Array, count: number) => {
    for (let i = 0; i < count; i += 2) {
      lr[0] = ((lr[0] ?? 0) ^ nextSalt()) >>> 0;
      lr[1] = ((lr[1] ?? 0) ^ nextSalt()) >>> 0;
      encipher(st, lr);
      into[i] = lr[0] ?? 0;
      into[i + 1] = lr[1] ?? 0;
    }
  };
  fill(st.p, 18);
  fill(st.s, 1024);
}

// Makes the hash bcrypt would make for this password, cost and salt.
function hashWith(password: string, cost: number, saltText: string): string {
  const raw = Buffer.from(password, "utf8");
  const key = new Uint8Array(Math.min(raw.length + 1, 72));
  key.set(raw.subarray(0, key.length));
  const salt = decode(saltText, 16);
  const words = startingWords();
  const st: State = { p: words.slice(0, 18), s: words.slice(18) };
  mix(st, key, salt);
  for (let round = 0; round < 2 ** cost; round += 1) {
    mix(st, key, null);
    mix(st, salt, null);
  }
  const text = Uint32Array.from(MAGIC);
  const pair = new Uint32Array(2);
  for (let i = 0; i < 6; i += 2) {
    pair[0] = text[i] ?? 0;
    pair[1] = text[i + 1] ?? 0;
    for (let n = 0; n < 64; n += 1) encipher(st, pair);
    text[i] = pair[0] ?? 0;
    text[i + 1] = pair[1] ?? 0;
  }
  const bytes = new Uint8Array(24);
  for (let i = 0; i < 6; i += 1) {
    const w = text[i] ?? 0;
    bytes.set([w >>> 24, (w >>> 16) & 255, (w >>> 8) & 255, w & 255], i * 4);
  }
  return encode(bytes.subarray(0, 23));
}

// True when the text has the shape of a hash from the old site.
export function isOldSiteHash(stored: string): boolean {
  return SHAPE.test(stored);
}

// True only when the password matches a hash from the old site. Anything else gives false.
export function verifyOldSitePassword(password: string, stored: string): boolean {
  const m = SHAPE.exec(stored);
  if (m === null) return false;
  const cost = Number(m[1]);
  if (cost < 4 || cost > 16) return false;
  const made = Buffer.from(hashWith(password, cost, m[2] ?? ""));
  const known = Buffer.from(m[3] ?? "");
  return made.length === known.length && timingSafeEqual(made, known);
}
