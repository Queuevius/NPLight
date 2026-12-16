// The BCB's own moves (LNP32): it switches threads by itself (a bar says so, with Undo and a
// close X), greys out messages that aren't needed anymore (they fold away, aren't sent to it
// again, and Un-grey brings them back), offers Task done - Start New Session?; Stop throws an
// answer away unpaid; Give Feedback under any chat reaches the master admin's AI feedback page.
// The stand-in AI answers with the person's own words, so a mark in their message comes back.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { startRig } from "../tools/rig.ts";
import { openDatabase } from "../src/core/db/offers.ts";
import { setLevel } from "../src/core/permissions/offers.ts";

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

test("the BCB's own moves, Stop and Give Feedback", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    const cy: Person = { jar: new Map() };
    await send(base, cy, "/accounts/sign-up", {
      name: "cy",
      email: "cy@example.org",
      password: `Aa1!${randomBytes(18).toString("base64url")}`,
    });
    let page = await open(base, cy, "/BCB");
    // The three threads, in order, as Your Threads lists them (LNP36b).
    const right = page.slice(page.indexOf(`id="bcb-right"`));
    const ids = [...right.matchAll(/href="\/BCB\?thread=([0-9a-z]{26})#end"/g)].map((m) => m[1]);
    const [interests, needpedia] = ids;
    assert.ok(interests !== undefined && needpedia !== undefined);
    assert.match(page, /data-stop="\/assistants\/stop"/, "the box can stop");
    assert.match(page, /name="ask"/);
    assert.match(page, /Give Feedback \^/);
    assert.match(page, /data-chat-down="yes"/, "the down button waits in the chat");

    // Each message goes to the BCB with its number; the numbers never show.
    await send(base, cy, "/assistants/send", { thread: needpedia, body: "What is a layer?" });
    page = await open(base, cy, `/BCB?thread=${needpedia}`);
    assert.match(page, /Stand-in reply to: What is a layer\?/);
    assert.doesNotMatch(page, /\(message \d+\)/);

    // Switching is off until they turn it on (LNP32b): the mark is ignored and never shows.
    assert.match(page, /Auto-switch threads: Off/);
    let to = await send(base, cy, "/assistants/send", {
      thread: "",
      bcb: "yes",
      body: "Stay here please [[switch: 1]]",
    });
    assert.doesNotMatch(to, /switched=/);
    page = await open(base, cy, to.replace("#end", ""));
    assert.match(page, /Stand-in reply to: Stay here please/);
    assert.doesNotMatch(page, /Auto-Switched to/);
    to = await send(base, cy, "/assistants/auto-switch", { thread: needpedia ?? "", on: "yes" });
    page = await open(base, cy, to.replace("#end", ""));
    assert.match(page, /Auto-switch threads: On/);

    // Switching: a new chat's message that belongs in a thread they used moves there.
    to = await send(base, cy, "/assistants/send", {
      thread: "",
      bcb: "yes",
      body: "More about layers please [[switch: 1]]",
    });
    assert.match(to, new RegExp(`^/BCB\\?thread=${needpedia}&switched=new&moved=`));
    page = await open(base, cy, to.replace("#end", ""));
    assert.match(page, /Auto-Switched to What Needpedia and its tech are/);
    assert.match(page, /More about layers please/);
    assert.match(page, /class="chat-switched-close"/);
    // Undo: back to a chat of its own.
    const moved = /moved=([0-9a-z.]+)/.exec(to)?.[1] ?? "";
    to = await send(base, cy, "/assistants/unswitch", { to: needpedia, from: "new", moved });
    const back = /thread=([0-9a-z]{26})/.exec(to)?.[1] ?? "";
    assert.ok(back !== "" && back !== needpedia);
    page = await open(base, cy, `/BCB?thread=${back}`);
    assert.match(page, /More about layers please/);
    page = await open(base, cy, `/BCB?thread=${needpedia}`);
    assert.doesNotMatch(page.slice(page.indexOf('class="chat-log"')), /More about layers please/);

    // Greying out: the opener (message 1) folds away and isn't sent to the AI again.
    to = await send(base, cy, "/assistants/send", {
      thread: interests,
      body: "I like bikes [[grey: 1]]",
    });
    assert.match(to, /greyed=1/);
    page = await open(base, cy, to.replace("#end", ""));
    assert.match(page, /<details class="chat-grey" id="greyed">/);
    assert.match(page, /1 message greyed out/);
    assert.match(page, /1 message was greyed out as not needed anymore/);
    const grey = await db.sql<{ id: string }[]>`
      select id from assistants_messages where thread_id = ${interests ?? ""} and junk`;
    assert.equal(grey.length, 1);
    await send(base, cy, "/assistants/send", { thread: interests, body: "Still bikes" });
    page = await open(base, cy, `/BCB?thread=${interests}`);
    assert.match(page, /Stand-in reply to: Still bikes/);
    // Un-grey brings it back.
    await send(base, cy, `/assistants/messages/${grey[0]?.id ?? ""}/keep`, {
      back: `/BCB?thread=${interests}`,
    });
    const after = await db.sql<{ n: number }[]>`
      select count(*)::int as n from assistants_messages where thread_id = ${interests ?? ""} and junk`;
    assert.equal(after[0]?.n, 0);

    // Task done offers a new session, once the chat has ten messages (LNP36, as the Nexus BCB).
    const had = await db.sql<{ n: number }[]>`
      select count(*)::int as n from assistants_messages where thread_id = ${interests ?? ""}`;
    for (let n = had[0]?.n ?? 0; n < 8; n += 2)
      await send(base, cy, "/assistants/send", { thread: interests, body: `Bikes ${n}` });
    to = await send(base, cy, "/assistants/send", {
      thread: interests,
      body: "Thanks [[task-done]]",
    });
    page = await open(base, cy, to.replace("#end", ""));
    assert.match(
      page,
      /action="\/assistants\/task-done"[\s\S]{0,400}Task done - Start New Session\?/,
    );
    assert.doesNotMatch(page, /Stand-in reply to: Thanks \[\[task-done\]\]/);

    // Stop: an answer for a stopped message is never saved or charged.
    const before = await db.sql<{ n: number }[]>`
      select count(*)::int as n from assistants_messages where role = 'assistant'`;
    const r = await fetch(`${base}/assistants/stop`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", cookie: cookie(cy) },
      body: new URLSearchParams({ ask: "test-stop-1", thread: interests ?? "" }).toString(),
    });
    assert.equal(r.status, 204);
    await send(base, cy, "/assistants/send", {
      thread: interests,
      body: "Write me a long essay",
      ask: "test-stop-1",
    });
    const later = await db.sql<{ n: number }[]>`
      select count(*)::int as n from assistants_messages where role = 'assistant'`;
    assert.equal(later[0]?.n, before[0]?.n, "no answer saved");

    // Stop cuts off an answer that's being written (LNP32b): the stand-in waits 20 seconds
    // unless stopped, so a quick finish shows the AI call was cut.
    const started = Date.now();
    const waiting = send(base, cy, "/assistants/send", {
      thread: interests,
      body: "Take your time [[stand-in-wait]]",
      ask: "test-cut-1",
    });
    await new Promise((done) => setTimeout(done, 1500));
    await fetch(`${base}/assistants/stop`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", cookie: cookie(cy) },
      body: new URLSearchParams({ ask: "test-cut-1" }).toString(),
    });
    await waiting;
    assert.ok(Date.now() - started < 10000, "the running AI call was cut off");
    const cutOff = await db.sql<{ n: number }[]>`
      select count(*)::int as n from assistants_messages where role = 'assistant'`;
    assert.equal(cutOff[0]?.n, before[0]?.n, "no answer saved after a cut-off");

    // Give Feedback, read by the master admin.
    to = await send(base, cy, "/assistants/feedback", {
      thread: interests,
      rating: "Great",
      words: "Helpful with my bike plans",
      back: `/BCB?thread=${interests}#end`,
    });
    page = await open(base, cy, to.replace("#end", ""));
    assert.match(page, /Thanks for the feedback!/);
    page = await open(base, cy, "/assistants/feedback");
    assert.doesNotMatch(page, /Helpful with my bike plans/, "only the master admin reads them");
    const who = await db.sql<{ person_id: string }[]>`
      select person_id from accounts_people where name = 'cy'`;
    assert.ok(await setLevel(db, who[0]?.person_id ?? "", "master_admin"));
    page = await open(base, cy, "/assistants/feedback");
    assert.match(page, /Helpful with my bike plans/);
    assert.match(page, /Great/);
    page = await open(base, cy, "/assistants/admin");
    assert.match(page, /href="\/assistants\/feedback">AI feedback/);

    // Yvonne's chat can stop and take feedback too, but has no BCB moves.
    to = await send(base, cy, "/assistants/send", { thread: "", body: "Hi [[switch: 1]]" });
    page = await open(base, cy, to.replace("#end", ""));
    assert.doesNotMatch(page, /Auto-Switched/);
    assert.match(page, /data-stop="\/assistants\/stop"/);
  } finally {
    await db.close();
    await rig.stop();
  }
});
