// Documents a person attaches for their BCB to read (LNP34). Tony (BC35) asked for all common
// text formats, Word and LibreOffice files included, PDF files and web links. This file turns a
// file's bytes into its words: plain text (also markdown and CSV), web pages saved as files,
// Word (docx), LibreOffice Writer (odt) and PDF. Built-in unzipping only, no packages.

export type DocWords = { kind: string; words: string } | { problem: string };

// The most a file may hold once unzipped, and the most words kept from it.
const MOST_UNZIPPED = 40 * 1024 * 1024;
export const MOST_KEPT = 200000;

const latin = new TextDecoder("latin1");

// Reads a whole stream of bytes, stopping (and giving back what came) past the limit or on an
// error: some files have junk after their packed part.
async function drain(stream: ReadableStream<Uint8Array>, most: number): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  let size = 0;
  const reader = stream.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done || value === undefined) break;
      parts.push(value);
      size += value.length;
      if (size > most) {
        await reader.cancel();
        break;
      }
    }
  } catch {
    // Keep what came before the error.
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

export async function unpack(
  bytes: Uint8Array,
  format: "deflate" | "deflate-raw",
  most = MOST_UNZIPPED,
): Promise<Uint8Array> {
  const copy = new Uint8Array(bytes);
  const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream(format));
  return drain(stream, most);
}

// ---- Zip files (Word and LibreOffice documents are zip files of XML) ----

function u16(b: Uint8Array, at: number): number {
  return (b[at] ?? 0) | ((b[at + 1] ?? 0) << 8);
}

function u32(b: Uint8Array, at: number): number {
  return (u16(b, at) | (u16(b, at + 2) << 16)) >>> 0;
}

// The names in a zip file, each with a way to get its bytes. Null when it isn't a zip.
export function zipEntries(b: Uint8Array): Map<string, () => Promise<Uint8Array>> | null {
  let end = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 70000); i--) {
    if (u32(b, i) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) return null;
  const count = u16(b, end + 10);
  let at = u32(b, end + 16);
  const out = new Map<string, () => Promise<Uint8Array>>();
  for (let n = 0; n < count && at + 46 <= b.length; n++) {
    if (u32(b, at) !== 0x02014b50) break;
    const method = u16(b, at + 10);
    const packed = u32(b, at + 20);
    const nameLength = u16(b, at + 28);
    const extra = u16(b, at + 30);
    const note = u16(b, at + 32);
    const local = u32(b, at + 42);
    const raw = b.subarray(at + 46, at + 46 + nameLength);
    let name: string;
    try {
      name = new TextDecoder("utf-8", { fatal: true }).decode(raw);
    } catch {
      name = latin.decode(raw);
    }
    at += 46 + nameLength + extra + note;
    if (u32(b, local) !== 0x04034b50) continue;
    const start = local + 30 + u16(b, local + 26) + u16(b, local + 28);
    const data = b.subarray(start, start + packed);
    if (method === 0) out.set(name, async () => data);
    else if (method === 8) out.set(name, () => unpack(data, "deflate-raw"));
  }
  return out;
}

// ---- XML and web page words ----

export function entities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e: string) => {
    const named: Record<string, string> = {
      amp: "&",
      lt: "<",
      gt: ">",
      quot: '"',
      apos: "'",
      nbsp: " ",
    };
    if (e[0] !== "#") return named[e.toLowerCase()] ?? all;
    const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : all;
  });
}

function tidy(s: string): string {
  return s
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Word: the words in its text runs, a new line at each paragraph.
export function wordWords(xml: string): string {
  let out = "";
  const parts = /<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\/>|<w:(?:br|cr)(?:\s[^>]*)?\/>|<\/w:p>/g;
  for (const m of xml.matchAll(parts)) {
    if (m[1] !== undefined) out += entities(m[1]);
    else if (m[0].startsWith("<w:tab")) out += "\t";
    else out += "\n";
  }
  return tidy(out);
}

// LibreOffice Writer: paragraphs and headings, its spaces, tabs and line breaks.
export function writerWords(xml: string): string {
  const body = xml.replace(/<office:annotation[\s\S]*?<\/office:annotation>/g, "");
  const spaced = body
    .replace(/<text:s(?:\s+text:c="(\d+)")?\s*\/>/g, (_a, n: string | undefined) =>
      " ".repeat(Math.min(Number(n ?? "1"), 40)),
    )
    .replace(/<text:tab\s*\/>/g, "\t")
    .replace(/<text:line-break\s*\/>/g, "\n")
    .replace(/<\/text:(?:p|h)>/g, "\n")
    .replace(/<[^>]+>/g, "");
  return tidy(entities(spaced));
}

// A web page saved as a file: its words, without scripts and looks.
export function pageWords(page: string): string {
  const plain = page
    .replace(/<(script|style|noscript|svg)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|tr|title|section|article|header|footer|blockquote|pre)>/gi, "\n")
    .replace(/<(td|th)\b[^>]*>/gi, "\t")
    .replace(/<[^>]+>/g, "");
  return tidy(entities(plain).replace(/[ \t]{2,}/g, " "));
}

// ---- PDF ----
// A PDF is numbered objects; pages point at content (drawing steps, packed) and fonts. Words are
// the strings shown by the text steps, read through each font's table of letters when it has one.

type PdfValue =
  | number
  | boolean
  | null
  | { name: string }
  | { str: string }
  | { ref: number }
  | { op: string }
  | PdfValue[]
  | PdfDict;

type PdfDict = { dict: Map<string, PdfValue> };

const SPACE = /[\0\t\n\f\r ]/;
const DELIM = /[()<>[\]{}/%]/;

function readerOf(s: string): Reader {
  const r = new Reader();
  r.s = s;
  return r;
}

// Reads PDF values one at a time from text where each character is one byte.
class Reader {
  at = 0;
  s = "";

