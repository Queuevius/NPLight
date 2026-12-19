// People's own servers (LNP42): the page at /AI/servers (add, check, trust a new key, remove),
// and the BCB's [[run: NAME]] blocks in a chat: a Run button, the password for risky steps,
// what came back under the command, and no one else can run them. On the rig a server named with
// "broken" can't be reached and every other one answers "(stand-in server) ran: " and the command.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { startRig } from "../tools/rig.ts";
import { openDatabase } from "../src/core/db/offers.ts";

type Person = { jar: Map<string, string> };

function cookie(p: Person): string {
  return [...p.jar].map(([k, v]) => `${k}=${v}`).join("; ");
}

function keep(p: Person, r: Response): void {
  for (const line of r.headers.getSetCookie()) {
    const [pair] = line.split(";");
    const at = (pair ?? "").indexOf("=");
    if (at > 0) p.jar.set((pair ?? "").slice(0, at), (pair ?? "").slice(at + 1));
  }
}

async function send(base: string, p: Person, path: string, form: Record<string, string>) {
  const r = await fetch(base + path, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded", cookie: cookie(p) },
    body: new URLSearchParams(form).toString(),
  });
  keep(p, r);
  return r.headers.get("location") ?? "";
}

async function open(base: string, p: Person, path: string): Promise<string> {
  const r = await fetch(base + path, { headers: { cookie: cookie(p) }, redirect: "manual" });
  keep(p, r);
  const to = r.headers.get("location");
  if (to !== null) return open(base, p, to.replace(/#.*$/, ""));
  return r.text();
}

async function signUp(base: string, name: string, password: string): Promise<Person> {
  const p: Person = { jar: new Map() };
  await send(base, p, "/accounts/sign-up", {
    name,
    email: `${name}@example.org`,
    password,
    password_confirmation: password,
  });
  return p;
}

test("people add their own servers and run their BCB's commands there", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const password = `Aa1!${randomBytes(18).toString("base64url")}`;
    const ana = await signUp(base, "ana", password);
    const bob = await signUp(base, "bob", `Bb2!${randomBytes(18).toString("base64url")}`);

    // The page, by its short addresses, and the link in the BCB's settings.
    let page = await open(base, ana, "/AI/servers");
    assert.match(page, /<h1>Your servers<\/h1>/);
    assert.match(page, /How to add one/);
    page = await open(base, ana, "/bcb/servers");
    assert.match(page, /<h1>Your servers<\/h1>/);
    page = await open(base, ana, "/BCB");
    assert.match(page, /href="\/AI\/servers"/);

    // Adding: a bad address, then a good one, with the line to paste on the server.
    let to = await send(base, ana, "/assistants/servers", {
      name: "My Box",
      host: "not an address",
      login: "ubuntu",
      port: "22",
    });
    page = await open(base, ana, to);
    assert.match(page, /That address doesn&#39;t look right/);
    to = await send(base, ana, "/assistants/servers", {
      name: "My Box",
      host: "box.example.org",
      login: "ubuntu",
      port: "22",
    });
    page = await open(base, ana, to);
    assert.match(page, /Added my-box/);
    assert.match(page, /<h2>my-box<\/h2>/);
    assert.match(page, /ubuntu@box\.example\.org/);
    assert.match(page, /echo &#39;ssh-ed25519 AAAA[A-Za-z0-9+/=]+ needpedia-my-box&#39;/);
    assert.match(page, /Not checked yet/);
    assert.match(
      page,
      /ssh -o StrictHostKeyChecking=accept-new ubuntu@box\.example\.org &quot;mkdir -p ~\/\.ssh/,
    );
    assert.match(page, /Already signed in to my-box\? Paste this there instead/);
    assert.match(page, /Ask Yvonne \(the assistant button at the top\) or your/);
    assert.match(page, /href="\/AI\/servers\/help"/);
    // The help page is open to everyone.
    const help = await (await fetch(`${base}/AI/servers/help`)).text();
    assert.match(help, /<h1>Your servers: help<\/h1>/);
    assert.match(help, /didn&#39;t accept Needpedia&#39;s key for the login/);
    to = await send(base, ana, "/assistants/servers", {
      name: "my-box",
      host: "other.example.org",
      login: "ubuntu",
      port: "22",
    });
    assert.match(await open(base, ana, to), /already have a server named my-box/);
    const boxId =
      (
        await db.sql<{ id: string }[]>`
          select id from assistants_servers where name = 'my-box'`
      )[0]?.id ?? "";
    assert.ok(boxId);

    // Checking: it connects and its own key is kept; one that can't be reached says why.
    page = await open(base, ana, await send(base, ana, "/assistants/servers/check", { id: boxId }));
    assert.match(page, /my-box is connected/);
    assert.match(page, /Trust a new server key/);
    const kept = await db.sql<{ host_key: string }[]>`
      select host_key from assistants_servers where id = ${boxId}`;
    assert.equal(kept[0]?.host_key, "SHA256:stand-in-box.example.org");
    to = await send(base, ana, "/assistants/servers", {
      name: "dead",
      host: "broken.example.org",
      login: "root",
      port: "2222",
    });
    await open(base, ana, to);
    const deadId =
      (await db.sql<{ id: string }[]>`select id from assistants_servers where name = 'dead'`)[0]
        ?.id ?? "";
    page = await open(
      base,
      ana,
      await send(base, ana, "/assistants/servers/check", { id: deadId }),
    );
    assert.match(page, /dead didn&#39;t connect: the server refused the connection/);
    assert.match(page, /, port 2222/);
    page = await open(
      base,
      ana,
      await send(base, ana, "/assistants/servers/forget-key", { id: boxId }),
    );
    assert.match(page, /trust the key my-box shows next time/);
    // Bob can't check or remove Ana's.
    await send(base, bob, "/assistants/servers/remove", { id: boxId });
    assert.equal((await db.sql`select id from assistants_servers where id = ${boxId}`).length, 1);

    // The BCB writes three commands: an everyday one, a risky one, one for a server she lacks.
    to = await send(base, ana, "/assistants/send", {
      thread: "",
      bcb: "yes",
      body:
        "Look around\n[[run: my-box]]\nls -la\n[[/run]]\nthen\n[[run: my-box]]\nrm -r old-logs\n" +
        "[[/run]]\n[[run: nobox]]\nuptime\n[[/run]]",
    });
    page = await open(base, ana, to);
    let card = page.slice(page.lastIndexOf("chat-assistant"));
    assert.equal(card.match(/class="bcb-run"/g)?.length, 3);
    assert.match(card, /<div class="bcb-run-head">Run on my-box<\/div>/);
    assert.match(card, /<pre class="bcb-run-command">ls -la<\/pre>/);
    assert.match(card, /Running \(up to a minute\)/);
    assert.match(card, /This one can delete many files or folders, so it needs your Needpedia/);
    assert.equal(card.match(/name="password"/g)?.length, 1);
    assert.match(card, /You have no server named nobox yet/);
    const last = await db.sql<{ last_message: string }[]>`
      select last_message from assistants_threads where last_message like '%To run on%'`;
    assert.match(last[0]?.last_message ?? "", /\(To run on my-box: ls -la\)/);
    const message = /name="message" value="([0-9a-z]+)"/.exec(card)?.[1] ?? "";
    assert.ok(message);

    // Run: what came back shows under it.
    to = await send(base, ana, "/assistants/servers/run", { message, n: "0" });
    assert.ok(to.includes(`#run-${message}-0`));
    page = await open(base, ana, to);
    card = page.slice(page.lastIndexOf("chat-assistant"));
    assert.match(card, /Finished fine \(code 0\)\./);
    assert.match(card, /<pre class="bcb-run-output">\(stand-in server\) ran: ls -la/);
    assert.match(card, />Run again</);
    // The server's own key is kept again on the first run after Trust a new server key.
    assert.equal(
      (
        await db.sql<
          { host_key: string }[]
        >`select host_key from assistants_servers where id = ${boxId}`
      )[0]?.host_key,
      "SHA256:stand-in-box.example.org",
    );

    // The risky one: no password, a wrong one, then hers.
    page = await open(
      base,
      ana,
      await send(base, ana, "/assistants/servers/run", { message, n: "1" }),
    );
    assert.match(page, /That one needs your Needpedia password\. Nothing ran\./);
    page = await open(
      base,
      ana,
      await send(base, ana, "/assistants/servers/run", { message, n: "1", password: "Wrong1!x" }),
    );
    assert.match(page, /That password didn&#39;t match/);
    assert.doesNotMatch(page, /ran: rm -r old-logs/);
    page = await open(
      base,
      ana,
      await send(base, ana, "/assistants/servers/run", { message, n: "1", password }),
    );
    assert.match(page, /\(stand-in server\) ran: rm -r old-logs/);
    // A server she doesn't have, and a block that isn't there.
    page = await open(
      base,
      ana,
      await send(base, ana, "/assistants/servers/run", { message, n: "2" }),
    );
    assert.match(page, /You have no server named nobox\. Add it at \/AI\/servers\./);
    page = await open(
      base,
      ana,
      await send(base, ana, "/assistants/servers/run", { message, n: "7" }),
    );
    assert.match(page, /That command wasn&#39;t found\./);

    // Bob can't run Ana's commands.
    to = await send(base, bob, "/assistants/servers/run", { message, n: "0" });
    assert.equal(to, "/BCB");
    const runs = await db.sql<
      { person_id: string }[]
    >`select person_id from assistants_server_runs`;
    assert.equal(runs.length, 2);

    // Yvonne sets one up and checks it (on the rig her answer repeats the message, marks too).
    page = await open(
      base,
      ana,
      await send(base, ana, "/assistants/send", {
        thread: "",
        body: "[[add-server: name=yv-box; host=yv.example.org; login=ubuntu]]",
      }),
    );
    let said = page.slice(page.lastIndexOf("chat-assistant"));
    assert.match(said, /Added your server yv-box\. Paste this line in a terminal on your own/);
    assert.match(said, /ssh -o StrictHostKeyChecking=accept-new ubuntu@yv\.example\.org/);
    assert.match(said, /needpedia\.org\/AI\/servers\/help/);
    page = await open(
      base,
      ana,
      await send(base, ana, "/assistants/send", { thread: "", body: "[[check-server: yv-box]]" }),
    );
    said = page.slice(page.lastIndexOf("chat-assistant"));
    assert.match(said, /Connection check: yv-box is connected/);
    page = await open(
      base,
      ana,
      await send(base, ana, "/assistants/send", {
        thread: "",
        body: "[[add-server: name=bad; host=no way; login=ubuntu]]",
      }),
    );
    said = page.slice(page.lastIndexOf("chat-assistant"));
    assert.match(said, /The server wasn&#39;t added: That address doesn&#39;t look right/);

    // Removing it: the command box then says it's missing.
    page = await open(
      base,
      ana,
      await send(base, ana, "/assistants/servers/remove", { id: boxId }),
    );
    assert.match(page, /Removed my-box\. To stop the key working there too/);
    assert.doesNotMatch(page, /<h2>my-box<\/h2>/);
    page = await open(
      base,
      ana,
      `/BCB?thread=${(await db.sql<{ thread_id: string }[]>`select thread_id from assistants_server_runs limit 1`)[0]?.thread_id ?? ""}`,
    );
    card = page.slice(page.lastIndexOf("chat-assistant"));
    assert.match(card, /You have no server named my-box yet/);
    assert.match(card, /\(stand-in server\) ran: ls -la/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
