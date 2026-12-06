// The gate: every check a contribution must pass before it joins the shared project.
// Runs offline. Stops at the first failed step and says which one.
// Use: node tools/gate.ts [--base COMMIT --allowed LISTFILE [--max-lines N] [--core]] [--no-journeys]
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { arg, flag } from "./lib.ts";

// The checking programs always run from the folder this file is in, so a contribution
// that changes its own copy of them changes nothing about how it is judged.
const TOOLS = import.meta.dirname;
const tool = (name: string): string => join(TOOLS, name);

type Step = { name: string; cmd: string; args: string[] };

const bin = (name: string): string => `node_modules/.bin/${name}`;

function steps(): Step[] {
  const list: Step[] = [];
  const base = arg("--base");
  const allowed = arg("--allowed");
  if (base !== undefined && allowed !== undefined) {
    const a = [tool("check-scope.ts"), "--base", base, "--allowed", allowed];
    const max = arg("--max-lines");
    if (max !== undefined) a.push("--max-lines", max);
    if (flag("--core")) a.push("--core");
    list.push({ name: "file scope", cmd: "node", args: a });
  }
  list.push({ name: "basic file rules", cmd: "node", args: [tool("check-basics.ts")] });
  list.push({
    name: "formatter",
    cmd: bin("prettier"),
    args: ["--check", "--log-level", "warn", "."],
  });
  list.push({
    name: "type check (site)",
    cmd: bin("tsc"),
    args: ["-p", "tsconfig.json", "--noEmit"],
  });
  list.push({ name: "type check (tools)", cmd: bin("tsc"), args: ["-p", "tsconfig.tools.json"] });
  list.push({ name: "room boundaries", cmd: "node", args: [tool("check-rooms.ts")] });
  list.push({ name: "build", cmd: bin("tsc"), args: ["-p", "tsconfig.json"] });
  list.push({ name: "build (browser)", cmd: bin("tsc"), args: ["-p", "tsconfig.browser.json"] });
  list.push({
    name: "tests",
    cmd: "node",
    args: ["--test", "--test-reporter=dot", "dist/**/*.test.js", join(TOOLS, "*.test.ts")],
  });
  const hasJourneys =
    existsSync("journeys") && readdirSync("journeys").some((f) => f.endsWith(".test.ts"));
  if (hasJourneys && !flag("--no-journeys")) {
    list.push({
      name: "two-copy journeys",
      cmd: "node",
      args: ["--test", "--test-concurrency=1", "--test-reporter=dot", "journeys/**/*.test.ts"],
    });
  }
  return list;
}

function main(): void {
  for (const s of steps()) {
    console.log(`--- ${s.name}`);
    const r = spawnSync(s.cmd, s.args, { stdio: "inherit" });
    if (r.status !== 0) {
      console.log(`GATE FAILED at: ${s.name}`);
      process.exit(1);
    }
  }
  console.log("GATE PASSED");
}

main();
