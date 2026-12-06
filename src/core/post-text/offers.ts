// Post text: the words of a post, kept as a small, fixed part of web page markup.
// The full rules for other builders are in docs/post-text.md.
// Everything that saves post text passes it through toPostHtml first, so what is stored is
// always clean: only the tags, attributes and styles listed here survive, every other tag is
// dropped (its words kept), and scripts, styles and frames are dropped with their contents.
// Tokens sit in the text as [[token:ID]]; a token not yet made is [[note]], [[question]] or
// [[debate]]. No pages or routes live here.

// The tags kept, and the attributes each may keep (style is checked separately).
const TAGS: Record<string, readonly string[]> = {
  p: ["style"],
  div: ["style"],
  br: [],
  b: [],
  strong: [],
  i: [],
  em: [],
  u: [],
  s: [],
  strike: [],
  del: [],
  sub: [],
  sup: [],
  span: ["style"],
  a: ["href"],
  ul: ["style"],
  ol: ["style"],
  li: ["style"],
  blockquote: ["style"],
  pre: [],
  code: [],
  h1: ["style"],
  h2: ["style"],
  h3: ["style"],
  h4: ["style"],
  h5: ["style"],
  h6: ["style"],
  hr: [],
  img: ["src", "alt", "style"],
};
const EMPTY = new Set(["br", "hr", "img"]);
// Dropped together with everything inside them.
const DROP_ALL = new Set([
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "template",
  "svg",
  "math",
  "noscript",
]);
// Tags that end a paragraph when the text is read as plain words.
const BLOCKS = new Set([
  "p",
  "div",
  "li",
  "ul",
  "ol",
  "blockquote",
  "pre",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
]);
const TOKEN_ID = /^[0-9a-z]{26}$/;
const TOKEN_KINDS = new Set(["note", "question", "debate"]);

// The style rules kept, each with the values it may have.
const STYLES: Record<string, RegExp> = {
  "font-size": /^\d{1,2}(\.\d+)?(px|pt)$/,
  "text-align": /^(left|right|center|justify)$/,
  "margin-left": /^\d{1,3}px$/,
  width: /^(\d{1,4}px|\d{1,3}(\.\d+)?%)$/,
};

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00a0",
};

