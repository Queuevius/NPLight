// People's own servers (LNP42). Tony (LNP40): "Bonus points if we can add an option for them to add
// computer and/or server space. In case they want to do more than we can provide with our
// servers. There's probably an easy way to do this, like just having the BCB SSH into the other
// hardware." He picked (LNP41): "BCB runs commands on their server over SSH (a remote login), with
// a Run button" and "I tried using the BCB thread to make password boxes that would pop up if
// certain lines were crossed, such as deleting multiple files. It's annoying so it should only be
// used on stuff like that, otherwise the protocol you mentioned should be fine, (listing stuff
// and presenting a 'run' button)."
// The BCB writes [[run: NAME]], the command, then [[/run]]; the chat shows it with a Run button.
// Nothing runs until the person presses it. Risky steps (deleting many files, stopping the
// server) also ask for their Needpedia password. What came back shows under the command and goes
// to the BCB with their next message. Only people with a server added get the BCB's extra words,
// so the site is no slower for anyone else.
import type { Context } from "hono";
import type { Kit } from "../../core/room-kit/offers.ts";
import type { Database } from "../../core/db/offers.ts";
import { newId } from "../../core/ids/offers.ts";
import { hostOk, loginOk } from "../../core/adapters/offers.ts";
import { Button, Field, Hidden } from "../../theme/offers.tsx";
import { riskOf } from "./risk.ts";

export const SERVERS_ADDRESS = "/AI/servers";
export const SERVERS_MOST = 10;
export const RUN_SECONDS = 60;
// What the chat shows of an answer, and what goes to the BCB.
const SHOWN_OUT = 6000;
const TOLD_OUT = 3000;
const TOLD_RUNS = 5;
const CHECK_COMMAND = "echo Connected; uname -sn; uptime";

export type ServerRow = {
  id: string;
  name: string;
  host: string;
  port: number;
  login: string;
  private_key: string;
  public_line: string;
  host_key: string;
  checked: string;
  at: Date;
};

export type RunRow = {
  id: string;
  message_id: string;
  n: number;
  server_name: string;
  command: string;
  exit_code: number | null;
  output: string;
  cut: boolean;
  why: string;
  at: Date;
};

export async function serversOf(db: Database, personId: string): Promise<ServerRow[]> {
  return db.sql<ServerRow[]>`
    select id, name, host, port, login, private_key, public_line, host_key, checked, at
    from assistants_servers where person_id = ${personId} order by at`;
}

async function serverNamed(
  db: Database,
  personId: string,
  name: string,
): Promise<ServerRow | null> {
  const rows = await db.sql<ServerRow[]>`
    select id, name, host, port, login, private_key, public_line, host_key, checked, at
    from assistants_servers where person_id = ${personId} and name = ${cleanName(name)}`;
  return rows[0] ?? null;
}

// A short name the BCB and the person use: small letters, numbers and dashes.
export function cleanName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30);
}