  skip(): void {
    for (;;) {
      const ch = this.s[this.at];
      if (ch === undefined) return;
      if (SPACE.test(ch)) this.at++;
      else if (ch === "%") {
        while (this.at < this.s.length && this.s[this.at] !== "\n" && this.s[this.at] !== "\r")
          this.at++;
      } else return;
    }
  }

  word(): string {
    const from = this.at;
    while (this.at < this.s.length) {
      const ch = this.s[this.at] ?? "";
      if (SPACE.test(ch) || DELIM.test(ch)) break;
      this.at++;
    }
    return this.s.slice(from, this.at);
  }

  literal(): string {
    let out = "";
    let depth = 1;
    this.at++;
    while (this.at < this.s.length) {
      const ch = this.s[this.at++] ?? "";
      if (ch === "(") depth++;
      if (ch === ")" && --depth === 0) break;
      if (ch !== "\\") {
        out += ch;
        continue;
      }
      const e = this.s[this.at++] ?? "";
      const plain: Record<string, string> = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" };
      if (plain[e] !== undefined) out += plain[e];
      else if (/[0-7]/.test(e)) {
        let oct = e;
        while (oct.length < 3 && /[0-7]/.test(this.s[this.at] ?? "")) oct += this.s[this.at++];
        out += String.fromCharCode(parseInt(oct, 8) & 255);
      } else if (e === "\r") {
        if (this.s[this.at] === "\n") this.at++;
      } else if (e !== "\n") out += e;
    }
    return out;
  }

  hex(): string {
    const end = this.s.indexOf(">", this.at);
    const digits = this.s
      .slice(this.at + 1, end < 0 ? this.s.length : end)
      .replace(/[^0-9a-f]/gi, "");
    this.at = end < 0 ? this.s.length : end + 1;
    let out = "";
    for (let i = 0; i < digits.length; i += 2)
      out += String.fromCharCode(parseInt((digits.slice(i, i + 2) + "0").slice(0, 2), 16));
    return out;
  }

  // The next value; an operator word comes back as op. Undefined at the end.
  value(): PdfValue | undefined {
    this.skip();
    const ch = this.s[this.at];
    if (ch === undefined) return undefined;
    if (ch === "/") {
      this.at++;
      return {
        name: this.word().replace(/#([0-9a-f]{2})/gi, (_a, h: string) =>
          String.fromCharCode(parseInt(h, 16)),
        ),
      };
    }
    if (ch === "(") return { str: this.literal() };
    if (ch === "<" && this.s[this.at + 1] === "<") {
      this.at += 2;
      const dict = new Map<string, PdfValue>();
      for (;;) {
        this.skip();
        if (this.s.startsWith(">>", this.at) || this.at >= this.s.length) {
          this.at += 2;
          return { dict };
        }
        const key = this.value();
        const v = this.value();
        if (key === undefined || v === undefined) return { dict };
        if (typeof key === "object" && key !== null && "name" in key) dict.set(key.name, v);
      }
    }
    if (ch === "<") return { str: this.hex() };
    if (ch === "[") {
      this.at++;
      const list: PdfValue[] = [];
      for (;;) {
        this.skip();
        if (this.s[this.at] === "]" || this.at >= this.s.length) {
          this.at++;
          return list;
        }
        const v = this.value();
        if (v === undefined) return list;
        list.push(v);
      }
    }
    if (ch === "]" || ch === ">" || ch === ")" || ch === "{" || ch === "}") {
      this.at++;
      return { op: ch };
    }
    const w = this.word();
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(w)) {
      // Two whole numbers and R point at another object.
      const back = this.at;
      const save = this.s.slice(this.at, this.at + 24);
      const r = /^\s+(\d+)\s+R(?![A-Za-z])/.exec(save);
      if (r !== null && /^\d+$/.test(w)) {
        this.at += r[0].length;
        return { ref: Number(w) };
      }
      this.at = back;
      return Number(w);
    }
    if (w === "true") return true;
    if (w === "false") return false;
    if (w === "null") return null;
    return { op: w === "" ? (this.s[this.at++] ?? "") : w };
  }
}

function isDict(v: PdfValue | undefined): v is PdfDict {
  return typeof v === "object" && v !== null && "dict" in v;
}

function nameOf(v: PdfValue | undefined): string {
  return typeof v === "object" && v !== null && "name" in v ? v.name : "";
}

function latinBytes(s: string): Uint8Array {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 255;
  return out;
}

// Text-safe packing some PDF makers use: five characters for every four bytes.
function base85(b: Uint8Array): Uint8Array {
  const s = latin.decode(b).replace(/\s/g, "");
  const end = s.indexOf("~>");
  const body = s.slice(s.startsWith("<~") ? 2 : 0, end < 0 ? s.length : end);
  const out: number[] = [];
  let group: number[] = [];
  const flush = (n: number) => {
    while (group.length < 5) group.push(84);
    let v = 0;
    for (const g of group) v = v * 85 + g;
    for (let k = 0; k < n; k++) out.push((v >>> (24 - 8 * k)) & 255);
    group = [];
  };
  for (const ch of body) {
    if (ch === "z" && group.length === 0) {
      out.push(0, 0, 0, 0);
      continue;
    }
    const c = ch.charCodeAt(0) - 33;
    if (c < 0 || c > 84) continue;
    group.push(c);
    if (group.length === 5) flush(4);
  }
  if (group.length > 1) flush(group.length - 1);
  return Uint8Array.from(out);
}

type PdfObject = { value: PdfValue; packed: Uint8Array | null };

class Pdf {
  readonly objects = new Map<number, PdfObject>();
  readonly opened = new Map<number, Uint8Array>();
  root = 0;
  locked = false;