// Turns &amp; and the like back into the letters they stand for.
export function decode(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : "";
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

// Makes letters safe to put between tags or inside an attribute's quotes.
export function escape(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const TAG =
  /<!--[\s\S]*?(-->|$)|<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*\/?>/g;
const ATTR = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

function attrsOf(raw: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of raw.matchAll(ATTR)) {
    const name = (m[1] ?? "").toLowerCase();
    if (!out.has(name)) out.set(name, decode(m[2] ?? m[3] ?? m[4] ?? ""));
  }
  return out;
}

function cleanStyle(style: string): string {
  const kept: string[] = [];
  for (const rule of style.split(";")) {
    const at = rule.indexOf(":");
    if (at < 0) continue;
    const name = rule.slice(0, at).trim().toLowerCase();
    const value = rule
      .slice(at + 1)
      .trim()
      .toLowerCase();
    const shape = STYLES[name];
    if (shape !== undefined && shape.test(value)) kept.push(`${name}: ${value}`);
  }
  return kept.join("; ");
}

// Web addresses a link may go to: the web, email, or a page on this site.
function safeHref(href: string): string | null {
  const h = href.trim();
  if (/[\u0000-\u001f]/.test(h)) return null;
  return /^(https?:\/\/|mailto:|\/(?!\/)|#)/i.test(h) ? h : null;
}

// Where a picture may come from: the web, this site, or a picture written into the text itself.
function safeSrc(src: string): string | null {
  const s = src.trim();
  if (/^https?:\/\/[^\s"'<>]+$/i.test(s) || /^\/(?!\/)[^\s"'<>]*$/.test(s)) return s;
  if (/^data:image\/(png|jpeg|gif|webp);base64,[a-z0-9+/=\s]+$/i.test(s))
    return s.replace(/\s/g, "");
  return null;
}

// Cleans markup down to the kept tags. The result always has every tag it opens closed.
export function cleanHtml(html: string): string {
  let out = "";
  const open: string[] = [];
  let dropping: string | null = null;
  let tokenSpan = 0;
  let last = 0;
  const text = (s: string) => {
    if (dropping === null && tokenSpan === 0) out += escape(decode(s));
  };
  for (const m of html.matchAll(TAG)) {
    text(html.slice(last, m.index));
    last = (m.index ?? 0) + m[0].length;
    if (m[0].startsWith("<!--")) continue;
    const closing = m[2] === "/";
    const name = (m[3] ?? "").toLowerCase();
    if (dropping !== null) {
      if (closing && name === dropping) dropping = null;
      continue;
    }
    if (DROP_ALL.has(name)) {
      if (!closing && !m[0].endsWith("/>")) dropping = name;
      continue;
    }
    if (tokenSpan > 0) {
      if (name === "span") tokenSpan += closing ? -1 : 1;
      continue;
    }
    const attrs = closing ? new Map<string, string>() : attrsOf(m[4] ?? "");
    // A token as the editor shows it becomes its mark in the text again.
    if (!closing && name === "span" && (attrs.has("data-token") || attrs.has("data-new"))) {
      const id = attrs.get("data-token") ?? "";
      const kind = attrs.get("data-new") ?? "";
      if (TOKEN_ID.test(id)) out += `[[token:${id}]]`;
      else if (TOKEN_KINDS.has(kind)) out += `[[${kind}]]`;
      tokenSpan = 1;
      continue;
    }
    const allowed = TAGS[name];
    if (allowed === undefined) continue;
    if (closing) {
      const at = open.lastIndexOf(name);
      if (at < 0) continue;
      while (open.length > at) out += `</${open.pop()}>`;
      continue;
    }
    let kept = "";
    for (const a of allowed) {
      const v = attrs.get(a);
      if (v === undefined) continue;
      const value =
        a === "style"
          ? cleanStyle(v)
          : a === "href"
            ? safeHref(v)
            : a === "src"
              ? safeSrc(v)
              : v.slice(0, 300);
      if (value !== null && value !== "") kept += ` ${a}="${escape(value)}"`;
    }
    if (name === "img" && !kept.includes(" src=")) continue;
    if (name === "a") kept += ' rel="nofollow noopener"';
    out += `<${name}${kept}>`;
    if (!EMPTY.has(name)) open.push(name);
  }
  text(html.slice(last));
  while (open.length > 0) out += `</${open.pop()}>`;
  return out.trim();
}

// Plain words made into post text: blank lines split paragraphs, single line breaks stay.
export function fromPlainText(text: string): string {
  const parts = text
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p !== "");
  return parts.map((p) => `<p>${escape(p).replace(/\n/g, "<br>")}</p>`).join("");
}

// What every save goes through: text with no tags at all is taken as plain words.
export function toPostHtml(input: string): string {
  return /<[a-z!/]/i.test(input) ? cleanHtml(input) : fromPlainText(input);
}

// The words of post text without any tags, paragraphs split by blank lines. For search,
// short previews, comparing versions and anything else that wants plain words.
export function textOf(html: string): string {
  let s = html.replace(/<br\s*\/?>/gi, "\n").replace(/<li[^>]*>/gi, "\u2022 ");
  s = s.replace(/<\/?([a-z0-9]+)[^>]*>/gi, (_m, name: string) =>
    BLOCKS.has(name.toLowerCase()) ? "\n\n" : "",
  );
  s = decode(s);
  return s
    .split("\n")
    .map((l) => l.replace(/[ \t\u00a0]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Clean post text split into its top-level pieces (paragraphs, lists and so on), so a long
// post can show the first few and fold the rest.
export function topPieces(html: string): string[] {
  const pieces: string[] = [];
  let depth = 0;
  let start = 0;
  for (const m of html.matchAll(/<(\/?)([a-z0-9]+)[^>]*>/gi)) {
    const name = (m[2] ?? "").toLowerCase();
    if (EMPTY.has(name)) continue;
    const at = m.index ?? 0;
    if (m[1] === "/") {
      depth -= 1;
      if (depth === 0 && BLOCKS.has(name)) {
        pieces.push(html.slice(start, at + m[0].length));
        start = at + m[0].length;
      }
    } else {
      if (depth === 0 && BLOCKS.has(name) && at > start) {
        pieces.push(html.slice(start, at));
        start = at;
      }
      depth += 1;
    }
  }
  if (start < html.length) pieces.push(html.slice(start));
  return pieces.filter((p) => p.trim() !== "");
}

// Changes only the words of clean post text, never its tags. The change gets the words still
// escaped, and whether they sit inside a link.
export function mapWords(html: string, change: (words: string, inLink: boolean) => string): string {
  let out = "";
  let inLink = 0;
  let last = 0;
  for (const m of html.matchAll(/<(\/?)([a-z0-9]+)[^>]*>/gi)) {
    out += change(html.slice(last, m.index), inLink > 0);
    out += m[0];
    if ((m[2] ?? "").toLowerCase() === "a") inLink += m[1] === "/" ? -1 : 1;
    last = (m.index ?? 0) + m[0].length;
  }
  return out + change(html.slice(last), inLink > 0);
}
