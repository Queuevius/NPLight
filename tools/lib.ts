// Shared helpers for the checking programs. Plain Node, no outside packages.
import { execFileSync } from "node:child_process";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

export const ROOT = process.cwd();

export type Problem = { file: string; line: number; why: string };

export function git(args: string[]): string {
  return execFileSync("git", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}

export function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  if (i === -1) return undefined;
  const v = process.argv[i + 1];
  if (v === undefined || v.startsWith("--")) throw new Error(`${name} needs a value`);
  return v;
}

export function flag(name: string): boolean {
  return process.argv.includes(name);
}

// Every file git knows about plus new files not yet added, minus ignored ones.
export function projectFiles(): string[] {
  const out = git(["ls-files", "--cached", "--others", "--exclude-standard", "-z"]);
  return out
    .split("\0")
    .filter((f) => f !== "" && existsSync(join(ROOT, f)) && statSync(join(ROOT, f)).isFile())
    .map((f) => f.split(sep).join("/"))
    .sort();
}

// Files changed since the base commit, including new and deleted files.
export type Change = { file: string; status: "added" | "changed" | "deleted"; lines: number };

export function changesSince(base: string): Change[] {
  const result = new Map<string, Change>();
  const numstat = git(["diff", "--numstat", "--no-renames", base, "--"]);
  for (const row of numstat.split("\n")) {
    if (row.trim() === "") continue;
    const [a, d, file] = row.split("\t");
    if (file === undefined) continue;
    const lines = a === "-" || d === undefined ? 0 : Number(a) + Number(d);
    result.set(file, { file, status: "changed", lines });
  }
  const names = git(["diff", "--name-status", "--no-renames", base, "--"]);
  for (const row of names.split("\n")) {
    const [s, file] = row.split("\t");
    if (s === undefined || file === undefined) continue;
    const c = result.get(file) ?? { file, status: "changed", lines: 0 };
    if (s.startsWith("A")) c.status = "added";
    if (s.startsWith("D")) c.status = "deleted";
    result.set(file, c);
  }
  const untracked = git(["ls-files", "--others", "--exclude-standard", "-z"]);
  for (const file of untracked.split("\0")) {
    if (file === "" || result.has(file)) continue;
    const text = readFileSync(join(ROOT, file), "utf8");
    result.set(file, { file, status: "added", lines: text.split("\n").length });
  }
  return [...result.values()].sort((x, y) => x.file.localeCompare(y.file));
}

export function rel(p: string): string {
  return relative(ROOT, p).split(sep).join("/");
}

export function readText(file: string): string {
  return readFileSync(join(ROOT, file), "utf8");
}

export type RoomList = {
  core: { key: string }[];
  shared: { key: string; folder: string }[];
  rooms: { number: number; key: string }[];
};

export function roomList(): RoomList {
  return JSON.parse(readText("rooms.json")) as RoomList;
}

// Matches a file path against a pattern: an exact path, or a folder ending in /**.
export function matches(pattern: string, file: string): boolean {
  if (pattern.endsWith("/**")) return file.startsWith(pattern.slice(0, -2));
  return pattern === file;
}

// Splits TypeScript text into comments and code. In the code copy, the insides of
// strings, templates and regular expressions are blanked so word checks see only code.
export type Scanned = {
  code: string;
  comments: { line: number; text: string; block: boolean }[];
};

export function scan(text: string): Scanned {
  const out: string[] = [];
  const comments: Scanned["comments"] = [];
  let i = 0;
  let line = 1;
  let lastCode = "";
  const n = text.length;
  const put = (ch: string, keep: boolean): void => {
    out.push(ch === "\n" ? "\n" : keep ? ch : " ");
    if (ch === "\n") line += 1;
  };
  while (i < n) {
    const ch = text[i] ?? "";
    const next = text[i + 1] ?? "";
    if (ch === "/" && next === "/") {
      let j = i;
      while (j < n && text[j] !== "\n") j += 1;
      comments.push({ line, text: text.slice(i + 2, j).trim(), block: false });
      for (let k = i; k < j; k += 1) put(text[k] ?? "", false);
      i = j;
      continue;
    }
    if (ch === "/" && next === "*") {
      const start = line;
      let j = text.indexOf("*/", i + 2);
      j = j === -1 ? n : j + 2;
      comments.push({ line: start, text: text.slice(i, j), block: true });
      for (let k = i; k < j; k += 1) put(text[k] ?? "", false);
      i = j;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      put(ch, true);
      let j = i + 1;
      while (j < n && text[j] !== ch) {
        if (text[j] === "\\") {
          put(text[j] ?? "", false);
          j += 1;
        }
        if (ch !== "`" && text[j] === "\n") break;
        put(text[j] ?? "", false);
        j += 1;
      }
      if (j < n) put(text[j] ?? "", true);
      i = j + 1;
      lastCode = ch;
      continue;
    }
    if (ch === "/" && (lastCode === "" || "(,=:[!&|?{};+-*%<>~^".includes(lastCode))) {
      put(ch, true);
      let j = i + 1;
      let inClass = false;
      while (j < n && text[j] !== "\n") {
        const c = text[j];
        if (c === "\\") {
          put(c, false);
          j += 1;
        } else if (c === "[") inClass = true;
        else if (c === "]") inClass = false;
        else if (c === "/" && !inClass) break;
        put(text[j] ?? "", false);
        j += 1;
      }
      if (j < n && text[j] === "/") put("/", true);
      i = j + 1;
      lastCode = "/";
      continue;
    }
    put(ch, true);
    if (!/\s/.test(ch)) lastCode = ch;
    i += 1;
  }
  return { code: out.join(""), comments };
}

export function report(name: string, problems: Problem[]): number {
  if (problems.length === 0) {
    console.log(`${name}: passed`);
    return 0;
  }
  console.log(`${name}: FAILED, ${problems.length} problem(s)`);
  for (const p of problems.slice(0, 50)) console.log(`  ${p.file}:${p.line} ${p.why}`);
  if (problems.length > 50) console.log(`  ...and ${problems.length - 50} more`);
  return 1;
}
