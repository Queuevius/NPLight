// Two-copy test rig: one private database server and two copies of the site
// (copy A and copy B) talking to each other on this machine, with no internet.
// Use from a test: const rig = await startRig(); ... await rig.stop();
// Use by hand: node tools/rig.ts   (build first; stop with Control+C)
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDatabase } from "../src/core/db/offers.ts";

export type Copy = { name: string; url: string; port: number; databaseUrl: string; log: string[] };
export type Rig = { a: Copy; b: Copy; stop: () => Promise<void> };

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

// The database server refuses to run as the all-powerful user, so step down when needed.
function asDbUser(cmd: string, args: string[]): [string, string[]] {
  if (process.getuid?.() !== 0) return [cmd, args];
  const user = spawnSync("id", ["postgres"]).status === 0 ? "postgres" : "nobody";
  return ["runuser", ["-u", user, "--", cmd, ...args]];
}

function dbUser(): string {
  if (process.getuid?.() !== 0) return process.env["USER"] ?? "postgres";
  return spawnSync("id", ["postgres"]).status === 0 ? "postgres" : "nobody";
}

function run(cmd: string, args: string[]): void {
  const [c, a] = asDbUser(cmd, args);
  const r = spawnSync(c, a, { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`${cmd} failed: ${r.stderr || r.stdout}`);
}

export async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const addr = s.address();
      const port = typeof addr === "object" && addr !== null ? addr.port : 0;
      s.close(() => resolve(port));
    });
  });
}

async function waitFor(url: string, ms: number): Promise<void> {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

export async function startDatabase(): Promise<{
  urlFor: (db: string) => string;
  stop: () => void;
}> {
  const dir = mkdtempSync(join(tmpdir(), "np-rig-"));
  chmodSync(dir, 0o777);
  const data = join(dir, "data");
  const sock = join(dir, "sock");
  const port = await freePort();
  run("mkdir", ["-p", data, sock]);
  run(postgresBin("initdb"), [
    "-D",
    data,
    "-A",
    "trust",
    "-U",
    dbUser(),
    "--no-sync",
    "-E",
    "UTF8",
  ]);
  writeFileSync(join(dir, "note.txt"), "Two-copy rig database. Safe to delete.\n");
  run(postgresBin("pg_ctl"), [
    "-D",
    data,
    "-w",
    "-l",
    join(dir, "db.log"),
    "-o",
    `-c listen_addresses=127.0.0.1 -c port=${port} -c unix_socket_directories=${sock} -c fsync=off`,
    "start",
  ]);
  const user = dbUser();
  const urlFor = (db: string): string => `postgres://${user}@127.0.0.1:${port}/${db}`;
  const stop = (): void => {
    try {
      run(postgresBin("pg_ctl"), ["-D", data, "-m", "immediate", "stop"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
  for (const db of ["copy_a", "copy_b"]) {
    run(postgresBin("createdb"), ["-h", sock, "-p", String(port), "-U", user, db]);
  }
  return { urlFor, stop };
}

export async function startCopy(
  name: string,
  databaseUrl: string,
): Promise<Copy & { proc: ChildProcess }> {
  if (!existsSync("dist/main.js")) throw new Error("Build first: dist/main.js is missing");
  const port = await freePort();
  const url = `http://localhost:${port}`;
  const log: string[] = [];
  const proc = spawn("node", ["dist/main.js"], {
    env: {
      PATH: process.env["PATH"] ?? "",
      NP_COPY_NAME: name,
      NP_PORT: String(port),
      NP_PUBLIC_URL: url,
      NP_DATABASE_URL: databaseUrl,
      NP_LOOK: "light",
      NP_TEST_RIG: "1",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  proc.stdout?.on("data", (d: Buffer) => log.push(d.toString()));
  proc.stderr?.on("data", (d: Buffer) => log.push(d.toString()));
  try {
    await waitFor(`${url}/health`, 15000);
  } catch (e) {
    proc.kill();
    throw new Error(`Copy ${name} did not start. Its output:\n${log.join("")}\n${String(e)}`);
  }
  return { name, url, port, databaseUrl, log, proc };
}

export async function startRig(): Promise<Rig> {
  const db = await startDatabase();
  let a: (Copy & { proc: ChildProcess }) | undefined;
  let b: (Copy & { proc: ChildProcess }) | undefined;
  const stop = async (): Promise<void> => {
    for (const c of [a, b]) {
      if (c === undefined || c.proc.exitCode !== null) continue;
      c.proc.kill();
      await new Promise((r) => c.proc.once("exit", r).once("error", r));
    }
    db.stop();
  };
  try {
    a = await startCopy("a", db.urlFor("copy_a"));
    b = await startCopy("b", db.urlFor("copy_b"));
  } catch (e) {
    await stop();
    throw e;
  }
  return { a, b, stop };
}

// Connects the two copies as if their captains had agreed (the Servers page), for tests about
// what crosses between connected copies. The site accounts don't follow each other here.
export async function connectCopies(rig: Rig): Promise<void> {
  for (const [on, other] of [
    [rig.a, rig.b],
    [rig.b, rig.a],
  ] as const) {
    const db = openDatabase(on.databaseUrl);
    try {
      await db.sql`
        insert into network_servers (host, kind, state, followed)
        values (${new URL(other.url).host}, 'needpedia', 'linked', 'accepted')`;
    } finally {
      await db.close();
    }
  }
}

if (import.meta.main) {
  const rig = await startRig();
  console.log(`Copy A: ${rig.a.url}`);
  console.log(`Copy B: ${rig.b.url}`);
  console.log("Press Ctrl+C to stop both copies and remove the test database.");
  process.on("SIGINT", () => {
    void rig.stop().then(() => process.exit(0));
  });
}