// The line to paste on the server: adds Needpedia's key for that login, once.
export function keyCommand(s: ServerRow): string {
  const line = s.public_line.replace(/'/g, "");
  return [
    "mkdir -p ~/.ssh && chmod 700 ~/.ssh && touch ~/.ssh/authorized_keys &&",
    `chmod 600 ~/.ssh/authorized_keys && (grep -qF '${line}' ~/.ssh/authorized_keys ||`,
    `echo '${line}' >> ~/.ssh/authorized_keys) && echo Needpedia key added`,
  ].join(" ");
}

export async function addServer(
  kit: Kit,
  personId: string,
  form: { name: string; host: string; port: string; login: string },
): Promise<string> {
  const name = cleanName(form.name);
  const host = form.host
    .trim()
    .replace(/^[a-z]+:[/][/]/i, "")
    .replace(/[/].*$/, "");
  const port = form.port.trim() === "" ? 22 : Number(form.port.trim());
  const login = form.login.trim();
  if (name === "") return "Please give the server a short name, like my-server.";
  if (!hostOk(host))
    return "That address doesn't look right. Use a name like example.org or a number like 203.0.113.5.";
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    return "The port is a number from 1 to 65535 (usually 22).";
  if (!loginOk(login))
    return "The login is the user name you sign in to the server with, like ubuntu.";
  const have = await serversOf(kit.db, personId);
  if (have.length >= SERVERS_MOST) return `You can add up to ${SERVERS_MOST} servers.`;
  if (have.some((s) => s.name === name)) return `You already have a server named ${name}.`;
  const key = kit.servers.newKey(`needpedia-${name}`);
  await kit.db.sql`
    insert into assistants_servers (id, person_id, name, host, port, login, private_key, public_line)
    values (${newId()}, ${personId}, ${name}, ${host}, ${port}, ${login}, ${key.privateKey},
      ${key.publicLine})`;
  return `Added ${name}. Next: paste its line on your server (step 3), then press Check connection.`;
}

export async function removeServer(db: Database, personId: string, id: string): Promise<string> {
  const rows = await db.sql<{ name: string }[]>`
    delete from assistants_servers where id = ${id} and person_id = ${personId} returning name`;
  const name = rows[0]?.name;
  return name === undefined
    ? ""
    : `Removed ${name}. To stop the key working there too, delete its line on the server.`;
}

export async function forgetHostKey(db: Database, personId: string, id: string): Promise<string> {
  const rows = await db.sql<{ name: string }[]>`
    update assistants_servers set host_key = '', checked = ''
    where id = ${id} and person_id = ${personId} returning name`;
  const name = rows[0]?.name;
  return name === undefined ? "" : `Needpedia will trust the key ${name} shows next time.`;
}

function target(s: ServerRow) {
  return {
    host: s.host,
    port: s.port,
    login: s.login,
    privateKey: s.private_key,
    hostKey: s.host_key,
  };
}

export async function checkServer(kit: Kit, personId: string, id: string): Promise<string> {
  const rows = await kit.db.sql<ServerRow[]>`
    select id, name, host, port, login, private_key, public_line, host_key, checked, at
    from assistants_servers where id = ${id} and person_id = ${personId}`;
  const s = rows[0];
  if (s === undefined) return "";
  const r = await kit.servers.run(target(s), CHECK_COMMAND, 20);
  if (!r.ok) {
    await kit.db.sql`update assistants_servers set checked = ${`No: ${r.why}`} where id = ${s.id}`;
    return `${s.name} didn't connect: ${r.why}.`;
  }
  const said =
    r.out
      .trim()
      .split("\n")
      .filter((l) => l.trim() !== "" && l.trim() !== "Connected")
      .join(", ")
      .slice(0, 200) || "it answered";
  await kit.db.sql`
    update assistants_servers set host_key = ${r.hostKey}, checked = ${`Yes: ${said}`}
    where id = ${s.id}`;
  return `${s.name} is connected: ${said}`;
}

// A command block in a BCB answer: [[run: NAME]], the command on the lines after, [[/run]].
const RUN_BLOCK =
  /\[\[\s*run\s*:\s*([^\]\n]{1,60}?)\s*\]\][ \t]*\n?([\s\S]*?)\n?[ \t]*\[\[\s*\/run\s*\]\]/gi;

export type RunBlock = { server: string; command: string };

export function runBlocks(body: string): RunBlock[] {
  return [...body.matchAll(RUN_BLOCK)].map((m) => ({
    server: cleanName(m[1] ?? ""),
    command: (m[2] ?? "").trim(),
  }));
}

export type RunPiece = { text: string } | { n: number; server: string; command: string };

// Splits shown text into words and command blocks; at counts blocks across the whole answer.
export function runPieces(text: string, at: { n: number }): RunPiece[] {
  const out: RunPiece[] = [];
  let from = 0;
  for (const m of text.matchAll(RUN_BLOCK)) {
    const start = m.index ?? 0;
    if (start > from) out.push({ text: text.slice(from, start) });
    out.push({ n: at.n, server: cleanName(m[1] ?? ""), command: (m[2] ?? "").trim() });
    at.n += 1;
    from = start + m[0].length;
  }
  if (from < text.length) out.push({ text: text.slice(from) });
  return out;
}

// The side list's words for an answer with commands in it.
export function runText(answer: string): string {
  return answer.replace(RUN_BLOCK, (_all, name: string, command: string) => {
    const first = command.trim().split("\n")[0] ?? "";
    return `(To run on ${cleanName(name)}: ${first})`;
  });
}

// The latest run of each command in a chat: message id, then the block's number.
export async function runsIn(db: Database, threadId: string): Promise<Map<string, RunRow>> {
  const rows = await db.sql<RunRow[]>`
    select r.id, r.message_id, r.n, coalesce(s.name, '') as server_name, r.command, r.exit_code,
      r.output, r.cut, r.why, r.at
    from assistants_server_runs r left join assistants_servers s on s.id = r.server_id
    where r.thread_id = ${threadId} order by r.at`;
  const out = new Map<string, RunRow>();
  for (const r of rows) out.set(`${r.message_id} ${r.n}`, r);
  return out;
}

function tail(s: string, most: number): string {
  return s.length <= most ? s : `(the start is left out)\n${s.slice(s.length - most)}`;
}