  get(v: PdfValue | undefined): PdfValue | undefined {
    for (let hops = 0; hops < 8; hops++) {
      if (typeof v === "object" && v !== null && "ref" in v) v = this.objects.get(v.ref)?.value;
      else return v;
    }
    return undefined;
  }

  dictOf(v: PdfValue | undefined): Map<string, PdfValue> {
    const d = this.get(v);
    return isDict(d) ? d.dict : new Map();
  }

  // An object's stream, unpacked. Pictures and other packings give nothing.
  async stream(v: PdfValue | undefined): Promise<Uint8Array> {
    if (typeof v !== "object" || v === null || !("ref" in v)) return new Uint8Array();
    const kept = this.opened.get(v.ref);
    if (kept !== undefined) return kept;
    const o = this.objects.get(v.ref);
    let out: Uint8Array = new Uint8Array();
    if (o !== undefined && o.packed !== null && isDict(o.value)) {
      const f = this.get(o.value.dict.get("Filter"));
      const filters = (Array.isArray(f) ? f : f === undefined ? [] : [f]).map((x) =>
        nameOf(this.get(x)),
      );
      out = o.packed;
      for (const f of filters) {
        if (f === "FlateDecode") out = await unpack(out, "deflate");
        else if (f === "ASCII85Decode") out = base85(out);
        else if (f === "ASCIIHexDecode") out = latinBytes(readerOf(`<${latin.decode(out)}`).hex());
        else {
          out = new Uint8Array();
          break;
        }
      }
    }
    this.opened.set(v.ref, out);
    return out;
  }
}

async function readPdf(b: Uint8Array): Promise<Pdf> {
  const pdf = new Pdf();
  const s = latin.decode(b);
  const head = /(\d+)\s+(\d+)\s+obj\b/g;
  for (const m of s.matchAll(head)) {
    const r = readerOf(s);
    r.at = (m.index ?? 0) + m[0].length;
    const value = r.value();
    if (value === undefined) continue;
    let packed: Uint8Array | null = null;
    r.skip();
    if (s.startsWith("stream", r.at)) {
      let start = r.at + 6;
      if (s[start] === "\r") start++;
      if (s[start] === "\n") start++;
      let end = s.indexOf("endstream", start);
      if (end < 0) end = s.length;
      const len = isDict(value) ? value.dict.get("Length") : undefined;
      if (typeof len === "number" && start + len <= end) end = start + len;
      packed = b.subarray(start, end);
    }
    pdf.objects.set(Number(m[1]), { value, packed });
  }
  // Objects kept inside other objects' streams (newer files).
  for (const [n, o] of [...pdf.objects]) {
    if (!isDict(o.value) || nameOf(o.value.dict.get("Type")) !== "ObjStm") continue;
    const inner = latin.decode(await pdf.stream({ ref: n }));
    const first = pdf.get(o.value.dict.get("First"));
    const count = pdf.get(o.value.dict.get("N"));
    if (typeof first !== "number" || typeof count !== "number") continue;
    const r = readerOf(inner);
    const heads: number[] = [];
    for (let i = 0; i < count * 2; i++) heads.push(Number(r.value()));
    for (let i = 0; i < count; i++) {
      const num = heads[i * 2] ?? -1;
      if (pdf.objects.has(num)) continue;
      const one = readerOf(inner);
      one.at = first + (heads[i * 2 + 1] ?? 0);
      const value = one.value();
      if (value !== undefined) pdf.objects.set(num, { value, packed: null });
    }
  }
  const trailer = /trailer\s*(<<)/g;
  for (const m of s.matchAll(trailer)) {
    const r = readerOf(s);
    r.at = (m.index ?? 0) + m[0].length - 2;
    const t = r.value();
    if (!isDict(t)) continue;
    const root = t.dict.get("Root");
    if (typeof root === "object" && root !== null && "ref" in root) pdf.root = root.ref;
    if (t.dict.has("Encrypt")) pdf.locked = true;
  }
  for (const [n, o] of pdf.objects) {
    if (!isDict(o.value)) continue;
    const type = nameOf(o.value.dict.get("Type"));
    if (type === "XRef") {
      if (o.value.dict.has("Encrypt")) pdf.locked = true;
      const root = o.value.dict.get("Root");
      if (pdf.root === 0 && typeof root === "object" && root !== null && "ref" in root)
        pdf.root = root.ref;
    }
    if (type === "Catalog" && pdf.root === 0) pdf.root = n;
  }
  return pdf;
}

// A font's way from string bytes to letters: how many bytes a letter takes, and its table.
type Letters = { width: number; table: Map<number, string> | null };

// A font as the page reader needs it: its letters and how wide each one is (in thousandths).
type Font = Letters & { widths: Map<number, number>; usual: number };

function utf16(bytes: string): string {
  let out = "";
  for (let i = 0; i + 1 < bytes.length; i += 2)
    out += String.fromCharCode((bytes.charCodeAt(i) << 8) | bytes.charCodeAt(i + 1));
  return out;
}

function codeOf(bytes: string): number {
  let n = 0;
  for (let i = 0; i < bytes.length; i++) n = n * 256 + bytes.charCodeAt(i);
  return n;
}

