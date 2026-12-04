// File-scope check (rule 17). A card may change only the files on its list,
// about 400 changed lines at most, and protected files only on a core card.
// Use: node tools/check-scope.ts --base COMMIT --allowed LISTFILE [--max-lines N] [--core]
import { readFileSync } from "node:fs";
import { arg, flag, changesSince, matches, report, type Problem } from "./lib.ts";

export const PROTECTED = [
  "package.json",
  "pnpm-lock.yaml",
  "tsconfig.json",
  "tsconfig.tools.json",
  ".prettierrc.json",
  ".prettierignore",
  ".gitignore",
  ".npmrc",
  "rooms.json",
  "src/app.ts",
  "src/main.ts",
  "src/rooms.ts",
  "src/core/**",
  "tools/**",
  "journeys/**",
  ".github/**",
  ".vscode/**",
  ".editorconfig",
  "Dockerfile",
];

// Never counted toward the line limit: the lock file is written by the package tool.
const NOT_COUNTED = ["pnpm-lock.yaml"];

export function checkScope(
  base: string,
  allowed: string[],
  maxLines: number,
  core: boolean,
): Problem[] {
  const problems: Problem[] = [];
  const changes = changesSince(base);
  let total = 0;
  for (const c of changes) {
    if (!allowed.some((p) => matches(p, c.file))) {
      problems.push({ file: c.file, line: 0, why: `${c.status}, but not on the card's file list` });
    }
    if (!core && PROTECTED.some((p) => matches(p, c.file))) {
      problems.push({
        file: c.file,
        line: 0,
        why: "protected file: only a core card may change it",
      });
    }
    if (!NOT_COUNTED.includes(c.file)) total += c.lines;
  }
  if (total > maxLines) {
    problems.push({ file: "(all)", line: 0, why: `${total} changed lines, limit is ${maxLines}` });
  }
  return problems;
}

function main(): void {
  const base = arg("--base");
  const list = arg("--allowed");
  if (base === undefined || list === undefined) {
    console.log(
      "Use: node tools/check-scope.ts --base COMMIT --allowed LISTFILE [--max-lines N] [--core]",
    );
    process.exit(2);
  }
  const allowed = readFileSync(list, "utf8")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "" && !l.startsWith("#"));
  const max = Number(arg("--max-lines") ?? "400");
  process.exit(report("File scope", checkScope(base, allowed, max, flag("--core"))));
}

if (import.meta.main) main();
