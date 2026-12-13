// The rebuild helper. Reads the page list in docs/rebuild/pages.md, picks the next needpedia.org
// page to copy, and writes a task any AI coding helper can follow. It can also run that helper
// page after page, check each result with the gate, and keep each page on its own branch.
// Use: node tools/rebuild.ts COMMAND   (commands and examples: docs/automate-your-rebuild.md)
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";

export const STATUSES = ["done", "partly", "look over", "to do", "ask first", "not needed"];

export type Page = {
  area: string;
  name: string;
  old: string;
  status: string;
  here: string;
  journey: string;
  notes: string;
  line: number;
};

const LIST = "docs/rebuild/pages.md";
const LOOK_OVER = "docs/rebuild/look-over.md";
const GUIDE = "docs/automate-your-rebuild.md";
const PREP = "docs/rebuild/prep";

function value(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i === -1 ? undefined : process.argv[i + 1];
}

const has = (name: string): boolean => process.argv.includes(name);

// Every page line of the list, with the area heading it sits under.
export function readPages(text: string): Page[] {
  const pages: Page[] = [];
  let area = "";
  text.split("\n").forEach((line, i) => {
    if (line.startsWith("## ")) area = line.slice(3).trim();
    if (area === "" || !line.startsWith("- ")) return;
    const parts = line
      .slice(2)
      .split(" | ")
      .map((p) => p.trim());
    if (parts.length !== 6) return;
    const [name, old, status, here, journey, notes] = parts.map((p) => (p === "-" ? "" : p));
    pages.push({
      area,
      name: name ?? "",
      old: old ?? "",
      status: status ?? "",
      here: here ?? "",
      journey: journey ?? "",
      notes: notes ?? "",
      line: i,
    });
  });
  return pages;
}

export function pageLine(p: Page): string {
  const parts = [p.name, p.old, p.status, p.here, p.journey, p.notes].map((x) => x || "-");
  return `- ${parts.join(" | ")}`;
}

function listFile(): string {
  return value("--list") ?? LIST;
}

function load(): { text: string; pages: Page[] } {
  const text = readFileSync(listFile(), "utf8");
  return { text, pages: readPages(text) };
}

function save(text: string, changed: Page[]): void {
  const lines = text.split("\n");
  for (const p of changed) lines[p.line] = pageLine(p);
  writeFileSync(listFile(), lines.join("\n"));
}

// Pages still to build, in the order they are picked.
// An area starting with ! means every area but that one (for example !admin).
export function waiting(pages: Page[], area?: string): Page[] {
  const not = (area ?? "").startsWith("!");
  const want = (area ?? "").replace(/^!/, "").toLowerCase();
  return pages.filter(
    (p) => p.status === "to do" && (want === "" || p.area.toLowerCase().includes(want) !== not),
  );
}

function status(): void {
  const { pages } = load();
  const areas = [...new Set(pages.map((p) => p.area))];
  for (const a of areas) {
    const inArea = pages.filter((p) => p.area === a);
    const counts = STATUSES.map((s) => [s, inArea.filter((p) => p.status === s).length] as const)
      .filter(([, n]) => n > 0)
      .map(([s, n]) => `${n} ${s}`);
    console.log(`${a}: ${counts.join(", ")}`);
  }
  const all = STATUSES.map((s) => `${pages.filter((p) => p.status === s).length} ${s}`);
  console.log(`All ${pages.length} pages: ${all.join(", ")}`);
  const next = waiting(pages)[0];
  if (next !== undefined) console.log(`Next: ${next.name} (${next.old})`);
}

// The old site's code folder: --old, or a Needpedia folder next to this one.
function oldFolder(): string {
  return resolve(value("--old") ?? join("..", "Needpedia"));
}

function findFile(folder: string, stem: string): string | undefined {
  if (!existsSync(folder)) return undefined;
  const hit = readdirSync(folder).find((f) => f.startsWith(`${stem}.`));
  return hit === undefined ? undefined : join(folder, hit);
}