// A font's table of letters (the program a PDF keeps for copying text out).
export function letterTable(cmap: string): Letters {
  const table = new Map<number, string>();
  let width = 0;
  const r = readerOf(cmap);
  const stack: PdfValue[] = [];
  let mode = "";
  for (let v = r.value(); v !== undefined; v = r.value()) {
    if (typeof v !== "object" || v === null || !("op" in v)) {
      stack.push(v);
      continue;
    }
    const op = v.op;
    if (op === "begincodespacerange" || op === "beginbfchar" || op === "beginbfrange") mode = op;
    else if (op === "endcodespacerange") {
      const lo = stack[0];
      if (typeof lo === "object" && lo !== null && "str" in lo) width = lo.str.length;
      mode = "";
    } else if (op === "endbfchar") {
      for (let i = 0; i + 1 < stack.length; i += 2) {
        const a = stack[i];
        const d = stack[i + 1];
        if (
          typeof a === "object" &&
          a !== null &&
          "str" in a &&
          typeof d === "object" &&
          d !== null &&
          "str" in d
        )
          table.set(codeOf(a.str), utf16(d.str));
      }
      mode = "";
    } else if (op === "endbfrange") {
      for (let i = 0; i + 2 < stack.length; i += 3) {
        const a = stack[i];
        const z = stack[i + 1];
        const d = stack[i + 2];
        if (typeof a !== "object" || a === null || !("str" in a)) continue;
        if (typeof z !== "object" || z === null || !("str" in z)) continue;
        const lo = codeOf(a.str);
        const hi = Math.min(codeOf(z.str), lo + 65535);
        if (Array.isArray(d)) {
          d.forEach((x, k) => {
            if (typeof x === "object" && x !== null && "str" in x) table.set(lo + k, utf16(x.str));
          });
        } else if (typeof d === "object" && d !== null && "str" in d) {
          const base = utf16(d.str);
          const last = base.charCodeAt(base.length - 1);
          for (let c = lo; c <= hi; c++)
            table.set(c, base.slice(0, -1) + String.fromCharCode(last + (c - lo)));
        }
      }
      mode = "";
    }
    if (mode === "" || op.startsWith("begin")) stack.length = 0;
  }
  return { width: width === 0 ? 1 : width, table };
}

// The 128 to 159 bytes in the usual western font coding, as letters.
const WESTERN: Record<number, number> = {
  128: 8364,
  130: 8218,
  131: 402,
  132: 8222,
  133: 8230,
  134: 8224,
  135: 8225,
  136: 710,
  137: 8240,
  138: 352,
  139: 8249,
  140: 338,
  142: 381,
  145: 8216,
  146: 8217,
  147: 8220,
  148: 8221,
  149: 8226,
  150: 8211,
  151: 8212,
  152: 732,
  153: 8482,
  154: 353,
  155: 8250,
  156: 339,
  158: 382,
  159: 376,
};

// A string's codes, each as its letters and its width.
function glyphs(bytes: string, f: Font | undefined): { text: string; wide: number }[] {
  const out: { text: string; wide: number }[] = [];
  const step = f?.width ?? 1;
  for (let i = 0; i + step <= bytes.length; i += step) {
    const code = codeOf(bytes.slice(i, i + step));
    let text = "";
    if (f === undefined || f.table === null || f.table.size === 0)
      text = step === 2 ? "" : String.fromCharCode(WESTERN[code] ?? code);
    else text = f.table.get(code) ?? (step === 1 ? String.fromCharCode(code) : "");
    out.push({ text, wide: (f?.widths.get(code) ?? f?.usual ?? 500) / 1000 });
  }
  return out;
}

function numbers(v: PdfValue | undefined): number[] {
  return Array.isArray(v) ? v.map((x) => (typeof x === "number" ? x : 0)) : [];
}

async function fontsOf(pdf: Pdf, resources: Map<string, PdfValue>): Promise<Map<string, Font>> {
  const out = new Map<string, Font>();
  for (const [name, ref] of pdf.dictOf(resources.get("Font"))) {
    const font = pdf.dictOf(ref);
    const two = nameOf(pdf.get(font.get("Subtype"))) === "Type0";
    const widths = new Map<number, number>();
    let usual = 500;
    if (two) {
      const kids = pdf.get(font.get("DescendantFonts"));
      const cid = pdf.dictOf(Array.isArray(kids) ? kids[0] : undefined);
      const dw = pdf.get(cid.get("DW"));
      usual = typeof dw === "number" ? dw : 1000;
      const w = pdf.get(cid.get("W"));
      const list = Array.isArray(w) ? w.map((x) => pdf.get(x)) : [];
      for (let i = 0; i < list.length && widths.size < 70000;) {
        const first = list[i];
        const next = list[i + 1];
        if (typeof first !== "number") break;
        if (Array.isArray(next)) {
          numbers(next.map((x) => pdf.get(x) ?? 0)).forEach((x, k) => widths.set(first + k, x));
          i += 2;
        } else {
          const last = list[i + 2];
          if (typeof next !== "number" || typeof last !== "number") break;
          for (let c = first; c <= Math.min(next, first + 65535); c++) widths.set(c, last);
          i += 3;
        }
      }
    } else {
      const firstChar = pdf.get(font.get("FirstChar"));
      const list = pdf.get(font.get("Widths"));
      const w = Array.isArray(list) ? list.map((x) => pdf.get(x) ?? 0) : [];
      numbers(w).forEach((x, k) =>
        widths.set((typeof firstChar === "number" ? firstChar : 0) + k, x),
      );
      const seen = [...widths.values()].filter((x) => x > 0);
      if (seen.length > 0) usual = seen.reduce((a, x) => a + x, 0) / seen.length;
    }
    const uni = font.get("ToUnicode");
    const t: Letters =
      uni === undefined
        ? { width: 1, table: null }
        : letterTable(latin.decode(await pdf.stream(uni)));
    out.set(name, { width: two ? 2 : t.width, table: t.table, widths, usual });
  }
  return out;
}

// A place-changing grid of six numbers, as PDF drawing steps use them.
type Grid = [number, number, number, number, number, number];
const PLAIN: Grid = [1, 0, 0, 1, 0, 0];

function times(m: Grid, n: Grid): Grid {
  return [
    m[0] * n[0] + m[1] * n[2],
    m[0] * n[1] + m[1] * n[3],
    m[2] * n[0] + m[3] * n[2],
    m[2] * n[1] + m[3] * n[3],
    m[4] * n[0] + m[5] * n[2] + n[4],
    m[4] * n[1] + m[5] * n[3] + n[5],
  ];
}

