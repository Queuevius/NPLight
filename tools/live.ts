// Runs two lasting copies of the site on this machine, A and B, with one database
// server whose data is kept in a folder, so accounts and posts survive a restart.
// Use: node tools/live.ts DATA_FOLDER   (build first; stop with Control+C, data is kept)
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

const DB_PORT = 55432;
const COPIES = [
  { name: "a", port: 8801, db: "copy_a" },
  { name: "b", port: 8802, db: "copy_b" },
];

function postgresBin(tool: string): string {
  const root = "/usr/lib/postgresql";
  if (existsSync(root)) {
    const versions = readdirSync(root).sort((x, y) => Number(y) - Number(x));
    for (const v of versions) {
      const p = join(root, v, "bin", tool);
      if (existsSync(p)) return p;
    }
  }
  return tool;
}

function run(cmd: string, args: string[], quiet = false): number {
  const r = spawnSync(cmd, args, { encoding: "utf8" });
  if (r.status !== 0 && !quiet) throw new Error(`${cmd} failed: ${r.stderr || r.stdout}`);
  return r.status ?? 1;
}

async function waitFor(url: string, ms: number): Promise<boolean> {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    try {
      if ((await fetch(url)).ok) return true;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  return false;
}

const folder = process.argv[2];
if (folder === undefined) throw new Error("Give the data folder: node tools/live.ts DATA_FOLDER");
const data = resolve(folder, "pg");
const sock = resolve(folder, "sock");
const user = "postgres";
mkdirSync(sock, { recursive: true });
// Examples go in only on the very first start, so a wiped copy stays free of them.
const firstStart = !existsSync(join(data, "PG_VERSION"));
if (firstStart) {
  console.log("First start: making the database (kept in " + data + ")");
  run(postgresBin("initdb"), ["-D", data, "-A", "trust", "-U", user, "-E", "UTF8"]);
}
run(postgresBin("pg_ctl"), [
  "-D",
  data,
  "-w",
  "-l",
  resolve(folder, "db.log"),
  "-o",
  `-c listen_addresses=127.0.0.1 -c port=${DB_PORT} -c unix_socket_directories=${sock}`,
  "start",
]);
// The mail key (Mailjet key:secret): NP_MAIL_KEY, or the file mail-key in the data folder.
// Only copy A sends emails, so copy B's test people are never written to.
let mailKey = process.env["NP_MAIL_KEY"] ?? "";
if (mailKey === "" && existsSync(resolve(folder, "mail-key"))) {
  try {
    mailKey = readFileSync(resolve(folder, "mail-key"), "utf8").trim();
  } catch {
    console.log("The mail-key file could not be read; copy A runs without emails.");
  }
}

for (const c of COPIES) {
  run(postgresBin("createdb"), ["-h", sock, "-p", String(DB_PORT), "-U", user, c.db], true);
}

const procs: ChildProcess[] = [];
let stopping = false;
const stop = (): void => {
  if (stopping) return;
  stopping = true;
  for (const p of procs) p.kill();
  run(postgresBin("pg_ctl"), ["-D", data, "-m", "fast", "stop"], true);
  console.log("Stopped. Accounts and posts are kept for next time.");
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

// The texting key (Twilio Verify): NP_TEXT_KEY, or the file text-key in the data folder.
// Only copy A sends texts.
let textKey = process.env["NP_TEXT_KEY"] ?? "";
if (textKey === "" && existsSync(resolve(folder, "text-key"))) {
  try {
    textKey = readFileSync(resolve(folder, "text-key"), "utf8").trim();
  } catch {
    console.log("The text-key file could not be read; copy A runs without texts.");
  }
}

// PayPal's app keys for monthly payments (LNP44): NP_PAY_KEY, or the file paypal-key in the data
// folder (CLIENT_ID:SECRET). Only copy A takes payments.
let payKey = process.env["NP_PAY_KEY"] ?? "";
if (payKey === "" && existsSync(resolve(folder, "paypal-key"))) {
  try {
    payKey = readFileSync(resolve(folder, "paypal-key"), "utf8").trim();
  } catch {
    console.log("The paypal-key file could not be read; copy A runs without payments.");
  }
}

// The AI key: NP_AI_KEY, or the file ai-key in the data folder (kept out of GitHub).
let aiKey = process.env["NP_AI_KEY"] ?? "";
if (aiKey === "" && existsSync(resolve(folder, "ai-key"))) {
  try {
    aiKey = readFileSync(resolve(folder, "ai-key"), "utf8").trim();
  } catch {
    console.log("The ai-key file could not be read; the copies run without AI.");
  }
}

// A setting kept as a file in the data folder, or undefined when there is no such file.
function fileSetting(name: string): string | undefined {
  const p = resolve(folder ?? ".", name);
  if (!existsSync(p)) return undefined;
  try {
    const v = readFileSync(p, "utf8").trim();
    return v === "" ? undefined : v;
  } catch {
    return undefined;
  }
}

for (const c of COPIES) {
  // Copy A can have a public address, such as needpedia.org: the file public-url in
  // the data folder, or NP_A_URL. Its other addresses (such as www.needpedia.org and
  // l.needpedia.org, comma between) go in the file forward-hosts or NP_A_FORWARD_HOSTS.
  const fromEnv =
    c.name === "a"
      ? (fileSetting("public-url") ?? process.env["NP_A_URL"])
      : process.env["NP_B_URL"];
  const url = fromEnv !== undefined && fromEnv !== "" ? fromEnv : `http://localhost:${c.port}`;
  const forward =
    c.name === "a" ? (fileSetting("forward-hosts") ?? process.env["NP_A_FORWARD_HOSTS"] ?? "") : "";
  const local = `http://localhost:${c.port}`;
  const p = spawn("node", ["dist/main.js"], {
    env: {
      PATH: process.env["PATH"] ?? "",
      NP_COPY_NAME: c.name,
      NP_PORT: String(c.port),
      NP_PUBLIC_URL: url,
      NP_DATABASE_URL: `postgres://${user}@127.0.0.1:${DB_PORT}/${c.db}`,
      NP_LOOK: "light",
      NP_FILES_DIR: resolve(folder, `files-${c.name}`),
      NP_AI_KEY: aiKey,
      NP_MAIL_KEY: c.name === "a" ? mailKey : "",
      NP_TEXT_KEY: c.name === "a" ? textKey : "",
      NP_PAY_KEY: c.name === "a" ? payKey : "",
      // Social media keys (LNP47): the file social-keys in the data folder. Only copy A posts.
      NP_SOCIAL_KEYS: c.name === "a" ? (fileSetting("social-keys") ?? "") : "",
      NP_FORWARD_HOSTS: forward,
    },
    stdio: ["ignore", "inherit", "inherit"],
  });
  procs.push(p);
  p.on("exit", (code) => {
    if (!stopping) {
      console.log(`Copy ${c.name} stopped by itself (code ${String(code)}).`);
      stop();
    }
  });
  if (!(await waitFor(`${local}/health`, 20000))) {
    console.log(`Copy ${c.name} did not start.`);
    stop();
  }
}
// The first start fills copy A with examples of every feature.
if (firstStart) {
  spawnSync("node", ["tools/examples.ts", "http://localhost:8801"], { stdio: "inherit" });
}
console.log("Copy A: http://localhost:8801");
console.log("Copy B: http://localhost:8802");
console.log("Press Ctrl+C to stop. Accounts and posts are kept.");