// The files that draw a page: its view, then every piece it renders, three levels deep.
export function viewFiles(old: string, name: string): string[] {
  const views = join(old, "app", "views");
  const first = findFile(join(views, dirname(name)), basename(name));
  if (first === undefined) return [];
  const found = [first];
  const render = /render\s*\(?\s*(?:partial:\s*)?["']([a-z0-9_/]+)["']/g;
  for (let depth = 0, from = 0; depth < 3; depth += 1) {
    const now = found.length;
    for (const file of found.slice(from)) {
      const here = dirname(file);
      for (const m of readFileSync(file, "utf8").matchAll(render)) {
        const ref = m[1] ?? "";
        const folder = ref.includes("/") ? join(views, dirname(ref)) : here;
        const piece = findFile(folder, `_${basename(ref)}`);
        if (piece !== undefined && !found.includes(piece)) found.push(piece);
      }
    }
    from = now;
  }
  return found;
}

// The controller that answers a page, and the line where its action starts.
export function controllerFor(old: string, name: string): { file: string; line: number } | null {
  const isBoard = name.startsWith("dashboards/");
  const action = isBoard ? "index" : basename(name);
  let folder = dirname(name);
  if (folder.startsWith("devise/")) folder = `users/${basename(folder)}`;
  const tries = isBoard ? [] : [folder];
  if (isBoard) {
    const one = basename(name);
    for (const area of ["admin", "master_admin"]) tries.push(`${area}/${one}s`, `${area}/${one}`);
  }
  for (const t of tries) {
    const file = join(old, "app", "controllers", `${t}_controller.rb`);
    if (!existsSync(file)) continue;
    const lines = readFileSync(file, "utf8").split("\n");
    const at = lines.findIndex((l) => new RegExp(`^\\s*def ${action}\\b`).test(l));
    return { file, line: at + 1 };
  }
  return null;
}

// Which NP Light room a page most likely belongs in, from the old code's folder.
const ROOMS: [RegExp, string][] = [
  [
    /^master_admin\/(chat_threads|ai_prompts|user_ai_histories|user_assistant_documents)/,
    "assistants",
  ],
  [/^(admin|master_admin|dashboards)\//, "admin"],
  [/^profile\/(wall|feed)$/, "posts"],
  [/^profile\/(about|pictures|search_results)$/, "accounts"],
  [/^profile\/(friends|friend_request|my_connections)$/, "messages"],
  [/^profile\/(impacts)$/, "impacts"],
  [/^profile\/(tracking)$/, "notifications"],
  [/^profile\/(tutorials)$/, "onboarding"],
  [/^profile\/.*tokens$|^post_tokens\//, "tokens"],
  [/^(profile\/otp|users\/|otp_verifications|devise)/, "accounts"],
  [/^(posts|comments|share|nuclear_note)\//, "posts"],
  [/^(conversations|connection_requests)\//, "messages"],
  [/^groups\//, "groups"],
  [/^tasks\//, "task-cards"],
  [/^(gigs|transactions)\/|^home\/time_bank$/, "bartering"],
  [/^(notifications|activities|announcements)\//, "notifications"],
  [/^(federated_posts|remote_follows)\/|^home\/fediverse_feed$/, "fediverse"],
  [/^home\/(chatbot|chat)$/, "assistants"],
  [/^feedbacks\//, "survey"],
  [/^home\//, "onboarding"],
];

export function roomFor(name: string): string {
  return ROOMS.find(([pattern]) => pattern.test(name))?.[1] ?? "posts";
}

// One section of the guide, by its heading, so the task and the guide never disagree.
function guideSection(heading: string): string {
  const text = existsSync(GUIDE) ? readFileSync(GUIDE, "utf8") : "";
  const start = text.indexOf(`## ${heading}`);
  if (start === -1) return "";
  const end = text.indexOf("\n## ", start + 3);
  return text.slice(start, end === -1 ? undefined : end).trim();
}

function journeyName(p: Page): string {
  return p.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase();
}

// Where an autobot's notes on one page go, gathered before anyone builds it.
export function prepFile(p: Page): string {
  return `${PREP}/${journeyName(p)}.md`;
}

const isAdminPage = (p: Page): boolean => /^(dashboards|admin|master_admin)\//.test(p.name);

const ADMIN_LOOKS = [
  'Looks do not matter on admin and master admin pages. The owner (8 Dec 2026): "All of the',
  "admin and master_admin pages can look like whatever, their appearance doesn't matter at all.\"",
  "Copy the columns, buttons and forms and what they do; for looks reuse the plain list, show",
  "and form layout of the admin pages already in src/rooms/admin/offers.tsx.",
  "Data kept by another room: add a small function to that room's offers file and call it.",
].join("\n");

// The task for one page, written for any AI coding helper.
function oldFiles(p: Page, old: string): string[] {
  // Full paths: the autobot works in this folder, not the old code's.
  const show = (f: string): string => f;
  const files = viewFiles(old, p.name).map(show);
  const folder = dirname(p.name);
  const one = p.name.startsWith("dashboards/")
    ? basename(p.name)
    : basename(folder).replace(/s$/, "");
  const board = join(old, "app", "dashboards", `${one}_dashboard.rb`);
  if (isAdminPage(p) && existsSync(board)) files.unshift(show(board));
  const ctl = controllerFor(old, p.name);
  if (ctl !== null)
    files.push(
      `${show(ctl.file)}${ctl.line > 0 ? ` (the action starts at line ${ctl.line})` : ""}`,
    );
  return files;
}

export function taskFor(p: Page, old: string): string {
  const files = oldFiles(p, old);
  const isAdmin = isAdminPage(p);
  const prep = existsSync(prepFile(p))
    ? [
        "## Notes gathered earlier",
        "",
        `Read ${prepFile(p)} first: an autobot's notes on this page.`,
        "",
      ]
    : [];
  const room = roomFor(p.name);
  const test = `journeys/${journeyName(p)}.test.ts`;
  const oldNote = existsSync(old) ? "" : `\n(The old code is not at ${old}: clone it there first.)`;
  return [
    `# Copy one needpedia.org page onto NP Light: ${p.name}`,
    "",
    `Old address: ${p.old}   Area: ${p.area}`,
    p.notes === "" ? "" : `Notes from the page list: ${p.notes}`,
    "",
    isAdmin ? ADMIN_LOOKS : "",
    "",
    ...prep,
    "## Read these old files first (the old site's code)" + oldNote,
    "",
    ...(files.length > 0
      ? files.map((f) => `- ${f}`)
      : ["- (no view file found; search the old code)"]),
    "- config/routes.rb (the lines that name this page)",
    "",
    "## Where it goes here",
    "",
    `- Most likely room: src/rooms/${room} (its offers.tsx holds the pages). This is a guess from`,
    "  the old folder; if another room already has the closest pages, use that one instead.",
    `- Add the old address to OLD_ADDRESSES in src/old-addresses.ts, so ${p.old} opens it here.`,
    `- Write the journey ${test}: open the page, press every button and send`,
    "  every form, and check the page after each step. Copy a journey that tests a similar page.",
    "",
    "## Done means",
    "",
    "- `pnpm run build` then `node tools/gate.ts` prints GATE PASSED.",
    "- Scratch files and test scripts of your own go in /tmp, never in this folder: every file",
    "  left here is checked, and the run formats every file before the gate.",
    `- Your line in ${LIST} reads: ${pageLine({ ...p, status: "look over", journey: journeyName(p), here: p.here || "ADDRESS" })}`,
    "  with ADDRESS replaced by this copy's own address for the page.",
    "",
    "## When you have to choose",
    "",
    "Do not stop to ask. Build your best guess, then add a line under a heading for this page",
    `(## ${p.name}) in ${LOOK_OVER}: what you chose, what else it could have been,`,
    "and the file.",
    "A person looks these over afterwards and changes what they want.",
    "",
    guideSection("Rules every task follows"),
    "",
  ]
    .filter((l, i, all) => !(l === "" && all[i - 1] === ""))
    .join("\n");
}

// A smaller task: read the old page and NP Light, and write notes that make building it quick.
// Nothing in the site changes, so a cheap AI can do it even for pages too hard for it to build.
export function prepTaskFor(p: Page, old: string): string {
  const files = oldFiles(p, old);
  const out = prepFile(p);
  return [
    `# Gather notes on one needpedia.org page before it is built on NP Light: ${p.name}`,
    "",
    `Old address: ${p.old}   Area: ${p.area}`,
    p.notes === "" ? "" : `Notes from the page list: ${p.notes}`,
    "",
    "Change no code. Write one file, " + out + ", and nothing else.",
    "",
    `## Old files to read (the old site's code, in the folder ${old})`,
    "",
    ...(files.length > 0
      ? files.map((f) => `- ${f}`)
      : ["- (no view file found; search the old code)"]),
    "- config/routes.rb (the lines that name this page)",
    "",
    `## What goes in ${out}`,
    "",
    `Start with the heading: # ${p.name}`,
    "Then these sections, short and exact (file names and line numbers, not guesses):",
    "",
    "1. What the old page shows: every column, word, button, link and form field, in order.",
    "2. What each button and form does: the controller action, what it changes, where it goes after.",
    "3. Old tables it reads or writes (db/schema.rb), with the columns used.",
    "4. Where it fits here: which room in src/rooms already keeps that data (grep for the table),",
    "   which existing offers functions to reuse, and what is missing (a table, a function).",
    "5. The closest page already built here, to copy (search src/rooms for a similar page).",
    "6. A journey outline: the steps a test takes, each with what it checks.",
    "7. Questions or traps: anything odd, broken or risky in the old page.",
    "",
    "Lines under 100 characters. Plain words. No code blocks longer than 10 lines.",
    isAdminPage(p) ? `\n${ADMIN_LOOKS}` : "",
    "",
  ]
    .filter((l, i, all) => !(l === "" && all[i - 1] === ""))
    .join("\n");
}

function pick(): Page {
  const { pages } = load();
  const name = value("--page");
  const found =
    name !== undefined ? pages.find((p) => p.name === name) : waiting(pages, value("--area"))[0];
  if (found === undefined) {
    console.log(
      name !== undefined ? `No page named ${name} in ${listFile()}` : "No pages left to do.",
    );
    process.exit(1);
  }
  return found;
}

function next(): void {
  const task = taskFor(pick(), oldFolder());
  const out = value("--out");
  if (out === undefined) {
    console.log(task);
    return;
  }
  writeFileSync(out, task);
  console.log(`Task written to ${out}`);
}

function mark(): void {
  const name = process.argv[3];
  const to = process.argv[4] ?? "";
  if (name === undefined || !STATUSES.includes(to)) {
    console.log(
      `Use: node tools/rebuild.ts mark PAGE "STATUS" [--journey NAME] [--at ADDRESS] (STATUS: ${STATUSES.join(", ")})`,
    );
    process.exit(1);
  }
  const { text, pages } = load();
  const p = pages.find((x) => x.name === name);
  if (p === undefined) {
    console.log(`No page named ${name}`);
    process.exit(1);
  }
  p.status = to;
  p.journey = value("--journey") ?? p.journey;
  p.here = value("--at") ?? p.here;
  save(text, [p]);
  console.log(pageLine(p));
}

// Adds any old page file the list does not have yet, under a heading of its own.
function refresh(): void {
  const old = oldFolder();
  const views = join(old, "app", "views");
  if (!existsSync(views)) {
    console.log(`No old code at ${old}. Clone it, or give its folder with --old FOLDER.`);
    process.exit(1);
  }
  const names: string[] = [];
  const walk = (dir: string): void => {
    for (const f of readdirSync(dir)) {
      const full = join(dir, f);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.html\.(erb|haml|slim)$/.test(f) && !f.startsWith("_")) {
        names.push(full.slice(views.length + 1).replace(/\.html\.(erb|haml|slim)$/, ""));
      }
    }
  };
  walk(views);
  const boards = join(old, "app", "dashboards");
  if (existsSync(boards)) {
    for (const f of readdirSync(boards))
      names.push(`dashboards/${f.replace(/_dashboard\.rb$/, "")}`);
  }
  const skip = /(^|\/)(layouts|kaminari|shared)\/|mailer/;
  const { text, pages } = load();
  const known = new Set(pages.map((p) => p.name));
  // A dashboard whose pages have their own view files is already listed under those.
  const drawn = (n: string): boolean =>
    n.startsWith("dashboards/") &&
    pages.some((p) => p.name.includes(`/${basename(n).replace(/y$/, "ie")}s/`));
  const fresh = names.filter((n) => !known.has(n) && !skip.test(n) && !drawn(n)).sort();
  if (fresh.length === 0) {
    console.log("The list already has every old page file.");
    return;
  }
  const heading = "## Not sorted yet";
  const add = fresh.map(
    (n) => `- ${n} | - | to do | - | - | found by refresh; fill in the old address`,
  );
  const body = text.includes(heading)
    ? `${text.trimEnd()}\n${add.join("\n")}\n`
    : `${text.trimEnd()}\n\n${heading}\n\n${add.join("\n")}\n`;
  writeFileSync(listFile(), body);
  console.log(`Added ${fresh.length} pages under "Not sorted yet": ${fresh.join(", ")}`);
}

// A copy of the list for someone starting their own rebuild: every page back to "to do".
function freshList(): void {
  const to = value("--to");
  if (to === undefined || existsSync(to)) {
    console.log(
      to === undefined
        ? "Use: node tools/rebuild.ts fresh --to FILE"
        : `${to} already exists; nothing changed.`,
    );
    process.exit(1);
  }
  const { text, pages } = load();
  const lines = text.split("\n");
  for (const p of pages) {
    const keep = p.status === "ask first" || p.status === "not needed";
    const reset = {
      ...p,
      status: keep ? p.status : "to do",
      here: "",
      journey: "",
      notes: keep ? p.notes : "",
    };
    lines[p.line] = pageLine(reset);
  }
  writeFileSync(to, lines.join("\n"));
  console.log(`Wrote ${to} with ${pages.length} pages. Use it with --list ${to}`);
}

function review(): void {
  const { pages } = load();
  const waitingLook = pages.filter((p) => p.status === "look over");
  console.log(
    waitingLook.length === 0
      ? "No pages waiting to be looked over."
      : "Built by an AI, waiting for a look:",
  );
  for (const p of waitingLook)
    console.log(`- ${p.name}: ${p.here || p.old} (journey ${p.journey || "none"})`);
  if (existsSync(LOOK_OVER)) {
    console.log(`\nChoices the AI made (${LOOK_OVER}):\n`);
    console.log(readFileSync(LOOK_OVER, "utf8").trim());
  }
  const branches = git(["branch", "--list", "--format=%(refname:short)", "rebuild/*"])
    .out.split("\n")
    .filter((b) => b !== "");
  if (branches.length > 0) console.log("\nPages a run built, each on its own branch:");
  for (const b of branches) {
    const what = git(["log", "-1", "--format=%s", b]).out.trim();
    console.log(`\n${b}: ${what}`);
    const added = git(["diff", `${b}~1`, b, "--", LOOK_OVER]).out.split("\n");
    for (const l of added.filter((x) => /^\+[^+]/.test(x) && !/^\+\s*$/.test(x))) {
      console.log(`  ${l.slice(1)}`);
    }
  }
  if (branches.length > 0) console.log("\nTo keep one: git merge BRANCH, then mark its page done.");
}

function git(args: string[]): { ok: boolean; out: string } {
  const r = spawnSync("git", args, { encoding: "utf8" });
  return { ok: r.status === 0, out: `${r.stdout}${r.stderr}` };
}

const say = (line: string): void => console.log(`[rebuild] ${line}`);

// The helper command, with {task} swapped for the task file. The task also goes in on stdin.
function runHelper(command: string, taskFile: string, task: string, minutes: number): boolean {
  const cmd = command.includes("{task}") ? command.split("{task}").join(taskFile) : command;
  const r = spawnSync("sh", ["-c", cmd], {
    input: task,
    stdio: ["pipe", "inherit", "inherit"],
    timeout: minutes * 60 * 1000,
  });
  return r.status === 0;
}

function gatePasses(): { ok: boolean; tail: string } {
  const r = spawnSync("node", ["tools/gate.ts"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  const out = `${r.stdout ?? ""}${r.stderr ?? ""}`;
  return {
    ok: r.status === 0 && out.includes("GATE PASSED"),
    tail: out.trim().split("\n").slice(-12).join("\n"),
  };
}

function addToReport(report: string, text: string): void {
  const before = existsSync(report) ? readFileSync(report, "utf8") : "# Rebuild runs\n\n";
  writeFileSync(report, `${before}${text}\n`);
}

// One page's notes, committed on the branch the run started from. A note that breaks the file
// rules is thrown away, so notes can never stop the builds that come after.
function prepOne(p: Page, helper: string, minutes: number, report: string): void {
  const task = prepTaskFor(p, oldFolder());
  const taskFile = join(tmpdir(), `prep-${journeyName(p)}.md`);
  writeFileSync(taskFile, task);
  say(`${p.name}: gathering notes (${minutes} minutes at most).`);
  runHelper(helper, taskFile, task, minutes);
  const out = prepFile(p);
  git(["checkout", "-q", "--", "."]);
  git(["clean", "-q", "-fd", "--exclude", out]);
  if (!existsSync(out)) {
    addToReport(report, `- ${new Date().toISOString()} ${p.name}: no notes written`);
    return;
  }
  spawnSync("node_modules/.bin/prettier", ["--write", "--log-level", "silent", out]);
  const ok = spawnSync("node", ["tools/check-basics.ts"], { encoding: "utf8" }).status === 0;
  if (!ok) {
    git(["clean", "-q", "-f", "--", out]);
    addToReport(report, `- ${new Date().toISOString()} ${p.name}: notes broke the file rules`);
    return;
  }
  git(["add", "--", out]);
  git(["commit", "-q", "-m", `prep: notes on ${p.name} (autobot)`]);
  addToReport(report, `- ${new Date().toISOString()} ${p.name}: notes written, ${out}`);
}

// Runs the AI helper page after page. Each page gets a branch of its own, so nothing is lost
// and nothing joins the main line until a person says so.
// What happened to the newest earlier try at a page: its branch and how it ended. A try is
// rebuild/NAME, then rebuild/NAME-2, -3 and so on; local branches and fetched ones both count.
function newestTry(p: Page): { branch: string; passed: boolean; mine: boolean } | null {
  const stem = `rebuild/${journeyName(p)}`;
  const known = (b: string): boolean =>
    git(["rev-parse", "-q", "--verify", b]).ok ||
    git(["rev-parse", "-q", "--verify", `origin/${b}`]).ok;
  let found: string | null = null;
  for (let k = 1; known(k === 1 ? stem : `${stem}-${k}`); k += 1)
    found = k === 1 ? stem : `${stem}-${k}`;
  if (found === null) return null;
  const ref = git(["rev-parse", "-q", "--verify", found]).ok ? found : `origin/${found}`;
  const subject = git(["log", "-1", "--format=%s", ref]).out.trim();
  const mine = subject.startsWith(`rebuild: ${p.name} (`);
  return { branch: found, passed: mine && subject.includes("gate passed"), mine };
}

// The branch name after an earlier try: rebuild/NAME becomes rebuild/NAME-2, -2 becomes -3.
export function nextTryName(branch: string, stem: string): string {
  const k = branch === stem ? 1 : Number(branch.slice(stem.length + 1));
  return `${stem}-${k + 1}`;
}

// The check's last lines for an earlier failed try: from the try's commit message (newer
// runs keep them there), else from the run reports next to this run's report.
function earlierTail(p: Page, branch: string, report: string): string {
  const ref = git(["rev-parse", "-q", "--verify", branch]).ok ? branch : `origin/${branch}`;
  const body = git(["log", "-1", "--format=%b", ref]).out.trim();
  if (body !== "") return body;
  const folder = dirname(report);
  let tail = "";
  for (const f of existsSync(folder) ? readdirSync(folder) : []) {
    if (!/^(rebuild-)?report.*\.md$/.test(f)) continue;
    const lines = readFileSync(join(folder, f), "utf8").split("\n");
    lines.forEach((l, i) => {
      if (!l.includes(` ${p.name}: gate FAILED`)) return;
      const got: string[] = [];
      for (let j = i + 1; j < lines.length && (lines[j] ?? "").startsWith("    "); j += 1)
        got.push((lines[j] ?? "").slice(4));
      if (got.length > 0) tail = got.join("\n");
    });
  }
  return tail;
}

// The part of a task that tells the autobot about the earlier try.
export function earlierTryNote(branch: string, mine: boolean, tail: string): string {
  if (!mine)
    return [
      "",
      "## An earlier try at this page was cut off",
      "",
      `Branch ${branch} holds nothing of it. Build the page from the start.`,
      "",
    ].join("\n");
  const last = tail.split("\n").slice(-60).join("\n");
  return [
    "",
    "## An earlier try at this page failed its check",
    "",
    `Its work is the last commit on branch ${branch} (see it with: git show ${branch}).`,
    "Reuse what it got right and fix what the check said. The check's last lines:",
    "",
    "```",
    last === "" ? "(not kept)" : last,
    "```",
    "",
  ].join("\n");
}

async function run(): Promise<void> {
  const helper = value("--helper");
  if (helper === undefined) {
    console.log(
      'Use: node tools/rebuild.ts run --helper "COMMAND" [--pages N] [--look each] [--stack] [--lane 2/5] [--retry]',
    );
    process.exit(1);
  }
  if (git(["status", "--porcelain"]).out.trim() !== "") {
    say("There are unsaved changes in this folder. Commit or stash them first; nothing was run.");
    process.exit(1);
  }
  const start = git(["rev-parse", "--abbrev-ref", "HEAD"]).out.trim();
  const most = Number(value("--pages") ?? "1");
  const minutes = Number(value("--minutes") ?? "60");
  const until = Date.now() + Number(value("--hours") ?? "12") * 3600 * 1000;
  const lookEach = value("--look") === "each";
  const prepOnly = has("--prep");
  const failLimit = Number(value("--fails") ?? "3");
  // --retry: a page tried before gets a fresh try on a new branch (rebuild/NAME-2 and so on),
  // told what the earlier try's check said, unless an earlier try passed.
  const retry = has("--retry");
  // --lane 2/5: this run takes only every fifth page (the second of each five), so up to five runs
  // can work side by side in their own folders without picking the same page.
  const [laneNo, lanes] = (value("--lane") ?? "1/1").split("/").map(Number);
  const inLane = (x: Page): boolean => x.line % (lanes || 1) === (laneNo || 1) - 1;
  const report = resolve(value("--report") ?? join("..", "rebuild-report.md"));
  const ask = createInterface({ input: process.stdin, output: process.stdout });
  let base = start;
  let failsInRow = 0;
  const tried = new Set<string>();
  for (let n = 0; n < most && Date.now() < until; n += 1) {
    git(["switch", "-q", base]);
    const p = waiting(load().pages, value("--area")).find(
      (x) => inLane(x) && !tried.has(x.name) && !(prepOnly && existsSync(prepFile(x))),
    );
    if (p === undefined) break;
    tried.add(p.name);
    if (prepOnly) {
      prepOne(p, helper, minutes, report);
      continue;
    }
    let branch = `rebuild/${journeyName(p)}`;
    let earlier = "";
    const before = newestTry(p);
    if (before !== null) {
      if (!retry || before.passed) {
        const why = before.passed ? "an earlier try passed" : "this page was tried before";
        say(`${p.name}: branch ${before.branch} already exists (${why}); skipped.`);
        continue;
      }
      earlier = earlierTryNote(
        before.branch,
        before.mine,
        before.mine ? earlierTail(p, before.branch, report) : "",
      );
      branch = nextTryName(before.branch, branch);
    }
    if (!git(["switch", "-q", "-c", branch, base]).ok) {
      say(`${p.name}: could not start branch ${branch}; skipped.`);
      continue;
    }
    const task = taskFor(p, oldFolder()) + earlier;
    const taskFile = join(tmpdir(), `rebuild-${journeyName(p)}.md`);
    writeFileSync(taskFile, task);
    say(`${p.name}: helper started (${minutes} minutes at most).`);
    const helperOk = runHelper(helper, taskFile, task, minutes);
    if (git(["status", "--porcelain"]).out.trim() === "") {
      say(
        `${p.name}: the helper changed nothing${helperOk ? "" : " (it stopped early)"}; no branch kept.`,
      );
      git(["switch", "-q", base]);
      git(["branch", "-q", "-D", branch]);
      failsInRow += 1;
      if (failsInRow >= failLimit) say(`${failLimit} pages in a row came to nothing; stopped.`);
      if (failsInRow >= failLimit) break;
      continue;
    }
    const now = load();
    const row = now.pages.find((x) => x.name === p.name);
    if (row !== undefined && row.status === "to do") {
      row.status = "look over";
      save(now.text, [row]);
    }
    // The formatter fixes its own complaints, so a page never fails on spacing alone.
    spawnSync("node_modules/.bin/prettier", ["--write", "--log-level", "silent", "."]);
    git(["add", "-A"]);
    const gate = gatePasses();
    const word = gate.ok ? "gate passed" : "gate FAILED";
    git([
      "commit",
      "-q",
      "--allow-empty",
      "-m",
      `rebuild: ${p.name} (AI built, ${word}, look over)`,
      // A failed try keeps the check's last lines, so a retry can read them.
      ...(gate.ok ? [] : ["-m", gate.tail.split("\n").slice(-60).join("\n") || "(no output)"]),
    ]);
    const line = `- ${new Date().toISOString()} ${p.name}: ${word}${helperOk ? "" : " (helper stopped early)"}, branch ${branch}`;
    addToReport(report, line);
    say(line.slice(2));
    if (!gate.ok) console.log(gate.tail);
    if (!gate.ok)
      addToReport(
        report,
        gate.tail
          .split("\n")
          .map((l) => `    ${l}`)
          .join("\n"),
      );
    failsInRow = gate.ok ? 0 : failsInRow + 1;
    if (gate.ok && has("--stack")) base = branch;
    if (gate.ok && lookEach) {
      say(
        `Look it over: in another window, node tools/rig.ts, then open copy A plus ${p.here || p.old}`,
      );
      const answer = (await ask.question("[rebuild] Enter to carry on, q to stop: ")).trim();
      if (answer === "q") break;
    }
    if (failsInRow >= failLimit) {
      say(`${failLimit} pages in a row failed the gate, so the run stopped. Read the report.`);
      break;
    }
  }
  ask.close();
  git(["switch", "-q", start]);
  say(`Finished. Report: ${report}. See what was built: node tools/rebuild.ts review`);
}

const esc = (t: string): string =>
  t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// The page list as a web page (the all-pages status page), so it never goes stale by hand.
export function statusPage(pages: Page[], when: string): string {
  const left = pages.filter((p) => p.status === "to do" || p.status === "partly").length;
  const look = pages.filter((p) => p.status === "look over").length;
  const done = pages.filter((p) => p.status === "done").length;
  const areas = [...new Set(pages.map((p) => p.area))];
  const rows = areas.map((a) => {
    const inArea = pages.filter((p) => p.area === a);
    const n = (s: string): number => inArea.filter((p) => p.status === s).length;
    return `<tr><td>${esc(a)}</td><td>${n("done")}</td><td>${n("look over")}</td><td>${n("to do") + n("partly")}</td><td>${n("ask first")}</td></tr>`;
  });
  const lists = areas.map((a) => {
    const items = pages
      .filter((p) => p.area === a)
      .map((p) => {
        const cls = p.status.replace(/ /g, "-");
        const note = p.notes === "" ? "" : ` <small>${esc(p.notes)}</small>`;
        return `<li class="${cls}"><b>${esc(p.status)}</b> <code>${esc(p.old)}</code> ${esc(p.name)}${note}</li>`;
      });
    return `<h2>${esc(a)}</h2>\n<ul>\n${items.join("\n")}\n</ul>`;
  });
  return [
    "<!DOCTYPE html>",
    '<html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    "<title>NP Light: every needpedia.org page</title>",
    "<style>body{font:16px/1.5 Arial,sans-serif;max-width:1000px;margin:auto;padding:16px;",
    "background:#111;color:#eee}code{color:#9cf}small{color:#aaa}table{border-collapse:collapse}",
    "td,th{border:1px solid #444;padding:4px 10px}.done b{color:#6d6}.to-do b{color:#fa6}",
    ".look-over b{color:#6cf}.ask-first b{color:#f6c}.not-needed b{color:#888}li{margin:2px 0}",
    "</style></head><body>",
    "<h1>NP Light: every needpedia.org page</h1>",
    `<p><b>${left} pages left to build</b>, ${look} built by autobots waiting for a look, ` +
      `${done} done, of ${pages.length}. Made from docs/rebuild/pages.md on ${esc(when)}.</p>`,
    "<table><tr><th>Area</th><th>Done</th><th>Look over</th><th>To do</th><th>Ask first</th></tr>",
    ...rows,
    "</table>",
    ...lists,
    "</body></html>",
    "",
  ].join("\n");
}

// The example record used in needpedia.org links where an address needs one, as the full
// roadmap has used since NP49 (post 179 and its layers and ideas, group 1, gig 2, task 1).
const EXAMPLES: [RegExp, string][] = [
  [/^\/posts\/:id\/ideas$/, "/posts/197/ideas"],
  [/^\/posts\/:id\/layers$/, "/posts/125/layers"],
  [/^\/posts\/:id/, "/posts/179"],
  [/^\/post_tokens\/note$/, "/post_tokens/note?id=27"],
  [/^\/post_tokens\/question$/, "/post_tokens/question?id=42"],
  [/^\/post_tokens\/debate$/, "/post_tokens/debate?id=33"],
  [/^\/posts\/search_result$/, "/posts/search_result?q=water"],
  [/^\/gigs\/:id/, "/gigs/2"],
  [/^\/transactions\/award\?gig_id=:id$/, "/transactions/award?gig_id=2"],
  [/^\/tasks\/new\?group=:id$/, "/tasks/new?group=1"],
  [/:tag/, "water"],
];

// An old address with its example record put in, or null when it still needs a number.
export function exampleAddress(old: string): string | null {
  let out = old;
  for (const [from, to] of EXAMPLES) {
    if (!from.test(out)) continue;
    out = from.source.includes(":tag") ? out.replace(from, to) : to + out.replace(from, "");
    break;
  }
  out = out.replace(/^\/(groups|tasks|conversations)\/:id/, "/$1/1");
  return out.includes(":id") ? null : out;
}

// Where a page's old code lives on GitHub: its view, or the admin dashboard that draws it.
function oldFileLink(name: string): string {
  const repo = "https://github.com/Queuevius/Needpedia/blob/master";
  return name.startsWith("dashboards/")
    ? `${repo}/app/dashboards/${name.slice(11)}_dashboard.rb`
    : `${repo}/app/views/${name}.html.erb`;
}

// The made-up example of an admin page (the real ones are behind a sign-in), by its list,
// show or form section: the admin examples page, at its users-show part.
function adminExample(p: Page): string {
  const master = p.old.startsWith("/master_admin");
  const parts = p.old.split("/").filter((x) => x !== "" && x !== ":id");
  const section = parts[1] ?? "";
  const last = p.name.split("/").pop() ?? "";
  const kind = /^(new|edit)$/.test(last) ? "form" : last === "show" ? "show" : "list";
  const file = master ? "master-admin.html" : "admin.html";
  return `https://nexus.needpedia.org/public/np-rebuild/examples/${file}#${section}-${kind}`;
}

// Each kind of post on needpedia.org, the example post the post types page uses (NP Light keeps
// the same numbers), and its old post_type for the write form (none for the two older kinds).
const POST_TYPES: [string, number, string][] = [
  ["Subject", 179, "subject"],
  ["Problem", 197, "problem"],
  ["Idea", 298, "idea"],
  ["Layer", 125, "layer"],
  ["Quick Share", 618, "quick_share"],
  ["Geomaxing", 183, "geomaxing"],
  ["Social media", 34, "social_media"],
  ["Have", 311, "have"],
  ["Want", 434, "want"],
  ["Area", 43, ""],
  ["Proposal", 45, ""],
];

// The full roadmap: every page of the list, by area, each with links to its needpedia.org
// example, its NP Light page (the same old address with l. in front), and the old code on
// GitHub, and links to each post type. Made from the list, so it never falls out of date.
export function roadmapPage(pages: Page[], when: string): string {
  const link = (href: string, text: string): string => `<a href="${esc(href)}">${esc(text)}</a>`;
  const n = (s: string): number => pages.filter((p) => p.status === s).length;
  const areas = [...new Set(pages.map((p) => p.area))];
  const types = POST_TYPES.map(([kind, n, t]) => {
    const write =
      t === ""
        ? ""
        : `${link(`https://needpedia.org/posts/new?post_type=${t}`, "needpedia.org")} | ` +
          link(`https://l.needpedia.org/posts/new?post_type=${t}`, "NP Light");
    return (
      `<tr><td>${esc(kind)}</td><td>${link(`https://needpedia.org/posts/${n}`, `/posts/${n}`)}</td>` +
      `<td>${link(`https://l.needpedia.org/posts/${n}`, `/posts/${n}`)}</td><td>${write}</td></tr>`
    );
  });
  const tables = areas.map((a) => {
    const inArea = pages.filter((p) => p.area === a);
    const admin = /admin/i.test(a);
    const rows = inArea.map((p) => {
      const ex = exampleAddress(p.old);
      const example = admin
        ? link(adminExample(p), "example")
        : ex === null
          ? `<code>${esc(p.old)}</code>`
          : link(`https://needpedia.org${ex}`, ex);
      const here =
        p.status !== "done" && p.status !== "partly"
          ? ""
          : ex === null
            ? `<code>${esc(p.here)}</code>`
            : link(`https://l.needpedia.org${ex}`, p.here === "" ? ex : p.here);
      const cls = p.status.replace(/ /g, "-");
      const notes = esc(p.notes);
      return (
        `<tr class="${cls}"><td>${esc(p.name)}</td><td><b>${esc(p.status)}</b></td>` +
        `<td>${example}</td><td>${here}</td><td>${notes}</td>` +
        `<td>${link(oldFileLink(p.name), "old code")}</td></tr>`
      );
    });
    return `<tr><th colspan="6">${esc(a)} (${inArea.length})</th></tr>\n${rows.join("\n")}`;
  });
  return [
    "<!DOCTYPE html>",
    '<html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    "<title>NP Light rebuild: every page on needpedia.org</title>",
    "<style>body{font:15px/1.45 Arial,sans-serif;margin:auto;padding:16px;background:#111;",
    "color:#eee}a{color:#9cf}code{color:#ccc}table{border-collapse:collapse;width:100%}",
    "td,th{border:1px solid #444;padding:3px 8px;text-align:left;vertical-align:top}",
    "th{background:#222}.done b{color:#6d6}.to-do b{color:#fa6}.partly b{color:#fd6}",
    ".look-over b{color:#6cf}.ask-first b{color:#f6c}.not-needed b{color:#888}",
    "</style></head><body>",
    "<h1>NP Light rebuild: every page on needpedia.org</h1>",
    `<p>Every page of the old site (${link("https://github.com/Queuevius/Needpedia", "its code")}), ` +
      `by area: ${n("done")} done, ${n("partly")} partly, ${n("to do")} to do, ` +
      `${n("not needed")} not needed, of ${pages.length}. Made from docs/rebuild/pages.md on ` +
      `${esc(when)}. The short version: ${link("all-pages.html", "all-pages.html")}.</p>`,
    "<p>Example links open needpedia.org; NP Light links are the same address with l. in front. " +
      "Pages behind a sign-in need you signed in. Admin pages link to made-up examples, as the " +
      "real ones are private.</p>",
    `<h2>The kinds of post</h2>`,
    `<p>An example of each, on both sites, and the form to write one. More on each kind: ` +
      `${link("post-types.html", "post-types.html")}.</p>`,
    "<table><tr><th>Kind</th><th>Example on needpedia.org</th><th>Same post on NP Light</th>" +
      "<th>Write one</th></tr>",
    ...types,
    "</table>",
    "<h2>Every page</h2>",
    `<p>Make your own copy: ${link(
      "https://github.com/Queuevius/NPLight/blob/main" + "/docs/make-your-own-instance.md",
      "docs/make-your-own-instance.md",
    )}</p>`,
    "<table><tr><th>Page</th><th>Status</th><th>Example on needpedia.org</th><th>On NP Light</th>" +
      "<th>Notes</th><th>Old site file</th></tr>",
    ...tables,
    "</table>",
    "</body></html>",
    "",
  ].join("\n");
}

// With --branches, a waiting page whose autobot branch passed the gate shows as "look over".
function page(): void {
  const out = value("--out") ?? "all-pages.html";
  const pages = load().pages;
  if (has("--branches")) {
    for (const p of pages.filter((x) => x.status === "to do")) {
      const last = git(["log", "-1", "--format=%s", `rebuild/${journeyName(p)}`]);
      if (last.ok && last.out.includes("gate passed")) p.status = "look over";
    }
  }
  const when = new Date().toISOString().slice(0, 16);
  writeFileSync(out, statusPage(pages, when));
  console.log(`Wrote ${out}`);
  const full = value("--roadmap");
  if (full !== undefined) {
    writeFileSync(full, roadmapPage(pages, when));
    console.log(`Wrote ${full}`);
  }
}

const commands: Record<string, () => void | Promise<void>> = {
  page,
  status,
  next,
  mark,
  review,
  refresh,
  fresh: freshList,
  run,
};

if (import.meta.main) {
  const command = commands[process.argv[2] ?? ""];
  if (command === undefined) {
    console.log(`Use: node tools/rebuild.ts ${Object.keys(commands).join(" | ")}   (see ${GUIDE})`);
    process.exit(1);
  }
  await command();
}