function gridOf(stack: PdfValue[]): Grid | null {
  const six = stack.slice(-6);
  return six.length === 6 && six.every((x) => typeof x === "number") ? (six as Grid) : null;
}

// Letters written right to left (Hebrew and Arabic), which PDF files keep in drawn order.
const RIGHT_TO_LEFT = /^[\s\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]+$/;

// A run of words where it sits on the page: its left and right edge, height and line.
type Piece = { x: number; end: number; y: number; tall: number; text: string };

// The words one page's drawing steps show. Pieces go into lines by where they sit, so letters
// drawn later with a second font land in place; lines keep the order they were drawn in, so
// columns stay apart.
function stepsWords(steps: string, fonts: Map<string, Font>): string {
  const r = readerOf(steps);
  const stack: PdfValue[] = [];
  const saved: Grid[] = [];
  let ctm: Grid = PLAIN;
  let tm: Grid = PLAIN;
  let tlm: Grid = PLAIN;
  let font: Font | undefined;
  let size = 12;
  let leading = 0;
  const pieces: Piece[] = [];
  const move = (tx: number, ty: number) => {
    tlm = times([1, 0, 0, 1, tx, ty], tlm);
    tm = tlm;
  };
  const say = (v: PdfValue | undefined) => {
    if (typeof v !== "object" || v === null || !("str" in v)) return;
    const g = glyphs(v.str, font);
    const at = times(tm, ctm);
    const wide = g.reduce((n, x) => n + x.wide, 0) * size;
    const text = g.map((x) => x.text).join("");
    tm = times([1, 0, 0, 1, wide, 0], tm);
    if (text === "") return;
    const tall = Math.abs(size * Math.hypot(at[2], at[3])) || 1;
    const shown = RIGHT_TO_LEFT.test(text) ? [...text].reverse().join("") : text;
    pieces.push({ x: at[4], end: at[4] + wide * at[0], y: at[5], tall, text: shown });
  };
  for (let v = r.value(); v !== undefined; v = r.value()) {
    if (typeof v !== "object" || v === null || !("op" in v)) {
      stack.push(v);
      continue;
    }
    const op = v.op;
    const last = stack[stack.length - 1];
    const n1 = typeof last === "number" ? last : 0;
    const before = stack[stack.length - 2];
    const n2 = typeof before === "number" ? before : 0;
    if (op === "q") saved.push(ctm);
    else if (op === "Q") ctm = saved.pop() ?? PLAIN;
    else if (op === "cm") ctm = times(gridOf(stack) ?? PLAIN, ctm);
    else if (op === "BT") tm = tlm = PLAIN;
    else if (op === "Tm") tm = tlm = gridOf(stack) ?? PLAIN;
    else if (op === "Td") move(n2, n1);
    else if (op === "TD") {
      leading = -n1;
      move(n2, n1);
    } else if (op === "TL") leading = n1;
    else if (op === "T*") move(0, -leading);
    else if (op === "Tf") {
      font = fonts.get(nameOf(before));
      size = n1;
    } else if (op === "Tj") say(last);
    else if (op === "'" || op === '"') {
      move(0, -leading);
      say(last);
    } else if (op === "TJ" && Array.isArray(last)) {
      for (const x of last)
        if (typeof x === "number") tm = times([1, 0, 0, 1, (-x / 1000) * size, 0], tm);
        else say(x);
    } else if (op === "ID") {
      // A picture's raw bytes follow, up to EI.
      const end = steps.indexOf("EI", r.at);
      r.at = end < 0 ? steps.length : end + 2;
    }
    stack.length = 0;
  }
  return linesOf(pieces);
}

export function linesOf(pieces: Piece[]): string {
  const lines: Piece[][] = [];
  for (const p of pieces) {
    let home: Piece[] | undefined;
    for (let i = lines.length - 1; i >= Math.max(0, lines.length - 200); i--) {
      const l = lines[i] ?? [];
      const first = l[0];
      if (first === undefined || Math.abs(first.y - p.y) > Math.min(first.tall, p.tall) * 0.5)
        continue;
      const left = Math.min(...l.map((q) => q.x));
      const right = Math.max(...l.map((q) => q.end));
      if (p.x >= left - p.tall && p.x <= right + p.tall) {
        home = l;
        break;
      }
    }
    if (home === undefined) lines.push([p]);
    else home.push(p);
  }
  return lines
    .map((l) => {
      const sorted = [...l].sort((a, b) => a.x - b.x);
      let out = "";
      let end = -Infinity;
      for (const p of sorted) {
        const gap = p.x - end;
        if (out !== "" && gap > p.tall * 0.2 && !out.endsWith(" ") && !p.text.startsWith(" "))
          out += " ";
        out += p.text;
        end = Math.max(end, p.end);
      }
      return out;
    })
    .join("\n");
}

function pagesOf(pdf: Pdf): Map<string, PdfValue>[] {
  const pages: Map<string, PdfValue>[] = [];
  const seen = new Set<PdfValue>();
  const walk = (node: PdfValue | undefined, depth: number, inherited: PdfValue | undefined) => {
    const d = pdf.get(node);
    if (!isDict(d) || seen.has(d) || depth > 40 || pages.length > 2000) return;
    seen.add(d);
    const res = d.dict.get("Resources") ?? inherited;
    if (nameOf(pdf.get(d.dict.get("Type"))) === "Page" || d.dict.has("Contents")) {
      const page = new Map(d.dict);
      if (res !== undefined) page.set("Resources", res);
      pages.push(page);
      return;
    }
    const kids = pdf.get(d.dict.get("Kids"));
    if (Array.isArray(kids)) for (const k of kids) walk(k, depth + 1, res);
  };
  walk(pdf.dictOf({ ref: pdf.root }).get("Pages"), 0, undefined);
  if (pages.length > 0) return pages;
  // No page list found: every page object, in the file's order.
  for (const o of pdf.objects.values())
    if (isDict(o.value) && nameOf(o.value.dict.get("Type")) === "Page") pages.push(o.value.dict);
  return pages;
}