function resultLine(r: RunRow): string {
  if (r.why !== "") return `Didn't run: ${r.why}.`;
  const code =
    r.exit_code === null
      ? "It was stopped before it finished."
      : r.exit_code === 0
        ? "Finished fine (code 0)."
        : `Finished with a problem (code ${r.exit_code}).`;
  return r.cut ? `${code} It printed a lot, so only the first part was kept.` : code;
}

// Pressed once, Run says it's running and can't be pressed again until the page comes back.
const RUN_ONCE =
  "if (this.dataset.sent) return false; this.dataset.sent = 'yes'; " +
  "var b = this.querySelector('button'); b.textContent = 'Running (up to a minute)'; " +
  "b.disabled = true;";

// One command in the chat: where it runs, the command, the Run button, and what came back.
export function RunCard(props: {
  message: string;
  n: number;
  server: string;
  command: string;
  known: boolean;
  last: RunRow | undefined;
}) {
  const risk = riskOf(props.command);
  const last = props.last;
  return (
    <div class="bcb-run" id={`run-${props.message}-${props.n}`} data-run-server={props.server}>
      <div class="bcb-run-head">Run on {props.server}</div>
      <pre class="bcb-run-command">{props.command}</pre>
      {props.known ? (
        <form
          class="bcb-run-form"
          method="post"
          action="/assistants/servers/run"
          onsubmit={RUN_ONCE}
        >
          <Hidden name="message" value={props.message} />
          <Hidden name="n" value={`${props.n}`} />
          {risk === "" ? null : (
            <>
              <p class="bcb-run-risk">
                This one can {risk}, so it needs your Needpedia password to run.
              </p>
              <input
                class="bcb-run-password"
                type="password"
                name="password"
                aria-label="Your Needpedia password"
                placeholder="Your Needpedia password"
                autocomplete="current-password"
              />
            </>
          )}
          <button class="button button-main" type="submit">
            {last === undefined ? "Run" : "Run again"}
          </button>
        </form>
      ) : (
        <p class="bcb-run-missing">
          You have no server named {props.server} yet. Add it at{" "}
          <a href={SERVERS_ADDRESS}>{SERVERS_ADDRESS}</a>.
        </p>
      )}
      {last === undefined ? null : (
        <div class="bcb-run-result">
          <div class="bcb-run-said">{resultLine(last)}</div>
          {last.output === "" ? null : (
            <pre class="bcb-run-output">{tail(last.output, SHOWN_OUT)}</pre>
          )}
        </div>
      )}
    </div>
  );
}

// Runs command block n of a BCB answer on the person's server, after the checks: it's their
// BCB chat, the server is theirs, and a risky step has their password. The command always comes
// out of the saved answer, never the page, so nothing else can be slipped in.
export async function runOne(
  kit: Kit,
  c: Context,
  personId: string,
  messageId: string,
  n: number,
  password: string,
  bcbName: string,
): Promise<{ thread: string; note: string }> {
  const rows = await kit.db.sql<
    { body: string; role: string; thread_id: string; person_id: string | null; assistant: string }[]
  >`
    select m.body, m.role, m.thread_id, t.person_id, t.assistant
    from assistants_messages m join assistants_threads t on t.id = m.thread_id
    where m.id = ${messageId}`;
  const m = rows[0];
  if (
    m === undefined ||
    m.person_id !== personId ||
    m.assistant !== bcbName ||
    m.role !== "assistant"
  )
    return { thread: "", note: "" };
  const block = runBlocks(m.body)[n];
  if (block === undefined) return { thread: m.thread_id, note: "That command wasn't found." };
  const s = await serverNamed(kit.db, personId, block.server);
  if (s === null)
    return {
      thread: m.thread_id,
      note: `You have no server named ${block.server}. Add it at ${SERVERS_ADDRESS}.`,
    };
  const risk = riskOf(block.command);
  if (risk !== "" && !(await kit.auth.checkPassword(c, password)))
    return {
      thread: m.thread_id,
      note:
        password === ""
          ? "That one needs your Needpedia password. Nothing ran."
          : "That password didn't match (accounts with no password can set one in Settings). Nothing ran.",
    };
  const r = await kit.servers.run(target(s), block.command, RUN_SECONDS);
  if (r.ok && s.host_key === "")
    await kit.db.sql`update assistants_servers set host_key = ${r.hostKey} where id = ${s.id}`;
  await kit.db.sql`
    insert into assistants_server_runs
      (id, person_id, server_id, thread_id, message_id, n, command, exit_code, output, cut, why)
    values (${newId()}, ${personId}, ${s.id}, ${m.thread_id}, ${messageId}, ${n}, ${block.command},
      ${r.ok ? r.exit : null}, ${r.ok ? r.out : ""}, ${r.ok && r.cut}, ${r.ok ? "" : r.why})`;
  return { thread: m.thread_id, note: "" };
}

