// The BCB copied from the Nexus BCB (LNP36): its window (chats and search on the left, Your
// Threads on the right, the gear, the tabs that fold each side, the tall box with its buttons
// and the line that resizes it), answers drawn with code boxes and headings, Keyword Search,
// Ask Assistant over past chats, renaming a chat, and Task done as strict as the Nexus one
// (ten messages first; no thanks holds it back ten more; pressing it opens a new chat).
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

test("the BCB looks and works like the Nexus BCB", async () => {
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
    assert.match(page, /class="bcb-app" data-bcb-app="yes"/);
    assert.match(page, /placeholder="Keyword Search"/);
    assert.match(page, /placeholder="Ask Assistant"/);
    assert.match(page, />Your Threads</);
    assert.match(page, /class="bcb-settings"/);
    assert.match(page, /data-fold="left"/);
    assert.match(page, /data-fold="right"/);
    assert.match(page, /class="send-box send-box-pictures send-box-tall" data-drop-files="yes"/);
    assert.match(page, /data-resize-box="yes"/);
    assert.match(page, /\/browser\/bcb-app\.js/);
    const script = await fetch(`${base}/browser/bcb-app.js`);
    assert.equal(script.status, 200);

    // A new chat: code comes back in a box with Copy, a heading as a heading.
    let to = await send(base, di, "/assistants/send", {
      thread: "",
      bcb: "yes",
      body: "Plan the river trip\n# Big day\n```\nlist of boats\n```",
    });
    page = await open(base, di, to.replace("#end", ""));
    assert.match(page, /class="bcb-name">BCB</);
    assert.match(page, /class="bcb-h1">Big day</);
    assert.match(page, /data-copy-box="yes">Copy<\/button><pre>list of boats<\/pre>/);
    const chat = /thread=([0-9a-z]{26})/.exec(to)?.[1] ?? "";
    assert.ok(chat !== "");

    // Renaming it.
    await send(base, di, `/assistants/threads/${chat}/rename`, { title: "Boat day" });
    page = await open(base, di, `/BCB?thread=${chat}`);
    assert.match(page, /class="bcb-conv-title"[^>]*>Boat day</);

    // Keyword Search lists it, with the words in bold.
    page = await open(base, di, "/BCB?find=boats");
    assert.match(page, /1 chat with: boats/);
    assert.match(page, /<b>boats<\/b>/);
    page = await open(base, di, "/BCB?find=zebras");
    assert.match(page, /Nothing found/);

    // Ask Assistant: a new chat, and the BCB gets what its past chats say.
    to = await send(base, di, "/assistants/send", {
      thread: "",
      bcb: "yes",
      past: "yes",
      body: "What boats did I list?",
    });
    page = await open(base, di, to.replace("#end", ""));
    assert.match(page, /Searched your past chats: What boats did I list\?/);
    const found = await db.sql<{ words: string }[]>`
      select words from assistants_docs where kind = 'Past chats'`;
    assert.match(found[0]?.words ?? "", /In their chat "Boat day"/);

    // Task done: not in a short chat, even when the BCB says so.
    to = await send(base, di, "/assistants/send", { thread: chat, body: "Thanks [[task-done]]" });
    page = await open(base, di, to.replace("#end", ""));
    assert.doesNotMatch(page, /Task done - Start New Session\?/);
    for (let i = 0; i < 3; i++)
      await send(base, di, "/assistants/send", { thread: chat, body: `More boats ${i}` });
    to = await send(base, di, "/assistants/send", { thread: chat, body: "Thanks [[task-done]]" });
    page = await open(base, di, to.replace("#end", ""));
    assert.match(page, /Task done - Start New Session\?/);
    assert.match(page, />no thanks</);
    // No thanks: gone, and not back until ten more messages.
    await send(base, di, "/assistants/task-done-no", { thread: chat, back: `/BCB?thread=${chat}` });
    page = await open(base, di, `/BCB?thread=${chat}`);
    assert.doesNotMatch(page, /Task done - Start New Session\?/);
    to = await send(base, di, "/assistants/send", { thread: chat, body: "Thanks [[task-done]]" });
    page = await open(base, di, to.replace("#end", ""));
    assert.doesNotMatch(page, /Task done - Start New Session\?/);
    for (let i = 0; i < 4; i++)
      await send(base, di, "/assistants/send", { thread: chat, body: `Even more ${i}` });
    to = await send(base, di, "/assistants/send", { thread: chat, body: "Thanks [[task-done]]" });
    page = await open(base, di, to.replace("#end", ""));
    assert.match(page, /Task done - Start New Session\?/);
    // Pressing it opens a new chat that carries the old one over.
    to = await send(base, di, "/assistants/task-done", { thread: chat });
    assert.match(to, /^\/BCB\?thread=[0-9a-z]{26}#end$/);
    page = await open(base, di, to.replace("#end", ""));
    assert.match(page, /Picking up after &quot;Boat day&quot;\./);
    assert.match(page, /What would you like to do next\?/);
    assert.match(page, />After: Boat day</);

    // Chat type (LNP36b): Thread, Normal, Symposium; effort with four levels.
    page = await open(base, di, "/BCB?type=thread");
    assert.match(page, /id="bcb-chat-type" name="type"/);
    assert.doesNotMatch(page, />Symposium Mode</);
    assert.match(page, /id="bcb-thread-pick" name="of"/);
    assert.match(page, /class="bcb-chattype bcb-thread-row"/, "the Thread picker reads as text");
    assert.match(page, />15 rounds</);
    assert.match(page, /name="effort" value="max"/);
    assert.match(page, /data-feedback-toggle="yes"/);
    to = await send(base, di, "/assistants/send", {
      thread: "",
      bcb: "yes",
      effort: "high",
      body: "Deep thoughts",
    });
    page = await open(base, di, to.replace("#end", ""));
    assert.match(page, /Stand-in reply to: Deep thoughts/);
    page = await open(base, di, "/BCB?type=normal");
    assert.match(page, /class="bcb-app bcb-normal"/);
    assert.match(page, /Normal chats/);

    // New Thread: its first session, then a second one that gets what the first said.
    to = await send(base, di, "/assistants/bcb-threads/new", { title: "Garden club", about: "" });
    const of = /of=(t-[0-9a-z]{26})/.exec(to)?.[1] ?? "";
    assert.ok(of !== "", to);
    page = await open(base, di, to);
    assert.match(page, /class="bcb-sessions-label">Sessions:</);
    assert.match(page, />Your BCB Posts</);
    assert.doesNotMatch(
      page.slice(page.indexOf('id="bcb-left"'), page.indexOf("</aside>")),
      /\/receptionist/,
    );
    assert.match(page, new RegExp(`name="of" value="${of}"`));
    to = await send(base, di, "/assistants/send", { thread: "", bcb: "yes", of, body: "Tomatoes" });
    const first = /thread=([0-9a-z]{26})/.exec(to)?.[1] ?? "";
    const kept = await db.sql<{ of_thread: string }[]>`
      select of_thread from assistants_threads where id = ${first}`;
    assert.equal(kept[0]?.of_thread, of);
    to = await send(base, di, "/assistants/send", { thread: "", bcb: "yes", of, body: "Beans" });
    // Sessions numbered with the thread's code, oldest first (LNP40d).
    page = await open(base, di, to.replace("#end", ""));
    assert.match(
      page,
      /class="bcb-conv-code">GARDENCLUB2<[\s\S]*class="bcb-conv-code">GARDENCLUB1</,
    );
    const reads = await db.sql<{ title: string }[]>`
      select r.title from assistants_reads r inner join assistants_messages m on m.id = r.message_id
      where m.thread_id = ${/thread=([0-9a-z]{26})/.exec(to)?.[1] ?? ""}`;
    assert.ok(reads.some((r) => r.title === "Earlier sessions of the thread Garden club"));
    page = await open(base, di, to.replace("#end", ""));
    assert.match(page, />Garden club</);

    // Symposium: Composer asks a thread copy (the stand-in repeats the ask block it was shown),
    // the copy answers in the group chat, Wrap up writes notes, Save puts them in the thread.
    // A symposium makes many AI calls: plenty of credit for this test.
    await db.sql`update assistants_credits set credits = 1000000`;
    page = await open(base, di, "/BCB?new=yes&type=symp");
    assert.match(page, /New symposium\. Ask Composer anything/);
    assert.match(page, /action="\/assistants\/symposium"/);
    to = await send(base, di, "/assistants/symposium", {
      thread: "",
      body: "Hello all\n===ASK: NEEDPEDIA===\nWhat is a layer?\n===END===",
    });
    const symp = /thread=([0-9a-z]{26})/.exec(to)?.[1] ?? "";
    assert.ok(symp !== "", to);
    page = await open(base, di, to.replace("#end", ""));
    assert.match(page, /class="bcb-name">Composer</);
    assert.match(page, /class="bcb-name">What Needpedia and its tech are</);
    assert.match(page, /\[Asked NEEDPEDIA\]/);
    assert.match(page, />Wrap up</);
    page = await open(
      base,
      di,
      `/BCB?thread=${symp}&copy=${encodeURIComponent("What Needpedia and its tech are")}`,
    );
    assert.doesNotMatch(page, /class="bcb-name">Composer</);
    await send(base, di, "/assistants/symposium/wrap", { thread: symp });
    page = await open(base, di, `/BCB?thread=${symp}`);
    assert.match(page, /For NEEDPEDIA/);
    assert.match(page, />Save these to the threads</);
    await send(base, di, "/assistants/symposium/save", { thread: symp });
    page = await open(base, di, `/BCB?thread=${symp}`);
    assert.match(page, /Saved to the threads\./);
    const saved = await db.sql<{ n: number }[]>`
      select count(*)::int as n from assistants_messages m
        inner join assistants_threads t on t.id = m.thread_id
      where t.pin = 'needpedia' and m.body like 'From a symposium%'`;
    assert.equal(saved[0]?.n, 1);

    // Deleting a BCB chat goes back to the BCB.
    to = await send(base, di, `/assistants/threads/${chat}/delete`, {});
    assert.equal(to, "/BCB");
  } finally {
    await db.close();
    await rig.stop();
  }
});