export async function pdfWords(b: Uint8Array): Promise<DocWords> {
  const pdf = await readPdf(b);
  if (pdf.locked) return { problem: "This PDF is locked with a password, so it can't be read." };
  const parts: string[] = [];
  let size = 0;
  for (const page of pagesOf(pdf)) {
    const fonts = await fontsOf(pdf, pdf.dictOf(page.get("Resources")));
    const c = pdf.get(page.get("Contents"));
    const refs = Array.isArray(c) ? c : [page.get("Contents")];
    let steps = "";
    for (const ref of refs) steps += `${latin.decode(await pdf.stream(ref))}\n`;
    const words = tidy(stepsWords(steps, fonts).replace(/[ \t]{2,}/g, " "));
    parts.push(words);
    size += words.length;
    if (size > MOST_KEPT) break;
  }
  const words = tidy(parts.join("\n\n"));
  if (words.replace(/\s/g, "").length < 20)
    return {
      problem: "This PDF has no words that can be copied out (it may be pictures of pages).",
    };
  return { kind: "PDF", words };
}

// ---- Rich text (LNP35) ----
// Groups in braces and control words; the words are what's left once the tables (fonts, colors,
// styles, pictures) are skipped. A letter by number is followed by a stand-in that's dropped.

const RTF_SKIP = new Set([
  "fonttbl",
  "colortbl",
  "stylesheet",
  "info",
  "pict",
  "object",
  "header",
  "headerl",
  "headerr",
  "headerf",
  "footer",
  "footerl",
  "footerr",
  "footerf",
  "listtable",
  "listoverridetable",
  "revtbl",
  "rsidtbl",
  "generator",
  "xmlnstbl",
  "themedata",
  "colorschememapping",
  "latentstyles",
  "datastore",
  "fldinst",
  "pgdsctbl",
  "nonshppict",
  "shpinst",
  "filetbl",
  "pnseclvl",
]);

const RTF_SAYS: Record<string, string> = {
  par: "\n",
  line: "\n",
  sect: "\n",
  page: "\n",
  row: "\n",
  tab: "\t",
  cell: "\t",
  emdash: String.fromCharCode(0x2014),
  endash: String.fromCharCode(0x2013),
  lquote: String.fromCharCode(0x2018),
  rquote: String.fromCharCode(0x2019),
  ldblquote: String.fromCharCode(0x201c),
  rdblquote: String.fromCharCode(0x201d),
  bullet: String.fromCharCode(0x2022),
  emspace: " ",
  enspace: " ",
};

export function rtfWords(rtf: string): string {
  let out = "";
  const outer: { skip: boolean; uc: number }[] = [];
  let skip = false;
  let uc = 1;
  let drop = 0;
  let fresh = false;
  const add = (s: string) => {
    if (drop > 0) drop--;
    else if (!skip) out += s;
  };
  let i = 0;
  while (i < rtf.length) {
    const ch = rtf[i] ?? "";
    if (ch === "{") {
      outer.push({ skip, uc });
      fresh = true;
      i++;
      continue;
    }
    if (ch === "}") {
      const was = outer.pop();
      if (was !== undefined) ({ skip, uc } = was);
      fresh = false;
      i++;
      continue;
    }
    if (ch === "\r" || ch === "\n") {
      i++;
      continue;
    }
    if (ch !== "\\") {
      fresh = false;
      add(ch);
      i++;
      continue;
    }
    const next = rtf[i + 1] ?? "";
    if (next === "'") {
      fresh = false;
      add(latin.decode(Uint8Array.of(parseInt(rtf.slice(i + 2, i + 4), 16) || 63)));
      i += 4;
      continue;
    }
    const m = /^([a-z]{1,32})(-?\d{1,10})? ?/i.exec(rtf.slice(i + 1, i + 50));
    if (m === null) {
      if (next === "*" && fresh) skip = true;
      else if (next === "~") add(" ");
      else if (next === "_") add("-");
      else if (next === "\\" || next === "{" || next === "}") add(next);
      else if (next === "\n" || next === "\r") add("\n");
      i += 2;
      continue;
    }
    i += 1 + m[0].length;
    const word = (m[1] ?? "").toLowerCase();
    const n = m[2] === undefined ? null : Number(m[2]);
    if (fresh && RTF_SKIP.has(word)) skip = true;
    fresh = false;
    if (word === "bin") i += Math.max(0, n ?? 0);
    else if (word === "uc") uc = Math.max(0, n ?? 1);
    else if (word === "u" && n !== null) {
      drop = 0;
      add(String.fromCharCode(n < 0 ? n + 65536 : n));
      drop = uc;
    } else {
      const says = RTF_SAYS[word];
      if (says !== undefined) {
        drop = 0;
        add(says);
      }
    }
  }
  return tidy(out);
}

// ---- Older Word files (LNP35) ----
// An older Office file is a container of fixed-size blocks holding named streams, each a chain
// of blocks; small streams sit in a mini stream of 64-byte blocks. A Word file's text is in its
// WordDocument stream, in pieces listed in its table stream.

const CHAIN_END = 0xfffffffa;