// What the BCB is told, only for people with a server: how to give a command, and what came
// back from the last ones in this chat.
export async function serversHow(kit: Kit, personId: string, threadId: string): Promise<string> {
  const list = await serversOf(kit.db, personId);
  if (list.length === 0) return "";
  const runs = [...(await runsIn(kit.db, threadId)).values()].slice(-TOLD_RUNS);
  const came = runs
    .map(
      (r) =>
        `\n- On ${r.server_name || "a removed server"}: ${r.command}\n  ${resultLine(r)}` +
        (r.output === "" ? "" : `\n  It printed:\n${tail(r.output, TOLD_OUT)}`),
    )
    .join("");
  return [
    "",
    "",
    `Their own servers (they add them at needpedia.org${SERVERS_ADDRESS}): ` +
      list.map((s) => `${s.name} (${s.login}@${s.host})`).join(", ") +
      ".",
    "- You can't reach them yourself. To give a command, write a line [[run: NAME]], the command on",
    "  the lines after it, and a line [[/run]]. Each shows with a Run button; it runs only when they",
    "  press it, and what came back comes to you with their next message. Never say a command ran or",
    "  what it printed until you see that.",
    `- Each runs on its own from the login's home folder, stopped after ${RUN_SECONDS} seconds: nothing`,
    "  that waits for typing (use sudo -n, apt-get -y, no editors). Look before changing (ls, df -h,",
    "  systemctl status), give one step at a time, and say in plain words what each one does.",
    "- Deleting many files, stopping the server or a service, or wiping things also asks them for",
    "  their Needpedia password, so nothing like that runs by mistake. Never put passwords or keys in",
    "  a command.",
    came === ""
      ? ""
      : `What came back from their latest commands in this chat, oldest first:${came}`,
  ].join("\n");
}

export function ServersPage(props: { list: ServerRow[]; note: string }) {
  return (
    <div class="servers-page">
      <h1>Your servers</h1>
      <p>
        Have your own server or computer online? Add it here and your BCB can work on it: it writes
        the commands, and each one runs only when you press its Run button in your BCB chat. Steps
        that delete many files, stop the server or wipe things also ask for your Needpedia password.
      </p>
      {props.note === "" ? null : <p class="notice servers-note">{props.note}</p>}
      <h2>How to add one</h2>
      <ol class="servers-steps">
        <li>
          Fill in its address and the login you use there. A login that isn&#39;t root is safer: a
          mistake can then only reach that login&#39;s own files.
        </li>
        <li>Press Add server. Needpedia makes a key just for that server.</li>
        <li>
          Paste the line it shows into a terminal on your server. It lets Needpedia&#39;s key in for
          that login. No password is ever shared.
        </li>
        <li>Press Check connection. Then ask your BCB for anything on that server.</li>
      </ol>
      {props.list.length === 0 ? null : (
        <ul class="servers-list">
          {props.list.map((s) => (
            <li class="servers-one" id={`server-${s.name}`}>
              <h2>{s.name}</h2>
              <p class="servers-where">
                {s.login}@{s.host}
                {s.port === 22 ? "" : `, port ${s.port}`}
              </p>
              <p class="servers-checked">
                {s.checked === "" ? "Not checked yet." : `Connected: ${s.checked}`}
              </p>
              <p>
                Paste this line in a terminal on {s.name}, logged in as {s.login}:
              </p>
              <pre class="servers-key">{keyCommand(s)}</pre>
              <div class="servers-buttons">
                <form method="post" action="/assistants/servers/check">
                  <Hidden name="id" value={s.id} />
                  <Button label="Check connection" />
                </form>
                {s.host_key === "" ? null : (
                  <form method="post" action="/assistants/servers/forget-key">
                    <Hidden name="id" value={s.id} />
                    <Button label="Trust a new server key" kind="plain" />
                  </form>
                )}
                <form method="post" action="/assistants/servers/remove">
                  <Hidden name="id" value={s.id} />
                  <Button label="Remove" kind="danger" />
                </form>
              </div>
            </li>
          ))}
        </ul>
      )}
      {props.list.length >= SERVERS_MOST ? null : (
        <form class="servers-add" method="post" action="/assistants/servers">
          <h2>Add a server</h2>
          <Field label="A short name for it" name="name" hint="my-server" />
          <Field label="Its address" name="host" hint="example.org or 203.0.113.5" />
          <Field label="Login" name="login" hint="ubuntu" />
          <Field label="Port (usually 22)" name="port" value="22" />
          <Button label="Add server" />
        </form>
      )}
      <p class="servers-small">
        Trust a new server key only when you know why it changed (you rebuilt or moved the server).
        Otherwise someone may be in between.
      </p>
    </div>
  );
}
