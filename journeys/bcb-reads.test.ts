// What the BCB read (LNP33): under each answer, a folded list of the notes it was given, their
// words shown once per chat. It can grey a read by its letter, with a short note; greyed
// messages show that note and their word count; it can peek back with an ungrey mark.
// The stand-in AI answers with the person's own words, so a mark in their message comes back.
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
  if (to !== null) return open(base, p, to.replace("#end", ""));
  return r.text();
}

test("what the BCB read, grey notes, and peeking back", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const di: Person = { jar: new Map() };
    await send(base, di, "/accounts/sign-up", {
      name: "di",
      email: "di@example.org",
      password: `Aa1!${randomBytes(18).toString("base64url")}`,
    });
    let page = await open(base, di, "/BCB");
    // The three threads, in order, as Your Threads lists them (LNP36b).
    const right = page.slice(page.indexOf(`id="bcb-right"`));
    const ids = [...right.matchAll(/href="\/BCB\?thread=([0-9a-z]{26})#end"/g)].map((m) => m[1]);
    const [interests, needpedia] = ids;
    assert.ok(interests !== undefined && needpedia !== undefined);
    const known = "01lnp31knowneedpedia000000";

    // Its pinned knowledge is read A; greying it and the opener, with a note.
    let to = await send(base, di, "/assistants/send", {
      thread: needpedia,
      body: "Tell me about Needpedia [[grey: 1, A | intro done]]",
    });
    assert.match(to, /greyed=1/);
    page = await open(base, di, to.replace("#end", ""));
    assert.match(page, /<details class="chat-read"><summary>What I read \(\d+\)<\/summary>/);
    assert.match(page, new RegExp(`id="read-${known}"`));
    assert.match(page, /What Needpedia and its tech are<\/strong>/);
    assert.match(page, /greyed out: intro done/);
    assert.match(page, /1 message greyed out \(not needed anymore\): intro done - \d+ words/);
    assert.doesNotMatch(page, /chat-assistant">[^<]*\[\[grey/);
    const g = await db.sql<{ note: string }[]>`
      select note from assistants_read_greys where thread_id = ${needpedia ?? ""} and key = ${known}`;
    assert.equal(g[0]?.note, "intro done");

    // A greyed read isn't sent (or kept under) the next answer.
    await send(base, di, "/assistants/send", { thread: needpedia, body: "And layers?" });
    const lastReads = async () =>
      db.sql<{ key: string }[]>`
        select r.key from assistants_reads r inner join assistants_messages m on m.id = r.message_id
        where m.thread_id = ${needpedia ?? ""} and m.id = (select id from assistants_messages
          where thread_id = ${needpedia ?? ""} and role = 'assistant' order by at desc, n desc limit 1)`;
    assert.ok(!(await lastReads()).some((r) => r.key === known));

    // The person un-greys it, and it's sent again; greying it themselves works too.
    await send(base, di, "/assistants/reads/grey", {
      thread: needpedia ?? "",
      key: known,
      on: "",
      back: `/BCB?thread=${needpedia}`,
    });
    await send(base, di, "/assistants/send", {
      thread: needpedia,
      body: "Tell me about Needpedia",
    });
    assert.ok((await lastReads()).some((r) => r.key === known));
    to = await send(base, di, "/assistants/reads/grey", {
      thread: needpedia ?? "",
      key: known,
      on: "yes",
      back: `/BCB?thread=${needpedia}`,
    });
    page = await open(base, di, to.replace("#end", ""));
    assert.match(page, /greyed out: greyed by you/);
    assert.match(page, /\(shown above\)/, "a read's words show once per chat");

    // Peeking back: the ungrey mark brings message 1 back, and the mark never shows.
    to = await send(base, di, "/assistants/send", {
      thread: needpedia,
      body: "Bring it back [[ungrey: 1]]",
    });
    const junk = await db.sql<{ n: number }[]>`
      select count(*)::int as n from assistants_messages where thread_id = ${needpedia ?? ""} and junk`;
    assert.equal(junk[0]?.n, 0);
    page = await open(base, di, to.replace("#end", ""));
    assert.match(page, /Stand-in reply to: Bring it back/);
    assert.doesNotMatch(page, /chat-assistant">[^<]*\[\[ungrey/);

    // What they said in Your Interests is a read in other chats, shown as a link, never greyed.
    await send(base, di, "/assistants/send", { thread: interests, body: "I like bikes" });
    page = await open(base, di, `/BCB?thread=${needpedia}`);
    await send(base, di, "/assistants/send", { thread: needpedia, body: "Bikes on Needpedia?" });
    page = await open(base, di, `/BCB?thread=${needpedia}`);
    assert.match(page, /What you said in Your Interests/);
    assert.doesNotMatch(page, /name="key" value="interests"/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