function joined(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

function tableOf(b: Uint8Array): Uint32Array {
  const out = new Uint32Array(Math.floor(b.length / 4));
  for (let k = 0; k < out.length; k++) out[k] = u32(b, k * 4);
  return out;
}

// The streams in an older Office file, by name. Null when it isn't one.
export function oldOfficeStreams(b: Uint8Array): Map<string, Uint8Array> | null {
  if (u32(b, 0) !== 0xe011cfd0 || u32(b, 4) !== 0xe11ab1a1) return null;
  const size = 2 ** u16(b, 0x1e);
  const mini = 2 ** u16(b, 0x20);
  if ((size !== 512 && size !== 4096) || mini !== 64) return null;
  const block = (n: number) => b.subarray((n + 1) * size, (n + 2) * size);
  const per = size / 4;
  const fatBlocks: number[] = [];
  for (let k = 0; k < 109; k++) {
    const s = u32(b, 0x4c + k * 4);
    if (s < CHAIN_END) fatBlocks.push(s);
  }
  let more = u32(b, 0x44);
  for (let guard = 0; more < CHAIN_END && guard < 50000; guard++) {
    const s = block(more);
    for (let k = 0; k < per - 1; k++) {
      const v = u32(s, k * 4);
      if (v < CHAIN_END) fatBlocks.push(v);
    }
    more = u32(s, (per - 1) * 4);
  }
  const fat = tableOf(joined(fatBlocks.map(block)));
  const chain = (start: number, table: Uint32Array): number[] => {
    const list: number[] = [];
    for (let s = start; s < CHAIN_END && s < table.length && list.length < table.length;) {
      list.push(s);
      s = table[s] ?? CHAIN_END;
    }
    return list;
  };
  const whole = (start: number) => joined(chain(start, fat).map(block));
  const dir = whole(u32(b, 0x30));
  const miniFat = tableOf(whole(u32(b, 0x3c)));
  const cutoff = u32(b, 0x38);
  let miniStream: Uint8Array = new Uint8Array(0);
  const out = new Map<string, Uint8Array>();
  for (let at = 0; at + 128 <= dir.length; at += 128) {
    const type = dir[at + 0x42];
    const nameBytes = Math.min(64, Math.max(0, u16(dir, at + 0x40) - 2));
    const name = new TextDecoder("utf-16le").decode(dir.subarray(at, at + nameBytes));
    const start = u32(dir, at + 0x74);
    const length = u32(dir, at + 0x78);
    if (type === 5) miniStream = whole(start).subarray(0, length);
    else if (type === 2 && length < cutoff) {
      const parts = chain(start, miniFat).map((s) =>
        miniStream.subarray(s * mini, s * mini + mini),
      );
      out.set(name, joined(parts).subarray(0, length));
    } else if (type === 2) out.set(name, whole(start).subarray(0, length));
  }
  return out;
}

// Word's marks in its text: paragraph and line ends, table cells (two in a row end the row),
// and fields, whose code part is left out and whose shown part is kept.
function wordMarks(s: string): string {
  let out = "";
  const fields: boolean[] = [];
  for (const ch of s) {
    const c = ch.charCodeAt(0);
    if (c === 0x13) fields.push(true);
    else if (c === 0x14) fields[fields.length - 1] = false;
    else if (c === 0x15) fields.pop();
    else if (fields.includes(true)) continue;
    else if (c === 13 || c === 11 || c === 12) out += "\n";
    else if (c === 7) out = out.endsWith("\t") ? `${out.slice(0, -1)}\n` : `${out}\t`;
    else if (c === 30) out += "-";
    else if (c >= 32 || c === 9) out += ch;
  }
  return out;
}

export function oldWordWords(streams: Map<string, Uint8Array>): DocWords {
  const main = streams.get("WordDocument");
  if (main === undefined)
    return {
      problem:
        "That's an older PowerPoint or Excel file, which the BCB can't read yet. " +
        "Please save it as a newer file (Save As) and send that.",
    };
  const flags = u16(main, 0x0a);
  if (u16(main, 0) !== 0xa5ec || (flags & 0x0100) !== 0)
    return { problem: "That Word file is locked or damaged, so the BCB can't read it." };
  const table = streams.get((flags & 0x0200) !== 0 ? "1Table" : "0Table") ?? new Uint8Array(0);
  const textLength = u32(main, 0x4c);
  const clxStart = u32(main, 0x1a2);
  const clxEnd = clxStart + u32(main, 0x1a6);
  let at = clxStart;
  while (at < clxEnd && table[at] === 1) at += 3 + u16(table, at + 1);
  if (table[at] !== 2) return { problem: "That Word file is damaged, so the BCB can't read it." };
  const list = at + 5;
  const count = Math.floor((u32(table, at + 1) - 4) / 12);
  const wide = new TextDecoder("utf-16le");
  let text = "";
  for (let k = 0; k < count && text.length < textLength && text.length < MOST_KEPT * 2; k++) {
    const letters = Math.min(u32(table, list + (k + 1) * 4) - u32(table, list + k * 4), MOST_KEPT);
    const fc = u32(table, list + (count + 1) * 4 + k * 8 + 2);
    if ((fc & 0x40000000) !== 0) {
      const from = (fc & 0x3fffffff) / 2;
      text += latin.decode(main.subarray(from, from + letters));
    } else text += wide.decode(main.subarray(fc, fc + letters * 2));
  }
  return { kind: "Word (older)", words: tidy(wordMarks(text.slice(0, textLength))) };
}

// ---- Slides (LNP35) ----

// PowerPoint: each slide's words in the order the deck shows them, headed Slide 1, Slide 2.
export async function powerPointWords(
  zip: Map<string, () => Promise<Uint8Array>>,
): Promise<string> {
  const read = async (name: string) => {
    const get = zip.get(name);
    return get === undefined ? "" : new TextDecoder().decode(await get());
  };
  const links = new Map<string, string>();
  for (const m of (await read("ppt/_rels/presentation.xml.rels")).matchAll(
    /<Relationship\b[^>]*>/g,
  )) {
    const id = /\bId="([^"]+)"/.exec(m[0])?.[1];
    const target = /\bTarget="([^"]+)"/.exec(m[0])?.[1];
    if (id !== undefined && target !== undefined)
      links.set(id, `ppt/${target.replace(/^\/?ppt\//, "")}`);
  }
  const shown = [
    ...(await read("ppt/presentation.xml")).matchAll(/<p:sldId\b[^>]*\br:id="([^"]+)"/g),
  ]
    .map((m) => links.get(m[1] ?? "") ?? "")
    .filter((n) => zip.has(n));
  const numbered = (n: string) => Number(/(\d+)\.xml$/.exec(n)?.[1] ?? "0");
  const slides =
    shown.length > 0
      ? shown
      : [...zip.keys()]
          .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
          .sort((a, b) => numbered(a) - numbered(b));
  const out: string[] = [];
  for (const [k, name] of slides.entries()) {
    let words = "";
    const parts = /<a:t(?:\s[^>]*)?>([^<]*)<\/a:t>|<a:br\b[^>]*\/>|<\/a:p>/g;
    for (const m of (await read(name)).matchAll(parts))
      words += m[1] !== undefined ? entities(m[1]) : "\n";
    out.push(`Slide ${k + 1}\n${tidy(words)}`);
  }
  return out.join("\n\n");
}

