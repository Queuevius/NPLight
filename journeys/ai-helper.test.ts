// Uses the AI helper the way people would on the old site: the assistant button in the top bar
// with its small helper, the full page (See All) with past chats, AI credits, and the master
// admin's Conversations and AI Prompts pages. The test copies answer with a stand-in AI.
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
  const r = await fetch(base + path, { headers: { cookie: cookie(p) } });
  return r.text();
}

async function join(base: string, name: string): Promise<Person> {
  const p: Person = { jar: new Map() };
  await send(base, p, "/accounts/sign-up", {
    name,
    email: `${name}@example.org`,
    password: `Aa1!${randomBytes(18).toString("base64url")}`,
  });
  return p;
}

function frames(page: string): string[] {
  return [...page.matchAll(/<iframe[^>]*src="([^"]+)"/g)].map((m) =>
    (m[1] ?? "").replaceAll("&amp;", "&"),
  );
}

test("the AI helper works like the old site's", async () => {
  const rig = await startRig();
  const base = rig.a.url;
  const db = openDatabase(rig.a.databaseUrl);
  try {
    // A visitor: the assistant button holds this copy's own small helper.
    const visitor: Person = { jar: new Map() };
    let page = await open(base, visitor, "/posts");
    assert.match(page, /title="AI helper"/, "the assistant button is in the bar");
    assert.doesNotMatch(page, /See All/, "visitors get no See All link");
    assert.ok(frames(page).includes("/assistants/chat?sidebar=false"), "own helper in the frame");
    page = await open(base, visitor, "/assistants/chat?sidebar=false");
    assert.match(page, /I&#39;m Yvonne/, "visitors are greeted by Yvonne (was Lotte)");
    assert.doesNotMatch(page, /See All/, "visitors get no See All link in the frame either");
    let to = await send(base, visitor, "/assistants/send", {
      body: "What is Needpedia?",
      sidebar: "false",
      thread: "",
      post: "",
    });
    assert.match(to, /^\/assistants\/chat\?sidebar=false&thread=[0-9a-z]{26}#end$/);
    page = await open(base, visitor, to.replace("#end", ""));
    assert.ok(page.includes("What is Needpedia?"), "the question is kept");
    assert.ok(page.includes("Stand-in reply to: What is Needpedia?"), "the answer is kept");
    const left = await db.sql<
      { credits: number }[]
    >`select min(credits)::int as credits from assistants_credits where holder like 'v%'`;
    assert.equal(left[0]?.credits, 2000 - 6, "credits go down by the words the AI wrote");

    // Signed in: Yvonne (was Florence), See All, past chats, a new chat, deleting a chat.
    const ann = await join(base, "ann");
    // In the drop-down's chat, See All is top right, with Give Feedback on its left (LNP42b).
    page = await open(base, ann, "/assistants/chat?sidebar=false");
    assert.match(
      page,
      /<div class="chat-top-row"><span><\/span><span class="chat-top-links"><a[^>]*href="\/AI"[^>]*>\s*See All/,
    );
    to = await send(base, ann, "/assistants/send", {
      body: "Hi",
      sidebar: "false",
      thread: "",
      post: "",
    });
    page = await open(base, ann, to.replace("#end", ""));
    assert.match(page, /<div class="chat-top-row"><details class="chat-feedback">/);
    assert.match(
      page,
      /Give Feedback \^[\s\S]*<\/details><span class="chat-top-links"><a[^>]*new=yes[^>]*>New Chat<\/a><a[^>]*href="\/AI"[^>]*>\s*See All/,
    );
    assert.equal(page.match(/>New Chat</g)?.length, 1, "New Chat only on the top line");
    assert.equal(page.match(/Give Feedback/g)?.length, 1, "only the top one in the drop-down");
    const hi = /thread=([0-9a-z]{26})/.exec(to)?.[1] ?? "";
    await db.sql`delete from assistants_messages where thread_id = ${hi}`;
    await db.sql`delete from assistants_threads where id = ${hi}`;
    page = await open(base, ann, "/AI");
    assert.match(page, /I&#39;m Yvonne/);
    assert.match(page, /New Chat/);
    to = await send(base, ann, "/assistants/send", {
      body: "Hello there",
      thread: "",
      sidebar: "",
      post: "",
    });
    const thread = (to.match(/thread=([0-9a-z]{26})/) ?? [])[1] ?? "";
    assert.match(to, /^\/AI\?thread=/, "the full page stays the full page");
    to = await send(base, ann, "/assistants/send", {
      body: "Second question",
      thread,
      sidebar: "",
      post: "",
    });
    page = await open(base, ann, "/assistants");
    assert.ok(page.includes("Hello there") && page.includes("Stand-in reply to: Second question"));
    page = await open(base, ann, "/ai?new=yes");
    assert.ok(!page.includes('chat-user">Hello there'), "a new chat starts empty");
    // After two quiet hours the page opens an empty chat, the old one still in the list.
    await db.sql`update assistants_threads set updated_at = now() - interval '3 hours'
      where id = ${thread}`;
    page = await open(base, ann, "/AI");
    assert.ok(!page.includes("Second question</p>") && page.includes(`thread=${thread}`), "quiet");
    page = await open(base, ann, `/AI?thread=${thread}`);
    assert.ok(page.includes("Second question"), "an old chat still opens from the list");
    assert.ok(page.includes(`thread=${thread}`), "the old chat is in the list");
    page = await open(base, visitor, `/assistants/chat?thread=${thread}`);
    assert.ok(!page.includes("Second question"), "nobody else can open the chat");
    await send(base, visitor, `/assistants/threads/${thread}/delete`, {});
    page = await open(base, ann, "/assistants");
    assert.ok(page.includes("Second question"), "nobody else can delete it either");

    // Out of credits: no box to write in.
    await db.sql`update assistants_credits set credits = 0 where holder like 'p%'`;
    page = await open(base, ann, "/assistants");
    assert.match(page, /run out of AI credits/);
    assert.doesNotMatch(page, /name="body"/);

    // Master admin: Conversations and AI Prompts; others get nothing.
    assert.equal(
      (await fetch(`${base}/assistants/admin`, { headers: { cookie: cookie(ann) } })).status,
      404,
    );
    const people = await db.sql<
      { person_id: string }[]
    >`select person_id from accounts_people where name = 'ann'`;
    assert.ok(await setLevel(db, people[0]?.person_id ?? "", "master_admin"));
    page = await open(base, ann, "/assistants/admin");
    assert.match(page, /Conversations/);
    assert.match(page, /Needpedia Greeter/);
    assert.match(page, /Needpedia Assistant/);
    page = await open(base, ann, "/assistants/admin?assistant_name=Needpedia+Greeter");
    assert.doesNotMatch(page, /<td>Needpedia Assistant/);
    page = await open(base, ann, `/assistants/admin/${thread}`);
    assert.match(page, /Chat Thread: Hello there/);
    assert.match(page, /Remaining Tokens/);
    await send(base, ann, "/assistants/prompts", {
      helper: "Florence",
      body: "Be Florence, version one.",
    });
    await send(base, ann, "/assistants/prompts", {
      helper: "Florence",
      body: "Be Florence, version two.",
    });
    page = await open(base, ann, "/assistants/prompts");
    assert.match(page, /AI Prompts/);
    const first = await db.sql<
      { id: string }[]
    >`select id from assistants_prompts where version = 1`;
    await send(base, ann, `/assistants/prompts/${first[0]?.id ?? ""}/activate`, {});
    const on = await db.sql<
      { version: number }[]
    >`select version from assistants_prompts where active`;
    assert.deepEqual(
      on.map((r) => r.version),
      [1],
      "one active version, the one switched on",
    );
    await db.sql`update assistants_credits set credits = 100`;
    await send(base, ann, "/assistants/send", {
      body: "Who are you?",
      thread,
      sidebar: "",
      post: "",
    });
    page = await open(base, ann, `/assistants/admin/${thread}`);
    assert.ok(page.includes("Stand-in reply to: Who are you?"));

    // Deleting your own chat.
    await send(base, ann, `/assistants/threads/${thread}/delete`, {});
    page = await open(base, ann, "/assistants");
    assert.ok(!page.includes("Second question"), "the chat is gone");
  } finally {
    await db.close();
    await rig.stop();
  }
});
