// Room boundary check (rules 9 and 14).
// A room may use its own files, other areas only through their offers.ts file,
// and no network, files, settings or run-text-as-code features. Its database
// tables all start with its own name. Core pieces never reach into rooms.
// Use: node tools/check-rooms.ts
import { dirname, normalize } from "node:path";
import { projectFiles, readText, report, roomList, scan, type Problem } from "./lib.ts";

// Packages a room may use: the page and route tools only.
const ROOM_PACKAGES = ["hono", "hono/jsx", "hono/html", "hono/http-exception"];
const TEST_PACKAGES = ["node:test", "node:assert", "node:assert/strict"];

// Words a room's code may not contain (strings and comments are ignored).
const FORBIDDEN = [
  "fetch",
  "process",
  "eval",
  "Function",
  "globalThis",
  "window",
  "require",
  "module",
  "Reflect",
  "Proxy",
  "WebAssembly",
  "XMLHttpRequest",
  "WebSocket",
  "Deno",
  "Bun",
  "__proto__",
  "prototype",
  "constructor",
  "setTimeout",
  "setInterval",
  "queueMicrotask",
  "importScripts",
  "unsafe",
];

export type Area = { kind: "room" | "core" | "shared" | "app" | "other"; key: string; dir: string };

export function areaOf(file: string): Area {
  const parts = file.split("/");
  if (parts[0] === "src" && parts[1] === "rooms" && parts[2] !== undefined) {
    return { kind: "room", key: parts[2], dir: `src/rooms/${parts[2]}/` };
  }
  if (parts[0] === "src" && parts[1] === "core" && parts[2] !== undefined) {
    return { kind: "core", key: parts[2], dir: `src/core/${parts[2]}/` };
  }
  if (parts[0] === "src" && parts[1] === "theme")
    return { kind: "shared", key: "theme", dir: "src/theme/" };
  if (parts[0] === "src") return { kind: "app", key: "app", dir: "src/" };
  return { kind: "other", key: "", dir: "" };
}

function importsOf(text: string): { line: number; spec: string }[] {
  const found: { line: number; spec: string }[] = [];
  const lines = text.split("\n");
  lines.forEach((l, i) => {
    for (const m of l.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)["'`]([^"'`]+)["'`]/g)) {
      found.push({ line: i + 1, spec: m[1] ?? "" });
    }
  });
  return found;
}

function resolve(from: string, spec: string): string {
  const joined = normalize(`${dirname(from)}/${spec}`)
    .split("\\")
    .join("/");
  return joined.replace(/\.js$/, ".ts");
}

function isOffers(target: string): boolean {
  return /\/offers\.tsx?$/.test(target) || /\/offers$/.test(target);
}

const SQL_TABLE =
  /\b(?:from|join|into|update|table|references)\s+(?:if\s+(?:not\s+)?exists\s+)?"?([a-z_][a-z0-9_]*)"?/gi;

export function tablesIn(text: string): { line: number; table: string }[] {
  const found: { line: number; table: string }[] = [];
  const re = /\bsql\s*`([^`]*)`/g;
  for (const m of text.matchAll(re)) {
    const body = m[1] ?? "";
    const startLine = text.slice(0, m.index ?? 0).split("\n").length;
    for (const t of body.matchAll(SQL_TABLE)) {
      const line = startLine + body.slice(0, t.index ?? 0).split("\n").length - 1;
      found.push({ line, table: (t[1] ?? "").toLowerCase() });
    }
  }
  return found;
}

export function checkRoomsFile(file: string, text: string, roomKeys: string[]): Problem[] {
  const problems: Problem[] = [];
  const area = areaOf(file);
  const isTest = file.endsWith(".test.ts") || file.endsWith(".test.tsx");
  if (area.kind === "room" && !roomKeys.includes(area.key)) {
    problems.push({ file, line: 0, why: `room "${area.key}" is not in rooms.json` });
  }
  for (const { line, spec } of importsOf(text)) {
    const relative = spec.startsWith(".");
    const target = relative ? resolve(file, spec) : spec;
    const targetArea = relative ? areaOf(target) : undefined;
    if (area.kind === "room" || area.kind === "shared") {
      if (!relative) {
        const ok = ROOM_PACKAGES.includes(spec) || (isTest && TEST_PACKAGES.includes(spec));
        if (!ok) problems.push({ file, line, why: `a room may not use the package "${spec}"` });
        continue;
      }
      if (targetArea === undefined) continue;
      const own = target.startsWith(area.dir);
      if (!own && !isOffers(target)) {
        problems.push({ file, line, why: `reaches into ${target}; use that area's offers.ts` });
      }
      if (!own && targetArea.kind === "app") {
        problems.push({ file, line, why: "a room may not use the app's own files" });
      }
    }
    if (area.kind === "core" && targetArea?.kind === "room") {
      problems.push({ file, line, why: "core may not depend on a room" });
    }
  }
  if (area.kind === "room" || area.kind === "shared") {
    const code = scan(text).code.split("\n");
    code.forEach((l, i) => {
      for (const word of FORBIDDEN) {
        if (
          new RegExp(`(?<![A-Za-z0-9_$])${word.replace(/\$/g, "\\$")}(?![A-Za-z0-9_$])`).test(l)
        ) {
          problems.push({ file, line: i + 1, why: `"${word}" is not allowed in a room` });
        }
      }
      if (/\[\s*["'`]/.test(l) && /\]\s*\(/.test(l)) {
        problems.push({ file, line: i + 1, why: "calling a member picked by a text name" });
      }
      if (/\bimport\s*\(/.test(l))
        problems.push({ file, line: i + 1, why: "loading code while running" });
    });
    if (area.kind === "room") {
      const prefix = `${area.key.replace(/-/g, "_")}_`;
      for (const { line, table } of tablesIn(text)) {
        if (!table.startsWith(prefix)) {
          problems.push({
            file,
            line,
            why: `table "${table}" does not belong to this room (${prefix}...)`,
          });
        }
      }
    }
  }
  if (file.endsWith(".sql") && area.kind === "room") {
    const prefix = `${area.key.replace(/-/g, "_")}_`;
    for (const t of text.matchAll(SQL_TABLE)) {
      const table = (t[1] ?? "").toLowerCase();
      if (!table.startsWith(prefix) && !table.startsWith("core_")) {
        const line = text.slice(0, t.index ?? 0).split("\n").length;
        problems.push({
          file,
          line,
          why: `table "${table}" does not belong to this room (${prefix}...)`,
        });
      }
    }
  }
  return problems;
}

function main(): void {
  const list = roomList();
  const keys = list.rooms.map((r) => r.key);
  const problems: Problem[] = [];
  for (const file of projectFiles()) {
    if (!file.startsWith("src/")) continue;
    if (!/\.(tsx?|sql)$/.test(file)) continue;
    problems.push(...checkRoomsFile(file, readText(file), keys));
  }
  process.exit(report("Room boundaries", problems));
}

if (import.meta.main) main();