// LibreOffice Impress: each page's words, headed the same way.
export function impressWords(xml: string): string {
  const pages = [...xml.matchAll(/<draw:page[\s>][\s\S]*?<\/draw:page>/g)].map((m) =>
    m[0].replace(/<presentation:notes[\s>][\s\S]*?<\/presentation:notes>/g, ""),
  );
  return pages.map((p, k) => `Slide ${k + 1}\n${writerWords(p)}`).join("\n\n");
}

// ---- Any file ----

function ending(name: string): string {
  const m = /\.([a-z0-9]{1,5})$/i.exec(name);
  return (m?.[1] ?? "").toLowerCase();
}

const BYTE_ORDER = new RegExp(`^${String.fromCharCode(65279)}`);

function asText(b: Uint8Array): string | null {
  if (b.includes(0)) return null;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(b).replace(BYTE_ORDER, "");
  } catch {
    const s = latin.decode(b);
    const odd = s.replace(/[\x20-\x7e\t\r\n\xa0-\xff]/g, "").length;
    return odd > s.length / 50 ? null : s;
  }
}

// A zip of other files (LNP40): each file inside read as if it came alone, one after another.
// Tony: "The fastest is zips for inputs and outputs". Zips inside it aren't opened.
export const ZIP_MOST_FILES = 50;
const SKIPPED_NAME = /(^|\/)(__MACOSX\/|\.DS_Store$)/;

async function zipWords(zip: Map<string, () => Promise<Uint8Array>>): Promise<DocWords> {
  const parts: string[] = [];
  const notRead: string[] = [];
  let budget = MOST_UNZIPPED;
  for (const [name, get] of zip) {
    if (name.endsWith("/") || SKIPPED_NAME.test(name)) continue;
    if (parts.length + notRead.length >= ZIP_MOST_FILES || budget <= 0) {
      notRead.push(name);
      continue;
    }
    let bytes: Uint8Array;
    try {
      bytes = await get();
    } catch {
      notRead.push(name);
      continue;
    }
    budget -= bytes.length;
    const one = /\.zip$/i.test(name) ? null : await docWords(name, bytes, true);
    if (one !== null && "words" in one)
      parts.push(`File in the zip: ${name} (${one.kind})\n${one.words}`);
    else notRead.push(name);
  }
  if (parts.length === 0)
    return {
      problem:
        "Nothing in that zip could be read (text, Word, LibreOffice, PowerPoint and PDF work).",
    };
  const left = notRead.length === 0 ? "" : `\n\nIn the zip but not read: ${notRead.join(", ")}`;
  return { kind: `Zip (${parts.length} files)`, words: parts.join("\n\n") + left };
}

export async function docWords(name: string, b: Uint8Array, inZip = false): Promise<DocWords> {
  const end = ending(name);
  let out: DocWords;
  if (latin.decode(b.subarray(0, 1024)).includes("%PDF-")) out = await pdfWords(b);
  else if (b[0] === 0x50 && b[1] === 0x4b) {
    const zip = zipEntries(b);
    const word = zip?.get("word/document.xml");
    const writer = zip?.get("content.xml");
    if (word !== undefined)
      out = { kind: "Word", words: wordWords(new TextDecoder().decode(await word())) };
    else if (zip?.has("ppt/presentation.xml") === true)
      out = { kind: "PowerPoint", words: await powerPointWords(zip) };
    else if (writer !== undefined) {
      const xml = new TextDecoder().decode(await writer());
      out = xml.includes("<office:presentation")
        ? { kind: "LibreOffice slides", words: impressWords(xml) }
        : { kind: "LibreOffice", words: writerWords(xml) };
    } else if (zip !== null && !inZip) out = await zipWords(zip);
    else
      out = {
        problem:
          "That's a zip file the BCB can't read yet (Word, LibreOffice, PowerPoint and PDF work).",
      };
  } else {
    const office = oldOfficeStreams(b);
    const s = office === null ? asText(b) : "";
    if (s === null)
      return {
        problem: `The BCB can't read ${end === "" ? "this kind of" : `.${end}`} files yet.`,
      };
    const page = end === "html" || end === "htm" || /^\s*<(!doctype html|html)/i.test(s);
    if (office !== null) out = oldWordWords(office);
    else if (/^\s*\{\\rtf/.test(s)) out = { kind: "Rich text", words: rtfWords(s) };
    else out = page ? { kind: "Web page", words: pageWords(s) } : { kind: "Text", words: tidy(s) };
  }
  if ("words" in out) {
    if (out.words.trim() === "") return { problem: "That file has no words in it." };
    return { kind: out.kind, words: out.words.slice(0, MOST_KEPT) };
  }
  return out;
}
