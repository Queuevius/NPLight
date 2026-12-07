// Basic file rules. Refuses when unsure: a human or a later card can loosen a rule,
// but a hidden trick that slips through stays hidden.
// Use: node tools/check-basics.ts
import { readFileSync } from "node:fs";
import { projectFiles, report, scan, type Problem } from "./lib.ts";

const ALLOWED_TYPES = [".ts", ".tsx", ".css", ".sql", ".md"];
const ALLOWED_EXACT = [
  "package.json",
  "pnpm-lock.yaml",
  "tsconfig.json",
  "tsconfig.tools.json",
  "tsconfig.browser.json",
  ".prettierrc.json",
  ".prettierignore",
  ".gitignore",
  ".npmrc",
  "rooms.json",
  "Dockerfile",
];
const MAX_LINE = 160;
const CODE = [".ts", ".tsx"];

// Characters that can make code look different from what it does: control
// characters, zero-width marks and right-to-left overrides. Built from numbers so
// this file itself holds no run of escapes.
const HIDDEN_RANGES: [number, number][] = [
  [0, 8],
  [11, 12],
  [14, 31],
  [127, 127],
  [0x200b, 0x200f],
  [0x202a, 0x202e],
  [0x2060, 0x2069],
  [0xfeff, 0xfeff],
];
function hasHidden(line: string): boolean {
  for (const ch of line) {
    const c = ch.codePointAt(0) ?? 0;
    if (HIDDEN_RANGES.some(([a, b]) => c >= a && c <= b)) return true;
  }
  return false;
}
// Long runs that look like packed or scrambled data.
const SCRAMBLED = /[A-Za-z0-9+/=_-]{48,}/;
const ESCAPE_RUN = /(\\x[0-9a-fA-F]{2}|\\u[0-9a-fA-F]{4}|\\u\{[0-9a-fA-F]+\}){3,}/;
// Outside web addresses belong only in the adapters (rule 14 and the inspection rules).
// Vocabulary names (W0-07): the fediverse names its terms with addresses nothing ever calls.
// Only these name prefixes are allowed outside the adapters: needpedia.org/ns#,
// www.w3.org/ns/activitystreams, the drawing name www.w3.org/2000/svg and w3id.org/security/.
const ADDRESS =
  /\bhttps?:\/\/(?!localhost[:/]|127\.0\.0\.1[:/]|needpedia\.org\/ns#|www\.w3\.org\/ns\/activitystreams|www\.w3\.org\/2000\/svg\b|w3id\.org\/security\/)/;

// Font files (rule 18): only in the theme's fonts folder, only real web fonts, each small.
const FONT_DIR = "src/theme/fonts/";
const FONT_MAX = 64 * 1024;
export function fontProblem(file: string, raw: Uint8Array): string | undefined {
  const name = file.startsWith(FONT_DIR) ? file.slice(FONT_DIR.length) : "";
  if (!/^[a-z0-9-]+\.woff2$/.test(name)) return "font file outside src/theme/fonts or badly named";
  if (raw.length > FONT_MAX) return "font file larger than 64 KB";
  const head = String.fromCharCode(...raw.subarray(0, 4));
  if (head !== "wOF2") return "not a real web font file";
  return undefined;
}

function extension(file: string): string {
  const name = file.split("/").pop() ?? file;
  const dot = name.lastIndexOf(".");
  return dot <= 0 ? "" : name.slice(dot);
}

// A comment must be plain words: letters, numbers, ordinary punctuation, and no
// word that looks jumbled (four or more letters with no vowel, or letters mixed with numbers).
function commentProblem(text: string): string | undefined {
  if (text.length > 100) return "comment longer than 100 characters";
  if (!/^[A-Za-z0-9 .,:;'"()?!/%$#&*+=<>\[\]{}_@`~|^-]*$/.test(text)) {
    return "comment has unusual characters";
  }
  for (const word of text.split(/[^A-Za-z0-9]+/)) {
    if (/^[A-Za-z]{4,}$/.test(word) && !/[aeiouyAEIOUY]/.test(word)) {
      return `comment word looks jumbled: ${word}`;
    }
    if (/[A-Za-z]/.test(word) && /[0-9]/.test(word) && word.length > 6) {
      return `comment word mixes letters and numbers: ${word}`;
    }
  }
  return undefined;
}

export function checkFile(file: string, text: string): Problem[] {
  const problems: Problem[] = [];
  const ext = extension(file);
  const isLock = file === "pnpm-lock.yaml";
  if (!ALLOWED_EXACT.includes(file) && !ALLOWED_TYPES.includes(ext)) {
    problems.push({ file, line: 0, why: "file type not allowed" });
    return problems;
  }
  const lines = text.split("\n");
  const inLocales = file.includes("/locales/");
  const isTestOrTool =
    file.endsWith(".test.ts") || file.startsWith("tools/") || file.startsWith("journeys/");
  lines.forEach((line, i) => {
    const n = i + 1;
    if (hasHidden(line)) problems.push({ file, line: n, why: "hidden or control character" });
    if (isLock) return;
    if (line.length > MAX_LINE)
      problems.push({ file, line: n, why: `line longer than ${MAX_LINE}` });
    if (CODE.includes(ext) || ext === ".sql" || ext === ".css") {
      if (!inLocales && /[^\x00-\x7f]/.test(line)) {
        problems.push({ file, line: n, why: "non-English letters outside a locales folder" });
      }
      if (SCRAMBLED.test(line))
        problems.push({ file, line: n, why: "long scrambled-looking text" });
      if (ESCAPE_RUN.test(line)) problems.push({ file, line: n, why: "run of escaped characters" });
      if (
        file.startsWith("src/") &&
        !file.startsWith("src/theme/") &&
        /\bstyle\s*=|<style\b/.test(line)
      ) {
        problems.push({ file, line: n, why: "styling belongs in the theme file only (rule 18)" });
      }
      if (!file.startsWith("src/core/adapters/") && !isTestOrTool && ADDRESS.test(line)) {
        problems.push({ file, line: n, why: "outside web address outside the adapters" });
      }
    }
  });
  if (CODE.includes(ext) && !isLock) {
    for (const c of scan(text).comments) {
      if (c.block) {
        problems.push({ file, line: c.line, why: "block comments are not allowed, use // lines" });
        continue;
      }
      const why = commentProblem(c.text);
      if (why !== undefined) problems.push({ file, line: c.line, why });
    }
  }
  return problems;
}

function main(): void {
  const problems: Problem[] = [];
  for (const file of projectFiles()) {
    const raw = readFileSync(file);
    if (file.endsWith(".woff2")) {
      const why = fontProblem(file, raw);
      if (why !== undefined) problems.push({ file, line: 0, why });
      continue;
    }
    if (raw.includes(0)) {
      problems.push({ file, line: 0, why: "binary file" });
      continue;
    }
    const text = raw.toString("utf8");
    if (Buffer.from(text, "utf8").compare(raw) !== 0) {
      problems.push({ file, line: 0, why: "not plain UTF-8 text" });
      continue;
    }
    problems.push(...checkFile(file, text));
  }
  process.exit(report("Basic file rules", problems));
}

if (import.meta.main) main();
